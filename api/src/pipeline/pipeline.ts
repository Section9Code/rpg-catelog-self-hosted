import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { PipelineConfig } from '../config.js';
import type { ExtractRequest, ExtractResult, Extractor } from '../extract/extractor.js';
import { estimateCost } from '../extract/pricing.js';
import { EXTRACTED_FIELDS } from '../extract/prompt.js';
import type { FileStore } from '../lib/files.js';
import { HttpError } from '../lib/http-error.js';
import { normalizeModuleInput, pickModuleInput, validateModuleData } from '../lib/module-validator.js';
import { readPdfFacts, renderCover } from '../lib/pdf.js';
import type { ApiImportJob, ImportJobDoc, LibraryItemDoc } from '../models/library.model.js';
import type { SystemFamily } from '../models/module.model.js';
import { toApiJob, type LibraryRepository } from '../services/library-repository.js';
import type { ModuleRepository } from '../services/module-repository.js';
import type { Converter } from './converter.js';
import {
  buildQuickRecord,
  markdownHead,
  titleFromFileName,
  type QuickAnswers,
  type QuickPassClient,
} from './quick-pass.js';

/** File types the pipeline converts, by extension. */
export const CONVERTIBLE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** Largest total markdown sent in one batch, well under both providers' 200 MB limits. */
const MAX_BATCH_CHARS = 150_000_000;
/** Most requests sent in one batch. */
const MAX_BATCH_REQUESTS = 5_000;

/** What the pipeline is built from. Tests pass fakes for the converter and the model calls. */
export interface PipelineDeps {
  library: LibraryRepository;
  modules: ModuleRepository;
  files: FileStore;
  converter: Converter;
  quickPass: QuickPassClient | null;
  extractor: Extractor | null;
  config: PipelineConfig;
  log?: (message: string) => void;
}

/** The result of adding one uploaded file. */
export interface UploadOutcome {
  file_name: string;
  /** The new job, or the existing one when the file was seen before. */
  job?: ApiImportJob;
  library_item_id: string;
  duplicate: boolean;
}

/**
 * The PDF import pipeline: upload, convert locally, quick first pass, full extraction in a batch,
 * then merge into the live record. Every step can be called directly; start() runs them on timers.
 */
export class Pipeline {
  private readonly log: (message: string) => void;
  private timers: NodeJS.Timeout[] = [];
  private converting = false;
  private sending = false;
  private polling = false;

  /**
   * Creates the pipeline over the given repositories and services.
   */
  constructor(private readonly deps: PipelineDeps) {
    this.log = deps.log ?? ((message) => console.log(`[pipeline] ${message}`));
  }

  /** True when a full extraction provider is configured. */
  get canExtract(): boolean {
    return this.deps.extractor !== null;
  }

  /**
   * Adds an uploaded file to the library and queues it for conversion.
   * A file whose SHA-256 is already in the library is not processed again.
   */
  async addUpload(tempPath: string, fileName: string): Promise<UploadOutcome> {
    const ext = path.extname(fileName).slice(1).toLowerCase();
    const mimeType = CONVERTIBLE_TYPES[ext];
    if (!mimeType) {
      await rm(tempPath, { force: true });
      throw new HttpError(400, `"${fileName}" is not a PDF or DOCX file`);
    }
    const { library, files } = this.deps;
    const stored = await files.storeLibraryFile(tempPath, ext);
    const existing = await library.findItemByHash(stored.sha256);
    if (existing) {
      const jobs = await library.jobs.find({ library_item_id: existing._id }).sort({ created_at: -1 }).limit(1).toArray();
      return {
        file_name: fileName,
        library_item_id: existing._id,
        duplicate: true,
        ...(jobs[0] ? { job: toApiJob(jobs[0]) } : {}),
      };
    }
    const item = await library.createItem({
      title: titleFromFileName(fileName) || fileName,
      kind: 'adventure_module',
      file_name: fileName,
      mime_type: mimeType,
      size_bytes: stored.size,
      sha256: stored.sha256,
      file_path: stored.path,
    });
    const job = await library.createJob(fileName, item._id);
    this.log(`queued ${fileName} as job ${job._id}`);
    return { file_name: fileName, library_item_id: item._id, duplicate: false, job: toApiJob(job) };
  }

  /**
   * Converts every waiting upload, one at a time, each followed by its first pass.
   * Returns how many jobs were taken.
   */
  async processUploads(): Promise<number> {
    if (this.converting) return 0;
    this.converting = true;
    let count = 0;
    try {
      for (;;) {
        const job = await this.deps.library.claimJob('uploaded', 'converting');
        if (!job) break;
        count++;
        await this.convert(job);
      }
    } finally {
      this.converting = false;
    }
    return count;
  }

  /**
   * Converts one job's file to markdown and renders its cover, then runs the first pass.
   * A retry skips the conversion when the markdown already exists.
   */
  private async convert(job: ImportJobDoc): Promise<void> {
    const { library, files, converter } = this.deps;
    try {
      const item = await this.requireItem(job);
      if (!item.source_markdown) {
        const data = await files.readLibraryFile(item.file_path);
        const markdown = await converter.convert(data, item.file_name, item.mime_type);
        const update: Partial<LibraryItemDoc> = { source_markdown: markdown };
        if (item.mime_type === 'application/pdf') {
          const facts = readPdfFacts(data);
          update.page_count = facts.pageCount;
          if (facts.title) update.pdf_title = facts.title;
          try {
            Object.assign(update, await files.saveItemCover(item._id, renderCover(data)));
          } catch (err) {
            this.log(`no cover for ${item.file_name}: ${(err as Error).message}`);
          }
        }
        await files.writeLibraryText(`${item.sha256}.md`, markdown);
        await library.updateItem(item._id, update);
        await library.updateJob(job._id, { status: 'converted', page_count: update.page_count ?? 0 });
        this.log(`converted ${item.file_name} with ${converter.name}`);
      } else {
        await library.updateJob(job._id, { status: 'converted', page_count: item.page_count ?? 0 });
      }
    } catch (err) {
      await library.failJob(job._id, 'converting', `Conversion failed: ${(err as Error).message}`);
      this.log(`conversion failed for job ${job._id}: ${(err as Error).message}`);
      return;
    }
    await this.quickFill(job._id);
  }

  /**
   * Runs the first pass on a converted job and creates the live module record.
   * Without an OpenRouter key, or when both calls fail, the record still goes live under the PDF title.
   */
  async quickFill(jobId: string): Promise<void> {
    const { library, modules, quickPass, config } = this.deps;
    const job = await library.getJob(jobId);
    if (!job) return;
    try {
      const item = await this.requireItem(job);
      const markdown = item.source_markdown ?? '';
      const vocab = await modules.vocabulary();
      const answers: QuickAnswers = quickPass
        ? await quickPass.run(markdownHead(markdown), vocab)
        : { decisions: null, extractions: null, errors: [] };
      for (const error of answers.errors) this.log(`first pass for ${item.file_name}: ${error}`);
      const pdfTitle = item.pdf_title ?? '';
      const record = buildQuickRecord(
        answers,
        { pdfTitle, markdown, fileName: item.file_name, pageCount: item.page_count ?? 0 },
        vocab,
        { minConfidence: config.quickMinConfidence, moduleMinProbability: config.moduleMinProbability },
      );
      const fields = record.fields;
      await library.updateItem(item._id, {
        title: String(fields['module_name']),
        kind: record.kind,
        kind_uncertain: record.kindUncertain,
        ...(record.kindProbability !== undefined ? { kind_probability: record.kindProbability } : {}),
        ...(fields['system_family'] ? { system_family: fields['system_family'] as SystemFamily } : {}),
        ...(fields['system'] ? { system: String(fields['system']) } : {}),
        publisher: String(fields['publisher']),
        author: String(fields['author']),
        field_sources: record.sources,
      });

      if (record.kind !== 'adventure_module') {
        await library.updateJob(job._id, { status: 'done', quick_usage: record.usage });
        this.log(`${item.file_name} is a ${record.kind}; cataloged without extraction`);
        return;
      }

      let moduleId = item.module_id;
      if (!moduleId) {
        const input = pickModuleInput(normalizeModuleInput({ ...fields, active: true }));
        const created = await modules.create(
          input,
          {
            library_item_id: item._id,
            fill_status: 'quick',
            field_sources: record.sources,
            ...(item.cover_image ? { cover_image: item.cover_image } : {}),
            ...(item.cover_image_thumb ? { cover_image_thumb: item.cover_image_thumb } : {}),
          },
          true,
        );
        moduleId = created.id;
        await library.updateItem(item._id, { module_id: moduleId });
      }
      await library.updateJob(job._id, { status: 'quick_filled', module_id: moduleId, quick_usage: record.usage });
      this.log(`${item.file_name} is live as ${moduleId}`);
    } catch (err) {
      await library.failJob(job._id, 'converted', `First pass failed: ${(err as Error).message}`);
      this.log(`first pass failed for job ${job._id}: ${(err as Error).message}`);
    }
  }

  /**
   * Sends every quick_filled job to the full extraction as one batch (or a few, for a huge queue).
   * Returns how many jobs were sent. Does nothing when no provider is configured.
   */
  async sendBatch(): Promise<{ sent: number; batches: string[] }> {
    const { library, extractor } = this.deps;
    if (!extractor || this.sending) return { sent: 0, batches: [] };
    this.sending = true;
    try {
      const jobs = (await library.listJobs('quick_filled', 100_000)).reverse();
      const batches: string[] = [];
      let sent = 0;
      let chunk: { job: ImportJobDoc; request: ExtractRequest }[] = [];
      let chars = 0;
      const flush = async (): Promise<void> => {
        if (chunk.length === 0) return;
        const batchId = await extractor.submitBatch(chunk.map((c) => c.request));
        for (const { job } of chunk) {
          await library.updateJob(job._id, {
            status: 'extracting',
            batch_id: batchId,
            mode: 'batch',
            provider: extractor.provider,
            model: extractor.model,
          });
        }
        batches.push(batchId);
        sent += chunk.length;
        this.log(`sent batch ${batchId} with ${chunk.length} books`);
        chunk = [];
        chars = 0;
      };
      for (const job of jobs) {
        const request = await this.requestFor(job);
        if (!request) continue;
        if (chunk.length >= MAX_BATCH_REQUESTS || (chunk.length > 0 && chars + request.markdown.length > MAX_BATCH_CHARS)) {
          await flush();
        }
        chunk.push({ job, request });
        chars += request.markdown.length;
      }
      await flush();
      return { sent, batches };
    } finally {
      this.sending = false;
    }
  }

  /**
   * Checks every open batch and merges the results of those that have ended.
   * Returns how many jobs were settled.
   */
  async pollBatches(): Promise<number> {
    const { library, extractor } = this.deps;
    if (!extractor || this.polling) return 0;
    this.polling = true;
    let settled = 0;
    try {
      for (const batchId of await library.openBatchIds()) {
        try {
          const state = await extractor.getBatch(batchId);
          if (!state.ended) continue;
          const results = await extractor.getResults(batchId);
          const seen = new Set<string>();
          for (const result of results) {
            const job = await library.getJob(result.id);
            if (!job || job.status !== 'extracting' || job.batch_id !== batchId) continue;
            seen.add(job._id);
            await this.applyResult(job, result);
            settled++;
          }
          const missing = await library.jobs.find({ batch_id: batchId, status: 'extracting', mode: 'batch' }).toArray();
          for (const job of missing) {
            if (seen.has(job._id)) continue;
            await library.failJob(job._id, 'extracting', state.error ?? 'The batch returned no result for this book');
            settled++;
          }
          this.log(`batch ${batchId} ${state.status}: ${results.length} results`);
        } catch (err) {
          this.log(`checking batch ${batchId} failed: ${(err as Error).message}`);
        }
      }
    } finally {
      this.polling = false;
    }
    return settled;
  }

  /**
   * Extracts one book straight away at full price, skipping the queue.
   * The call can take minutes, so the returned promise settles when it is done.
   */
  async extractNow(jobId: string): Promise<{ started: Promise<void> }> {
    const { library, extractor } = this.deps;
    if (!extractor) throw new HttpError(409, 'No extraction provider is configured. Set an API key in .env');
    const job = await library.getJob(jobId);
    if (!job) throw new HttpError(404, 'Import job not found');
    if (!job.module_id || !['quick_filled', 'failed', 'done'].includes(job.status)) {
      throw new HttpError(409, `A job that is ${job.status} cannot be extracted now`);
    }
    const request = await this.requestFor(job);
    if (!request) throw new HttpError(409, 'This job has no markdown yet');
    const updated = await library.updateJob(job._id, {
      status: 'extracting',
      mode: 'single',
      batch_id: '',
      provider: extractor.provider,
      model: extractor.model,
    });
    const started = (async () => {
      let result: ExtractResult;
      try {
        result = await extractor.extractOne(request);
      } catch (err) {
        result = { id: job._id, ok: false, error: (err as Error).message };
      }
      await this.applyResult(updated ?? job, result);
    })();
    return { started };
  }

  /**
   * Sends a failed job through again from the step it failed in.
   */
  async retry(jobId: string): Promise<ApiImportJob> {
    const { library } = this.deps;
    const job = await library.getJob(jobId);
    if (!job) throw new HttpError(404, 'Import job not found');
    if (job.status !== 'failed') throw new HttpError(409, 'Only a failed job can be retried');
    let updated: ImportJobDoc | null;
    if (job.failed_at === 'extracting' && job.module_id) {
      updated = await library.updateJob(job._id, { status: 'quick_filled' });
    } else if (job.failed_at === 'converted') {
      updated = await library.updateJob(job._id, { status: 'converted' });
      this.background(this.quickFill(job._id));
    } else {
      updated = await library.updateJob(job._id, { status: 'uploaded' });
      this.background(this.processUploads());
    }
    return toApiJob(updated ?? job);
  }

  /**
   * Queues a module's book for extraction again, for the editor's "Re-run extraction" button.
   * Hand edited fields still keep their values.
   */
  async reExtract(moduleId: string): Promise<ApiImportJob> {
    const { library, modules } = this.deps;
    const [job] = await library.jobs.find({ module_id: moduleId }).sort({ created_at: -1 }).limit(1).toArray();
    if (!job) throw new HttpError(409, 'This module was not imported from a PDF, so there is no text to extract from');
    if (job.status === 'extracting') throw new HttpError(409, 'An extraction is already running for this module');
    if (!['done', 'failed', 'quick_filled'].includes(job.status)) {
      throw new HttpError(409, `The import job is still ${job.status}`);
    }
    await modules.setFillStatus(moduleId, 'quick');
    const updated = await library.updateJob(job._id, { status: 'quick_filled' });
    return toApiJob(updated ?? job);
  }

  /**
   * Merges one extraction result into its module, or fails the job with the reason.
   * The record stays live with its first pass values when anything goes wrong.
   */
  async applyResult(job: ImportJobDoc, result: ExtractResult): Promise<void> {
    const { library, modules, extractor } = this.deps;
    const model = job.model ?? extractor?.model ?? '';
    const usage = result.usage;
    const cost = usage ? estimateCost(model, usage, job.mode === 'batch') : undefined;
    const usageFields = usage ? { usage: { ...usage, ...(cost !== undefined ? { cost } : {}) } } : {};
    if (!result.ok) {
      if (usage) await library.updateJob(job._id, { ...usageFields, status: 'extracting' });
      await library.failJob(job._id, 'extracting', result.error);
      this.log(`extraction failed for job ${job._id}: ${result.error}`);
      return;
    }
    if (!job.module_id) {
      await library.failJob(job._id, 'extracting', 'The job has no module to merge into');
      return;
    }
    const current = await modules.get(job.module_id, true);
    if (!current) {
      await library.failJob(job._id, 'extracting', 'The module was deleted before the extraction finished');
      return;
    }
    const data = normalizeModuleInput({
      ...result.data,
      active: current.active,
      page_count: current.page_count,
      purchase_links: current.purchase_links,
    });
    const check = validateModuleData(data);
    if (!check.valid) {
      await library.updateJob(job._id, { ...usageFields, status: 'extracting' });
      await library.failJob(job._id, 'extracting', `The extracted record is invalid: ${check.error}`);
      return;
    }
    const merged = await modules.applyExtraction(job.module_id, data, EXTRACTED_FIELDS, 'llm');
    if (merged) {
      await library.updateItem(job.library_item_id, {
        title: merged.module_name,
        system: merged.system,
        system_family: merged.system_family,
        publisher: merged.publisher,
        author: merged.author,
      });
    }
    await library.updateJob(job._id, { ...usageFields, status: 'done' });
    this.log(`merged extraction into ${job.module_id}`);
  }

  /**
   * Starts the background workers: conversion every few seconds, the batch scheduler and the poller.
   */
  async start(): Promise<void> {
    const reset = await this.deps.library.resetInterrupted();
    if (reset) this.log(`restarting ${reset} interrupted conversions`);
    const { batchIntervalMinutes, pollMinutes } = this.deps.config;
    const every = (ms: number, task: () => Promise<unknown>): void => {
      const timer = setInterval(() => {
        task().catch((err: unknown) => this.log(`worker error: ${(err as Error).message}`));
      }, ms);
      timer.unref();
      this.timers.push(timer);
    };
    every(5_000, () => this.processUploads());
    every(Math.max(1, batchIntervalMinutes) * 60_000, () => this.sendBatch());
    every(Math.max(1, pollMinutes) * 60_000, () => this.pollBatches());
    void this.processUploads().catch((err: unknown) => this.log(`worker error: ${(err as Error).message}`));
    void this.pollBatches().catch((err: unknown) => this.log(`worker error: ${(err as Error).message}`));
    this.log(
      `started: converter ${this.deps.converter.name}, first pass ${this.deps.quickPass ? 'on' : 'off'}, ` +
        `extraction ${this.deps.extractor ? `${this.deps.extractor.provider} ${this.deps.extractor.model}` : 'off'}`,
    );
  }

  /**
   * Stops the background workers.
   */
  stop(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
  }

  /**
   * Runs a task without waiting for it, logging any error instead of leaving it unhandled.
   */
  private background(task: Promise<unknown>): void {
    task.catch((err: unknown) => this.log(`worker error: ${(err as Error).message}`));
  }

  /**
   * Returns the library item of a job, or throws when it is gone.
   */
  private async requireItem(job: ImportJobDoc): Promise<LibraryItemDoc> {
    const item = await this.deps.library.getItem(job.library_item_id);
    if (!item) throw new Error('The library item for this job was deleted');
    return item;
  }

  /**
   * Builds the extraction request for a job, or null when its item has no markdown.
   */
  private async requestFor(job: ImportJobDoc): Promise<ExtractRequest | null> {
    const item = await this.deps.library.getItem(job.library_item_id);
    if (!item?.source_markdown) return null;
    return { id: job._id, markdown: item.source_markdown };
  }
}

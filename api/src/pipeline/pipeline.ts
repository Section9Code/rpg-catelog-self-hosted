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
import type { ApiImportJob, ImportJobDoc, ItemLocation, LibraryItemDoc } from '../models/library.model.js';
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

/** Image types, which are cataloged as maps with their own thumbnail. */
export const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** Other types the reader can show or offer, by extension. */
const OTHER_TYPES: Record<string, string> = {
  zip: 'application/zip',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
};

/**
 * Says how the pipeline treats a file, from its extension.
 */
export function fileKind(fileName: string): 'convertible' | 'image' | 'other' {
  const ext = path.extname(fileName).slice(1).toLowerCase();
  if (CONVERTIBLE_TYPES[ext]) return 'convertible';
  if (IMAGE_TYPES[ext]) return 'image';
  return 'other';
}

/**
 * Returns the media type for an extension, or application/octet-stream.
 */
export function mimeTypeOf(ext: string): string {
  return CONVERTIBLE_TYPES[ext] ?? IMAGE_TYPES[ext] ?? OTHER_TYPES[ext] ?? 'application/octet-stream';
}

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
   * Only PDF and DOCX files are accepted here. A file whose SHA-256 is already in the library is not processed again.
   */
  async addUpload(tempPath: string, fileName: string): Promise<UploadOutcome> {
    if (fileKind(fileName) !== 'convertible') {
      await rm(tempPath, { force: true });
      throw new HttpError(400, `"${fileName}" is not a PDF or DOCX file`);
    }
    const result = await this.ingestFile(tempPath, fileName, null);
    return {
      file_name: fileName,
      library_item_id: result.item._id,
      duplicate: result.outcome === 'linked',
      ...(result.job ? { job: toApiJob(result.job) } : {}),
    };
  }

  /**
   * Adds any file to the library: PDF and DOCX get an import job, images become map items with
   * their own thumbnail as the cover, and anything else is cataloged as other.
   * A file already in the library (same SHA-256) only gains the new location.
   */
  async ingestFile(
    tempPath: string,
    fileName: string,
    location: ItemLocation | null,
  ): Promise<{ item: LibraryItemDoc; job?: ImportJobDoc; outcome: 'added' | 'linked' }> {
    const { library, files } = this.deps;
    const ext = path.extname(fileName).slice(1).toLowerCase();
    const stored = await files.storeLibraryFile(tempPath, ext);
    const existing = await library.findItemByHash(stored.sha256);
    if (existing) {
      if (location) await library.putLocation(existing._id, location);
      const [job] = await library.jobs.find({ library_item_id: existing._id }).sort({ created_at: -1 }).limit(1).toArray();
      return { item: existing, ...(job ? { job } : {}), outcome: 'linked' };
    }
    const kind = fileKind(fileName);
    const item = await library.createItem({
      title: titleFromFileName(fileName) || fileName,
      kind: kind === 'image' ? 'map' : kind === 'convertible' ? 'adventure_module' : 'other',
      file_name: fileName,
      mime_type: mimeTypeOf(ext),
      size_bytes: stored.size,
      sha256: stored.sha256,
      md5: stored.md5,
      file_path: stored.path,
      locations: location ? [location] : [],
      field_sources: kind === 'convertible' ? {} : { kind: 'pdf' },
    });
    if (kind === 'image') {
      try {
        const cover = await files.saveItemCover(item._id, await files.readLibraryFile(stored.path));
        await library.updateItem(item._id, cover);
      } catch (err) {
        this.log(`no thumbnail for ${fileName}: ${(err as Error).message}`);
      }
    }
    if (kind !== 'convertible') {
      this.log(`cataloged ${fileName} as ${kind === 'image' ? 'a map' : 'other'}`);
      return { item, outcome: 'added' };
    }
    const job = await library.createJob(fileName, item._id);
    this.log(`queued ${fileName} as job ${job._id}`);
    return { item, job, outcome: 'added' };
  }

  /**
   * Replaces an item's file with a changed version from its source and runs it through the
   * pipeline again. The module and every hand edited field are kept.
   */
  async replaceItemFile(item: LibraryItemDoc, tempPath: string, location: ItemLocation): Promise<ImportJobDoc | null> {
    const { library, files } = this.deps;
    const ext = path.extname(location.name).slice(1).toLowerCase();
    const stored = await files.storeLibraryFile(tempPath, ext);
    await library.items.updateOne(
      { _id: item._id },
      {
        $set: { sha256: stored.sha256, md5: stored.md5, size_bytes: stored.size, file_path: stored.path, file_name: location.name, updated_at: new Date() },
        $unset: { source_markdown: '', pdf_title: '' },
      },
    );
    await library.putLocation(item._id, location);
    if (fileKind(location.name) !== 'convertible') return null;
    const job = await library.createJob(location.name, item._id);
    this.log(`${location.name} changed at its source; queued again as job ${job._id}`);
    return job;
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
      const locked = new Set(item.edited_fields ?? []);
      const update: Partial<LibraryItemDoc> = {
        quick_fields: fields,
        field_sources: { ...record.sources, ...(item.field_sources ?? {}) },
        kind_uncertain: record.kindUncertain,
        ...(record.kindProbability !== undefined ? { kind_probability: record.kindProbability } : {}),
      };
      const setUnlessLocked = <K extends keyof LibraryItemDoc>(key: K, value: LibraryItemDoc[K] | undefined): void => {
        if (value !== undefined && !locked.has(key as string)) update[key] = value;
      };
      setUnlessLocked('title', String(fields['module_name']));
      setUnlessLocked('kind', record.kind);
      setUnlessLocked('system_family', fields['system_family'] as SystemFamily | undefined);
      setUnlessLocked('system', fields['system'] as string | undefined);
      setUnlessLocked('publisher', String(fields['publisher']));
      setUnlessLocked('author', String(fields['author']));
      await library.updateItem(item._id, update);
      const updated = { ...item, ...update } as LibraryItemDoc;

      if (updated.kind !== 'adventure_module' || updated.kind_uncertain) {
        await library.updateJob(job._id, {
          status: 'done',
          quick_usage: record.usage,
          note: updated.kind_uncertain ? 'Type unsure: use Treat as module if it is one' : `Cataloged as ${updated.kind}`,
        });
        this.log(`${item.file_name} is a ${updated.kind}${updated.kind_uncertain ? ' (unsure)' : ''}; cataloged without extraction`);
        return;
      }

      if (!item.module_id && !item.duplicate_checked) {
        const twin = await library.findLikelyDuplicate(updated);
        if (twin) {
          await library.updateItem(item._id, { possible_duplicate_of: twin._id });
          await library.updateJob(job._id, { status: 'done', quick_usage: record.usage, note: 'Possible duplicate: Merge or Keep both' });
          this.log(`${item.file_name} looks like a duplicate of ${twin.title}; held`);
          return;
        }
      }

      await library.updateJob(job._id, { quick_usage: record.usage });
      await this.promoteToModule(item._id, job._id);
    } catch (err) {
      await library.failJob(job._id, 'converted', `First pass failed: ${(err as Error).message}`);
      this.log(`first pass failed for job ${job._id}: ${(err as Error).message}`);
    }
  }

  /**
   * Makes a library item a live module (when it is not one yet) from its first pass fields,
   * and puts its job in the queue for full extraction. Used after the first pass,
   * and by Treat as module and Keep both. Returns the module id.
   */
  async promoteToModule(itemId: string, jobId?: string): Promise<string> {
    const { library, modules } = this.deps;
    const item = await library.getItem(itemId);
    if (!item) throw new HttpError(404, 'Library item not found');
    if (!item.source_markdown) throw new HttpError(409, 'This file has no text yet, so it cannot be a module');
    let moduleId = item.module_id;
    if (!moduleId) {
      const fields: Record<string, unknown> = {
        ...(item.quick_fields ?? {}),
        module_name: item.title,
        ...(item.publisher ? { publisher: item.publisher } : {}),
        ...(item.author ? { author: item.author } : {}),
        ...(item.system ? { system: item.system } : {}),
        ...(item.system_family ? { system_family: item.system_family } : {}),
        ...(item.page_count ? { page_count: item.page_count } : {}),
      };
      const input = pickModuleInput(normalizeModuleInput({ ...fields, active: true }));
      const sources = Object.fromEntries(
        Object.entries(item.field_sources ?? {}).filter(([key]) => key !== 'kind'),
      );
      const created = await modules.create(
        input,
        {
          library_item_id: item._id,
          fill_status: 'quick',
          field_sources: sources,
          ...(item.cover_image ? { cover_image: item.cover_image } : {}),
          ...(item.cover_image_thumb ? { cover_image_thumb: item.cover_image_thumb } : {}),
        },
        true,
      );
      moduleId = created.id;
      await library.updateItem(item._id, { module_id: moduleId, kind: 'adventure_module', kind_uncertain: false });
    }
    const job = jobId
      ? await library.getJob(jobId)
      : (await library.jobs.find({ library_item_id: item._id }).sort({ created_at: -1 }).limit(1).toArray())[0];
    if (job) {
      await library.jobs.updateOne(
        { _id: job._id },
        { $set: { status: 'quick_filled', module_id: moduleId, updated_at: new Date() }, $unset: { note: '', error: '', failed_at: '' } },
      );
    } else {
      const created = await library.createJob(item.file_name, item._id);
      await library.updateJob(created._id, { status: 'quick_filled', module_id: moduleId });
    }
    this.log(`${item.file_name} is live as ${moduleId}`);
    return moduleId;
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
   * Makes an item a module on the admin's word, for a file the first pass did not see as one.
   * The kind is then locked, so a later first pass does not change it back.
   */
  async treatAsModule(itemId: string): Promise<string> {
    const { library } = this.deps;
    const item = await library.getItem(itemId);
    if (!item) throw new HttpError(404, 'Library item not found');
    if (item.merged_into) throw new HttpError(409, 'This item was merged into another one');
    const edited = new Set(item.edited_fields ?? []);
    edited.add('kind');
    await library.updateItem(item._id, {
      kind: 'adventure_module',
      kind_uncertain: false,
      edited_fields: [...edited].sort(),
      field_sources: { ...(item.field_sources ?? {}), kind: 'manual' },
    });
    return this.promoteToModule(item._id);
  }

  /**
   * Clears a possible duplicate flag and lets the item carry on through the pipeline as its own book.
   */
  async keepBoth(itemId: string): Promise<LibraryItemDoc> {
    const { library } = this.deps;
    const item = await library.getItem(itemId);
    if (!item) throw new HttpError(404, 'Library item not found');
    await library.items.updateOne(
      { _id: item._id },
      { $set: { duplicate_checked: true, updated_at: new Date() }, $unset: { possible_duplicate_of: '' } },
    );
    if (item.possible_duplicate_of && item.kind === 'adventure_module' && !item.kind_uncertain && item.source_markdown) {
      await this.promoteToModule(item._id);
    }
    return (await library.getItem(item._id)) ?? item;
  }

  /**
   * Merges a duplicate into another item: its locations move over and it is hidden.
   * A module on the duplicate moves too when the target has none; two modules must be resolved by hand first.
   */
  async merge(itemId: string, intoId: string): Promise<LibraryItemDoc> {
    const { library, modules } = this.deps;
    if (itemId === intoId) throw new HttpError(400, 'An item cannot be merged into itself');
    const [item, target] = await Promise.all([library.getItem(itemId), library.getItem(intoId)]);
    if (!item) throw new HttpError(404, 'Library item not found');
    if (!target) throw new HttpError(404, 'The item to merge into was not found');
    if (target.merged_into) throw new HttpError(409, 'The item to merge into was itself merged into another one');
    if (item.module_id && target.module_id) {
      throw new HttpError(409, 'Both items have a module. Delete the module you do not want, then merge');
    }
    for (const location of item.locations ?? []) await library.putLocation(target._id, location);
    if (item.module_id) {
      await modules.setLibraryItem(item.module_id, target._id);
      await library.updateItem(target._id, { module_id: item.module_id, kind: 'adventure_module' });
    }
    await library.items.updateOne(
      { _id: item._id },
      { $set: { merged_into: target._id, locations: [], updated_at: new Date() }, $unset: { possible_duplicate_of: '', module_id: '' } },
    );
    await library.refreshMissing([target._id]);
    await library.jobs.updateMany(
      { library_item_id: item._id, status: { $in: ['uploaded', 'converted', 'quick_filled'] } },
      { $set: { status: 'done', note: 'Merged into another item', updated_at: new Date() } },
    );
    this.log(`merged ${item.file_name} into ${target.file_name}`);
    return (await library.getItem(target._id)) ?? target;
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

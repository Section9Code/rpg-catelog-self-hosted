import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BatchState, ExtractRequest, ExtractResult, Extractor } from '../src/extract/extractor.js';
import { MupdfConverter } from '../src/pipeline/converter.js';
import { Pipeline } from '../src/pipeline/pipeline.js';
import type { QuickAnswers, QuickPassClient } from '../src/pipeline/quick-pass.js';
import { DECISIONS, EXTRACTED_MODULE, EXTRACTIONS } from './fixtures/recorded.js';
import { createTestEnv, makePdf, type TestEnv } from './helpers.js';

/** A fake extractor that holds batches until the test ends them, and replays given results. */
class FakeExtractor implements Extractor {
  readonly provider = 'anthropic';
  readonly model = 'claude-opus-5-5';
  submitted: ExtractRequest[][] = [];
  ended = false;
  results: (requests: ExtractRequest[]) => ExtractResult[] = (requests) =>
    requests.map((r) => ({ id: r.id, ok: true, data: EXTRACTED_MODULE, usage: { input_tokens: 1_000_000, output_tokens: 100_000 } }));

  /** Records the batch and returns its id. */
  async submitBatch(requests: ExtractRequest[]): Promise<string> {
    this.submitted.push(requests);
    return `batch_${this.submitted.length}`;
  }

  /** Reports the batch as ended once the test says so. */
  async getBatch(): Promise<BatchState> {
    return { ended: this.ended, status: this.ended ? 'ended' : 'in_progress' };
  }

  /** Returns results for the requests of the given batch. */
  async getResults(batchId: string): Promise<ExtractResult[]> {
    const index = Number(batchId.split('_')[1]) - 1;
    return this.results(this.submitted[index] ?? []);
  }

  /** Extracts one request straight away. */
  async extractOne(request: ExtractRequest): Promise<ExtractResult> {
    return this.results([request])[0]!;
  }
}

describe('Pipeline', () => {
  let env: TestEnv;
  let pipeline: Pipeline;
  let extractor: FakeExtractor;
  let quickAnswers: QuickAnswers;
  let uploads = 0;

  beforeEach(async () => {
    extractor = new FakeExtractor();
    quickAnswers = { decisions: DECISIONS, extractions: EXTRACTIONS, errors: [] };
    const quickPass = { run: async () => quickAnswers } as unknown as QuickPassClient;
    env = await createTestEnv({
      makePipeline: ({ files, modules, library, config }) => {
        pipeline = new Pipeline({
          files,
          modules,
          library,
          converter: new MupdfConverter(),
          quickPass,
          extractor,
          config: config.pipeline,
          log: () => {},
        });
        return pipeline;
      },
    });
  });

  afterEach(async () => {
    await env.cleanup();
  });

  /**
   * Writes a test PDF into the upload folder, as multer would, and adds it to the pipeline.
   */
  async function upload(name: string, pages = ['# Tomb of the Test King', 'Page two']) {
    await mkdir(env.files.uploadDir, { recursive: true });
    const temp = path.join(env.files.uploadDir, `upload-${uploads++}`);
    await writeFile(temp, makePdf('Tomb Metadata Title', pages));
    return pipeline.addUpload(temp, name);
  }

  it('takes a PDF from upload to a live record, then merges the batch while keeping hand edits', async () => {
    const outcome = await upload('tomb.pdf');
    expect(outcome).toMatchObject({ duplicate: false, job: { status: 'uploaded' } });
    expect(await pipeline.processUploads()).toBe(1);

    const job = await env.library.getJob(outcome.job!.id);
    expect(job).toMatchObject({ status: 'quick_filled', module_id: 'tomb_of_the_test_king', page_count: 2 });
    expect(job!.quick_usage!.cost).toBeCloseTo(0.0013);
    const live = await env.modules.get('tomb_of_the_test_king');
    expect(live).toMatchObject({
      active: true,
      fill_status: 'quick',
      module_name: 'Tomb of the Test King',
      author: 'A. Writer',
      page_count: 2,
      library_item_id: outcome.library_item_id,
      cover_image_thumb: `images/items/${outcome.library_item_id}/cover_thumb.webp`,
    });
    const item = await env.library.getItem(outcome.library_item_id);
    expect(item!.source_markdown).toContain('Tomb of the Test King');
    expect(item).toMatchObject({ kind: 'adventure_module', pdf_title: 'Tomb Metadata Title' });

    // Hand edit between the first pass and the batch.
    await env.modules.replace(live!.id, { ...live!, author: 'Edited By Hand' });

    await expect(pipeline.sendBatch()).resolves.toEqual({ sent: 1, batches: ['batch_1'] });
    expect(extractor.submitted[0]![0]).toMatchObject({ id: job!._id, markdown: expect.stringContaining('Tomb') });
    expect(await env.library.getJob(job!._id)).toMatchObject({ status: 'extracting', batch_id: 'batch_1', mode: 'batch' });

    expect(await pipeline.pollBatches()).toBe(0); // still running
    extractor.ended = true;
    expect(await pipeline.pollBatches()).toBe(1);

    const merged = await env.modules.get(live!.id);
    expect(merged).toMatchObject({
      fill_status: 'complete',
      author: 'Edited By Hand',
      publisher: 'Test Press',
      summary: 'Heroes explore a buried tomb.',
      page_count: 2,
      active: true,
    });
    expect(merged!.field_sources).toMatchObject({ author: 'manual', summary: 'llm', page_count: 'pdf' });
    expect(merged!.characters).toHaveLength(1);
    const done = await env.library.getJob(job!._id);
    expect(done).toMatchObject({ status: 'done', usage: { cost: 3 } });
    expect((await env.library.getItem(outcome.library_item_id))!.publisher).toBe('Test Press');
  });

  it('skips a file it has seen before', async () => {
    const first = await upload('a.pdf');
    const second = await upload('copy of a.pdf');
    expect(second).toMatchObject({ duplicate: true, library_item_id: first.library_item_id, job: { id: first.job!.id } });
    expect(await env.library.jobs.countDocuments()).toBe(1);
  });

  it('catalogs a file Jev calls a rulebook without making a module or sending it to a batch', async () => {
    quickAnswers = {
      decisions: { answers: { kind: { type: 'choice', choice: 'rulebook', confidence: 0.9, probabilities: { adventure_module: 0.05, rulebook: 0.9 } } } },
      extractions: null,
      errors: [],
    };
    const outcome = await upload('rules.pdf');
    await pipeline.processUploads();
    expect(await env.library.getJob(outcome.job!.id)).toMatchObject({ status: 'done' });
    expect(await env.library.getItem(outcome.library_item_id)).toMatchObject({ kind: 'rulebook', title: 'Tomb Metadata Title' });
    expect(await env.modules.count()).toBe(0);
    expect((await pipeline.sendBatch()).sent).toBe(0);
  });

  it('goes live under the PDF title when the first pass is not available', async () => {
    quickAnswers = { decisions: null, extractions: null, errors: ['no key'] };
    await upload('book.pdf', ['no heading here']);
    await pipeline.processUploads();
    expect(await env.modules.get('tomb_metadata_title')).toMatchObject({ active: true, fill_status: 'quick', publisher: 'Unknown' });
  });

  it('fails a job whose result is refused, and a retry puts it back in the queue', async () => {
    extractor.results = (requests) => requests.map((r) => ({ id: r.id, ok: false, error: 'The model declined to extract this book' }));
    const outcome = await upload('tomb.pdf');
    await pipeline.processUploads();
    await pipeline.sendBatch();
    extractor.ended = true;
    await pipeline.pollBatches();
    const failed = await env.library.getJob(outcome.job!.id);
    expect(failed).toMatchObject({ status: 'failed', failed_at: 'extracting', error: 'The model declined to extract this book' });
    expect(await env.modules.get('tomb_of_the_test_king')).toMatchObject({ active: true, fill_status: 'quick' });

    await expect(pipeline.retry(failed!._id)).resolves.toMatchObject({ status: 'quick_filled' });
    expect((await env.library.getJob(failed!._id))!.error).toBeUndefined();
  });

  it('fails a job whose result does not validate', async () => {
    extractor.results = (requests) => requests.map((r) => ({ id: r.id, ok: true, data: { ...EXTRACTED_MODULE, module_name: '' }, usage: { input_tokens: 1, output_tokens: 1 } }));
    const outcome = await upload('tomb.pdf');
    await pipeline.processUploads();
    await pipeline.sendBatch();
    extractor.ended = true;
    await pipeline.pollBatches();
    expect(await env.library.getJob(outcome.job!.id)).toMatchObject({ status: 'failed', error: expect.stringMatching(/invalid/) });
  });

  it('extracts one book now, and can queue it again from the module', async () => {
    const outcome = await upload('tomb.pdf');
    await pipeline.processUploads();
    const { started } = await pipeline.extractNow(outcome.job!.id);
    await started;
    expect(await env.library.getJob(outcome.job!.id)).toMatchObject({ status: 'done', mode: 'single', usage: { cost: 6 } });
    expect(await env.modules.get('tomb_of_the_test_king')).toMatchObject({ fill_status: 'complete' });

    await expect(pipeline.reExtract('tomb_of_the_test_king')).resolves.toMatchObject({ status: 'quick_filled' });
    expect(await env.modules.get('tomb_of_the_test_king')).toMatchObject({ fill_status: 'quick' });
  });

  it('fails a conversion with the reason and restarts interrupted ones', async () => {
    const outcome = await upload('blank.pdf', ['']);
    await pipeline.processUploads();
    expect(await env.library.getJob(outcome.job!.id)).toMatchObject({ status: 'failed', failed_at: 'converting', error: expect.stringMatching(/no text layer/) });

    await env.library.jobs.updateOne({ _id: outcome.job!.id }, { $set: { status: 'converting' } });
    expect(await env.library.resetInterrupted()).toBe(1);
    expect(await env.library.getJob(outcome.job!.id)).toMatchObject({ status: 'uploaded' });
  });

  it('refuses files that are not PDFs or DOCX', async () => {
    await mkdir(env.files.uploadDir, { recursive: true });
    const temp = path.join(env.files.uploadDir, 'notes');
    await writeFile(temp, 'hello');
    await expect(pipeline.addUpload(temp, 'notes.txt')).rejects.toThrow('is not a PDF or DOCX file');
  });
});

import { mkdirSync } from 'node:fs';
import { Router, type Request } from 'express';
import multer from 'multer';
import { requireAdmin } from '../lib/auth.js';
import { HttpError } from '../lib/http-error.js';
import type { JobStatus } from '../models/library.model.js';
import { toApiJob, toApiItem } from '../services/library-repository.js';
import type { RouteContext } from './context.js';

/** Most files one upload request may carry. */
export const MAX_FILES_PER_UPLOAD = 50;
/** Most characters of markdown returned with a job; the full text has its own route. */
export const MARKDOWN_PREVIEW_CHARS = 20_000;

const STATUSES = new Set<JobStatus>([
  'uploaded', 'converting', 'converted', 'quick_filled', 'extracting', 'done', 'failed',
]);

/**
 * Reads the :id route parameter as a job id (24 hex characters). Anything else is a 404.
 */
function readJobId(req: Request): string {
  const id = req.params['id'];
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) throw new HttpError(404, 'Import job not found');
  return id;
}

/**
 * Multipart file names arrive as UTF-8 bytes read as Latin-1. Turns them back into UTF-8,
 * leaving names that are already proper text alone.
 */
export function decodeFileName(name: string): string {
  if (!/^[\u0000-\u00ff]*$/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
}

/**
 * Builds the admin routes of the PDF import pipeline: upload, job list and detail, retry,
 * extract now and send the queue now. They sit under /api/import next to the CLI JSON import.
 */
export function pipelineRouter({ config, files, library, pipeline }: RouteContext): Router {
  const router = Router();
  router.use(requireAdmin(config.tokenSecret));

  mkdirSync(files.uploadDir, { recursive: true });
  const pdfUpload = multer({
    storage: multer.diskStorage({ destination: files.uploadDir }),
    limits: { fileSize: config.pipeline.maxUploadMb * 1024 * 1024, files: MAX_FILES_PER_UPLOAD },
  });

  router.post('/pdf', pdfUpload.array('files', MAX_FILES_PER_UPLOAD), async (req, res) => {
    const uploaded = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (uploaded.length === 0) throw new HttpError(400, 'Attach one or more PDFs as the "files" field');
    const results = [];
    const errors: { file_name: string; error: string }[] = [];
    for (const file of uploaded) {
      const name = decodeFileName(file.originalname);
      try {
        results.push(await pipeline.addUpload(file.path, name));
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        errors.push({ file_name: name, error: err.message });
      }
    }
    void pipeline.processUploads().catch((err: unknown) => console.error(err));
    res.status(results.length > 0 ? 202 : 400).json({ results, errors });
  });

  router.get('/status', async (_req, res) => {
    const p = config.pipeline;
    res.json({
      counts: await library.countJobsByStatus(),
      converter: p.converter,
      first_pass: Boolean(p.openrouterApiKey),
      extract_provider: pipeline.canExtract ? p.extractProvider : 'none',
      extract_model: pipeline.canExtract ? p.extractModel : null,
      batch_interval_minutes: p.batchIntervalMinutes,
      max_upload_mb: p.maxUploadMb,
    });
  });

  router.get('/jobs', async (req, res) => {
    const status = typeof req.query['status'] === 'string' ? (req.query['status'] as JobStatus) : undefined;
    if (status && !STATUSES.has(status)) throw new HttpError(400, 'Unknown status');
    const jobs = await library.listJobs(status);
    res.json({ items: jobs.map(toApiJob) });
  });

  router.get('/jobs/:id', async (req, res) => {
    const job = await library.getJob(readJobId(req));
    if (!job) throw new HttpError(404, 'Import job not found');
    const item = await library.getItem(job.library_item_id);
    const markdown = item?.source_markdown ?? '';
    res.json({
      job: toApiJob(job),
      item: item ? toApiItem(item) : null,
      markdown_length: markdown.length,
      markdown_preview: markdown.slice(0, MARKDOWN_PREVIEW_CHARS),
    });
  });

  router.get('/jobs/:id/markdown', async (req, res) => {
    const job = await library.getJob(readJobId(req));
    const item = job ? await library.getItem(job.library_item_id) : null;
    if (!item?.source_markdown) throw new HttpError(404, 'No markdown for this job yet');
    const name = item.file_name.replace(/\.[a-z0-9]+$/i, '').replace(/[^\w .-]+/g, '_') || 'book';
    res.type('text/markdown; charset=utf-8');
    res.attachment(`${name}.md`);
    res.send(item.source_markdown);
  });

  router.post('/jobs/:id/retry', async (req, res) => {
    res.json(await pipeline.retry(readJobId(req)));
  });

  router.post('/jobs/:id/extract-now', async (req, res) => {
    const id = readJobId(req);
    const { started } = await pipeline.extractNow(id);
    started.catch((err: unknown) => console.error(err));
    const job = await library.getJob(id);
    res.status(202).json(job ? toApiJob(job) : null);
  });

  router.post('/batches/send', async (_req, res) => {
    if (!pipeline.canExtract) throw new HttpError(409, 'No extraction provider is configured. Set an API key in .env');
    res.json(await pipeline.sendBatch());
  });

  return router;
}

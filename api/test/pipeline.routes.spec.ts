import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MupdfConverter } from '../src/pipeline/converter.js';
import { Pipeline } from '../src/pipeline/pipeline.js';
import { decodeFileName } from '../src/routes/pipeline.routes.js';
import { createTestEnv, makePdf, type TestEnv } from './helpers.js';

/**
 * Waits until the background conversion started by an upload has finished.
 */
async function settle(env: TestEnv, jobId: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const job = await env.library.getJob(jobId);
    if (job && !['uploaded', 'converting', 'converted'].includes(job.status)) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('job did not settle');
}

describe('import pipeline routes', () => {
  let env: TestEnv;

  beforeEach(async () => {
    env = await createTestEnv({
      env: { CONVERTER: 'mupdf' },
      makePipeline: ({ files, modules, library, config }) =>
        new Pipeline({ files, modules, library, config: config.pipeline, converter: new MupdfConverter(), quickPass: null, extractor: null, log: () => {} }),
    });
  });

  afterEach(async () => {
    await env.cleanup();
  });

  const auth = () => ({ Authorization: `Bearer ${env.adminToken}` });

  it('needs an admin login', async () => {
    await request(env.app).get('/api/import/jobs').expect(401);
    await request(env.app).post('/api/import/pdf').expect(401);
  });

  it('uploads PDFs, lists the jobs and shows one with its markdown', async () => {
    const res = await request(env.app)
      .post('/api/import/pdf')
      .set(auth())
      .attach('files', makePdf('Route Test Book', ['# Route Test Book', 'More']), 'route.pdf')
      .attach('files', Buffer.from('hello'), 'notes.txt')
      .expect(202);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.errors).toEqual([{ file_name: 'notes.txt', error: '"notes.txt" is not a PDF or DOCX file' }]);
    const jobId: string = res.body.results[0].job.id;
    await settle(env, jobId);

    const list = await request(env.app).get('/api/import/jobs').set(auth()).expect(200);
    expect(list.body.items).toEqual([expect.objectContaining({ id: jobId, status: 'quick_filled', module_id: 'route_test_book' })]);
    await request(env.app).get('/api/import/jobs?status=done').set(auth()).expect(200, { items: [] });
    await request(env.app).get('/api/import/jobs?status=bogus').set(auth()).expect(400);

    const detail = await request(env.app).get(`/api/import/jobs/${jobId}`).set(auth()).expect(200);
    expect(detail.body.item).toMatchObject({ kind: 'adventure_module', page_count: 2 });
    expect(detail.body.item.source_markdown).toBeUndefined();
    expect(detail.body.markdown_preview).toContain('Route Test Book');

    const md = await request(env.app).get(`/api/import/jobs/${jobId}/markdown`).set(auth()).expect(200);
    expect(md.headers['content-type']).toMatch(/text\/markdown/);
    expect(md.headers['content-disposition']).toContain('route.md');

    await request(env.app).get('/api/import/jobs/not-an-id').set(auth()).expect(404);
    await request(env.app).get('/api/import/jobs/0123456789abcdef01234567').set(auth()).expect(404);

    const module = await request(env.app).get('/api/modules/route_test_book').expect(200);
    expect(module.body).toMatchObject({ fill_status: 'quick', page_count: 2 });
    await request(env.app).get(`/files/${module.body.cover_image_thumb}`).expect(200);
  });

  it('reports the pipeline status and refuses extraction without a provider', async () => {
    const status = await request(env.app).get('/api/import/status').set(auth()).expect(200);
    expect(status.body).toMatchObject({ converter: 'mupdf', first_pass: false, extract_provider: 'none', max_upload_mb: 500 });
    await request(env.app).post('/api/import/batches/send').set(auth()).expect(409);
  });

  it('retries only failed jobs', async () => {
    const res = await request(env.app).post('/api/import/pdf').set(auth()).attach('files', makePdf('Blank', ['']), 'blank.pdf').expect(202);
    const jobId: string = res.body.results[0].job.id;
    await settle(env, jobId);
    expect(await env.library.getJob(jobId)).toMatchObject({ status: 'failed' });
    await request(env.app).post(`/api/import/jobs/${jobId}/retry`).set(auth()).expect(200);
    await settle(env, jobId);
    expect(await env.library.getJob(jobId)).toMatchObject({ status: 'failed', attempts: 2 });
    await request(env.app).post(`/api/import/jobs/${jobId}/retry`).set(auth()).expect(200);
    await settle(env, jobId);
  });

  it('refuses to retry a job that has not failed', async () => {
    const res = await request(env.app).post('/api/import/pdf').set(auth()).attach('files', makePdf('Fine', ['# Fine']), 'f.pdf').expect(202);
    const jobId: string = res.body.results[0].job.id;
    await settle(env, jobId);
    await request(env.app).post(`/api/import/jobs/${jobId}/retry`).set(auth()).expect(409);
    await request(env.app).post(`/api/import/jobs/${jobId}/extract-now`).set(auth()).expect(409);
  });

  it('keeps library files private', async () => {
    const res = await request(env.app).post('/api/import/pdf').set(auth()).attach('files', makePdf('Secret', ['# Secret']), 's.pdf').expect(202);
    await settle(env, res.body.results[0].job.id);
    const item = await env.library.getItem(res.body.results[0].library_item_id);
    await request(env.app).get(`/files/library/${item!.file_path}`).expect(404);
    await request(env.app).get(`/files/${item!.file_path}`).expect(404);
  });

  it('unlocks an edited field and refuses re-extraction of a module with no PDF', async () => {
    const res = await request(env.app).post('/api/import/pdf').set(auth()).attach('files', makePdf('Lock Test', ['# Lock Test']), 'l.pdf').expect(202);
    await settle(env, res.body.results[0].job.id);
    const live = await env.modules.get('lock_test');
    await env.modules.replace('lock_test', { ...live!, author: 'Me' });
    expect((await env.modules.get('lock_test'))!.edited_fields).toContain('author');
    const unlocked = await request(env.app).post('/api/modules/lock_test/unlock').set(auth()).send({ field: 'author' }).expect(200);
    expect(unlocked.body.edited_fields).not.toContain('author');
    await request(env.app).post('/api/modules/lock_test/unlock').set(auth()).send({ field: 'active' }).expect(400);
    await request(env.app).post('/api/modules/lock_test/re-extract').set(auth()).expect(202);

    await env.modules.create({ ...live!, module_name: 'Hand Made' });
    await request(env.app).post('/api/modules/hand_made/re-extract').set(auth()).expect(409);
    await request(env.app).post('/api/modules/nope/re-extract').set(auth()).expect(404);
  });

  it('unlinks the library item when its module is deleted', async () => {
    const res = await request(env.app).post('/api/import/pdf').set(auth()).attach('files', makePdf('Gone', ['# Gone']), 'g.pdf').expect(202);
    await settle(env, res.body.results[0].job.id);
    await request(env.app).delete('/api/modules/gone').set(auth()).expect(204);
    expect((await env.library.getItem(res.body.results[0].library_item_id))!.module_id).toBeUndefined();
  });
});

describe('decodeFileName', () => {
  it('turns Latin-1 read UTF-8 back into text and leaves proper text alone', () => {
    expect(decodeFileName(Buffer.from('Château.pdf', 'utf8').toString('latin1'))).toBe('Château.pdf');
    expect(decodeFileName('plain.pdf')).toBe('plain.pdf');
    expect(decodeFileName('日本.pdf')).toBe('日本.pdf');
  });
});

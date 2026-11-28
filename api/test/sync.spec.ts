import { mkdir, mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MupdfConverter } from '../src/pipeline/converter.js';
import { Pipeline } from '../src/pipeline/pipeline.js';
import type { QuickAnswers, QuickPassClient } from '../src/pipeline/quick-pass.js';
import { SourceRepository } from '../src/services/source-repository.js';
import { SourceSync } from '../src/sources/sync.js';
import { createTestEnv, makePdf, makePng, type TestEnv } from './helpers.js';

/**
 * A first pass that calls a book a rulebook when its text mentions rules, and an adventure otherwise.
 */
function fakeQuickPass(): QuickPassClient {
  const answers = (markdown: string): QuickAnswers => {
    const rules = /rules/i.test(markdown);
    return {
      decisions: {
        answers: {
          kind: {
            type: 'choice',
            choice: rules ? 'rulebook' : 'adventure_module',
            confidence: 0.9,
            probabilities: rules ? { rulebook: 0.9, adventure_module: 0.05 } : { adventure_module: 0.95 },
          },
        },
      },
      extractions: null,
      errors: [],
    };
  };
  return { run: async (markdown: string) => answers(markdown) } as unknown as QuickPassClient;
}

describe('SourceSync', () => {
  let env: TestEnv;
  let pipeline: Pipeline;
  let sources: SourceRepository;
  let sync: SourceSync;
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'rpg-local-root-'));
    env = await createTestEnv({
      env: { LOCAL_SOURCE_ROOT: root },
      makePipeline: ({ files, modules, library, config }) => {
        pipeline = new Pipeline({
          files,
          modules,
          library,
          converter: new MupdfConverter(),
          quickPass: fakeQuickPass(),
          extractor: null,
          config: config.pipeline,
          log: () => {},
        });
        return pipeline;
      },
    });
    sources = new SourceRepository(env.db);
    sync = new SourceSync({ sources, library: env.library, files: env.files, pipeline, config: env.config.pipeline, log: () => {}, processAfterSync: false });
  });

  afterEach(async () => {
    await env.cleanup();
    await rm(root, { recursive: true, force: true });
  });

  /** Writes a file under the local root, making its folders. */
  async function put(rel: string, data: Buffer | string): Promise<void> {
    await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await writeFile(path.join(root, rel), data);
  }

  /** Adds a local source over a folder under the root. */
  async function addSource(folder: string, name = folder) {
    return sources.create({ type: 'local', name, enabled: true, settings: { path: folder } });
  }

  it('catalogs every kind of file, then follows renames, changes and removals', async () => {
    await put('shelf/adventures/tomb.pdf', makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'A dungeon']));
    await put('shelf/rules/core.pdf', makePdf('Core Rules', ['# Core Rules', 'The rules of play']));
    await put('shelf/maps/cave.png', await makePng(300, 200));
    await put('shelf/notes.txt', 'notes');
    const source = await addSource('shelf');

    expect(await sync.sync(source._id)).toMatchObject({ seen: 4, added: 4, unchanged: 0, missing: 0, errors: 0 });
    await pipeline.processUploads();
    const all = (await env.library.listItems({})).items;
    const byName = Object.fromEntries(all.map((i) => [i.file_name, i]));
    expect(byName['tomb.pdf']).toMatchObject({ kind: 'adventure_module', title: 'Tomb of the Test King' });
    expect(byName['tomb.pdf']!.module_id).toBeDefined();
    expect(byName['core.pdf']).toMatchObject({ kind: 'rulebook' });
    expect(byName['core.pdf']!.module_id).toBeUndefined();
    expect(byName['cave.png']).toMatchObject({ kind: 'map', cover_image_thumb: expect.stringContaining('cover_thumb.webp') });
    expect(byName['notes.txt']).toMatchObject({ kind: 'other' });
    expect(byName['tomb.pdf']!.locations).toMatchObject([{ source_id: source._id, key: 'adventures/tomb.pdf', folder: 'adventures' }]);
    expect(await env.library.jobs.countDocuments()).toBe(2);
    expect(await env.library.jobs.countDocuments({ status: 'quick_filled' })).toBe(1);

    // Nothing changed: no downloads, everything unchanged.
    expect(await sync.sync(source._id)).toMatchObject({ seen: 4, unchanged: 4, added: 0 });

    // Rename, change and remove.
    await rename(path.join(root, 'shelf/adventures/tomb.pdf'), path.join(root, 'shelf/adventures/tomb-renamed.pdf'));
    await put('shelf/rules/core.pdf', makePdf('Core Rules', ['# Core Rules', 'The rules of play, second printing']));
    await unlink(path.join(root, 'shelf/notes.txt'));
    expect(await sync.sync(source._id)).toMatchObject({ seen: 3, linked: 1, updated: 1, missing: 2 });

    const tomb = await env.library.getItem(byName['tomb.pdf']!._id);
    expect(tomb!.missing).toBe(false);
    expect(tomb!.locations!.find((l) => !l.missing)).toMatchObject({ key: 'adventures/tomb-renamed.pdf' });
    const notes = await env.library.getItem(byName['notes.txt']!._id);
    expect(notes!.missing).toBe(true);
    expect((await env.library.listItems({})).items.map((i) => i.file_name)).not.toContain('notes.txt');
    const core = await env.library.getItem(byName['core.pdf']!._id);
    expect(core!.sha256).not.toBe(byName['core.pdf']!.sha256);
    expect(await env.library.jobs.countDocuments({ library_item_id: core!._id })).toBe(2);
    expect(await env.library.jobs.countDocuments()).toBe(3);

    // The file comes back: the item shows again with its edits.
    await put('shelf/notes.txt', 'notes');
    expect(await sync.sync(source._id)).toMatchObject({ added: 0, errors: 0 });
    expect((await env.library.getItem(notes!._id))!.missing).toBe(false);
  });

  it('keeps one item for the same file in two sources, and processes it once', async () => {
    const pdf = makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'A dungeon']);
    await put('drive-copy/tomb.pdf', pdf);
    await put('nas/Adventures/Tomb (copy).pdf', pdf);
    const first = await addSource('drive-copy', 'Drive');
    const second = await addSource('nas', 'NAS');
    expect(await sync.sync(first._id)).toMatchObject({ added: 1 });
    expect(await sync.sync(second._id)).toMatchObject({ added: 0, linked: 1 });
    const { items } = await env.library.listItems({});
    expect(items).toHaveLength(1);
    expect(items[0]!.locations!.map((l) => l.source_id).sort()).toEqual([first._id, second._id].sort());
    expect(await env.library.jobs.countDocuments()).toBe(1);
    expect((await env.library.listItems({ source_id: second._id, folder: 'Adventures' })).total).toBe(1);

    // Deleting a source drops its locations but keeps the item.
    await env.library.dropSourceLocations(second._id);
    expect((await env.library.getItem(items[0]!._id))!.locations).toHaveLength(1);
  });

  it('records a failed sync on the source', async () => {
    const source = await addSource('does-not-exist');
    await expect(sync.sync(source._id)).rejects.toThrow(/Sync failed/);
    expect(await sources.get(source._id)).toMatchObject({ last_sync_status: 'failed', last_error: expect.stringContaining('ENOENT') });
    expect(await sync.test(source)).toMatchObject({ ok: false });
  });

  it('holds a likely duplicate, then merges it or keeps both through the API', async () => {
    await put('a/tomb.pdf', makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'A dungeon']));
    await put('a/tomb-scan.pdf', makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'A dungeon, scanned']));
    await put('a/other.pdf', makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'Another', 'printing']));
    const source = await addSource('a');
    await sync.sync(source._id);
    await pipeline.processUploads();

    const auth = { Authorization: `Bearer ${env.adminToken}` };
    const dupes = await request(env.app).get('/api/library?duplicates=true').set(auth).expect(200);
    expect(dupes.body.total).toBe(1);
    const dupe = dupes.body.items[0] as { id: string; possible_duplicate_of: string; file_name: string };
    expect(dupe.module_id).toBeUndefined();
    const job = await env.library.jobs.findOne({ library_item_id: dupe.id });
    expect(job).toMatchObject({ status: 'done', note: expect.stringContaining('duplicate') });
    // The three page book has another page count, so it is its own module.
    const other = (await env.library.listItems({ search: 'Tomb' })).items.filter((i) => i.page_count === 3);
    expect(other[0]!.module_id).toBeDefined();

    const detail = await request(env.app).get(`/api/library/${dupe.id}`).set(auth).expect(200);
    expect(detail.body.duplicate_of.id).toBe(dupe.possible_duplicate_of);

    await request(env.app).post(`/api/library/${dupe.id}/merge`).send({ into: dupe.id }).set(auth).expect(400);
    const merged = await request(env.app).post(`/api/library/${dupe.id}/merge`).send({ into: dupe.possible_duplicate_of }).set(auth).expect(200);
    expect(merged.body.locations).toHaveLength(2);
    expect((await request(env.app).get('/api/library').expect(200)).body.total).toBe(2);
    await request(env.app).get(`/api/library/${dupe.id}`).expect(404);

    // A later sync keeps the merged file's location on the item it was merged into.
    expect(await sync.sync(source._id)).toMatchObject({ unchanged: 3 });
    expect((await env.library.getItem(dupe.possible_duplicate_of))!.locations).toHaveLength(2);
  });

  it('keeps both, which makes the held duplicate a module of its own', async () => {
    await put('a/tomb.pdf', makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'A dungeon']));
    await put('a/tomb-scan.pdf', makePdf('Tomb of the Test King', ['# Tomb of the Test King', 'A dungeon, scanned']));
    await sync.sync((await addSource('a'))._id);
    await pipeline.processUploads();
    const [dupe] = (await env.library.listItems({ duplicates: true })).items;
    const auth = { Authorization: `Bearer ${env.adminToken}` };
    await request(env.app).post(`/api/library/${dupe!._id}/keep-both`).expect(401);
    const kept = await request(env.app).post(`/api/library/${dupe!._id}/keep-both`).set(auth).expect(200);
    expect(kept.body).toMatchObject({ duplicate_checked: true, module_id: expect.any(String) });
    expect(kept.body.possible_duplicate_of).toBeUndefined();
  });
});

describe('library and sources routes', () => {
  let env: TestEnv;
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'rpg-local-root-'));
    env = await createTestEnv({ env: { LOCAL_SOURCE_ROOT: root, SFTP_KEY_FILE: path.join(root, 'no-key') } });
  });

  afterEach(async () => {
    await env.cleanup();
    await rm(root, { recursive: true, force: true });
  });

  it('manages sources, tests and syncs them, for admins only', async () => {
    const auth = { Authorization: `Bearer ${env.adminToken}` };
    await request(env.app).get('/api/sources').expect(401);
    const info = await request(env.app).get('/api/sources/info').set(auth).expect(200);
    expect(info.body).toMatchObject({ service_account_email: null, sftp_key_present: false, local_root: root });

    await mkdir(path.join(root, 'books'), { recursive: true });
    await writeFile(path.join(root, 'books/readme.txt'), 'hello');
    const created = await request(env.app)
      .post('/api/sources')
      .set(auth)
      .send({ type: 'local', name: 'Books', settings: { path: 'books' } })
      .expect(201);
    const id = created.body.id as string;
    const tested = await request(env.app).post(`/api/sources/${id}/test`).set(auth).expect(200);
    expect(tested.body).toEqual({ ok: true, file_count: 1, sample: ['readme.txt'] });

    await request(env.app).post(`/api/sources/${id}/sync`).set(auth).expect(202);
    await expect.poll(async () => (await request(env.app).get('/api/sources').set(auth)).body[0].last_sync_status).toBe('ok');
    const listed = await request(env.app).get('/api/library').expect(200);
    expect(listed.body.items[0]).toMatchObject({ title: 'readme', kind: 'other', locations: [{ folder: '', name: 'readme.txt' }] });
    expect(listed.body.items[0].sha256).toBeUndefined();
    expect(listed.body.items[0].locations[0].key).toBeUndefined();

    await request(env.app).put(`/api/sources/${id}`).set(auth).send({ type: 'sftp', name: 'x', settings: { host: 'h', username: 'u' } }).expect(400);
    await request(env.app).put(`/api/sources/${id}`).set(auth).send({ type: 'local', name: 'Renamed', enabled: false, settings: { path: 'books' } }).expect(200);
    await request(env.app).delete(`/api/sources/${id}`).set(auth).expect(204);
    expect((await request(env.app).get('/api/sources').set(auth)).body).toEqual([]);
    expect((await env.library.listItems({})).items[0]!.locations).toEqual([]);
  });

  it('saves an SFTP fingerprint the admin accepted', async () => {
    const auth = { Authorization: `Bearer ${env.adminToken}` };
    const created = await request(env.app)
      .post('/api/sources')
      .set(auth)
      .send({ type: 'sftp', name: 'NAS', settings: { host: 'nas.local', username: 'reader', path: '/rpg' } })
      .expect(201);
    const tested = await request(env.app).post(`/api/sources/${created.body.id}/test`).set(auth).expect(200);
    expect(tested.body).toMatchObject({ ok: false, error: expect.stringContaining('No SFTP private key') });
    await request(env.app).post(`/api/sources/${created.body.id}/fingerprint`).set(auth).send({ fingerprint: 'nope' }).expect(400);
    const fp = `SHA256:${'A'.repeat(43)}`;
    const saved = await request(env.app).post(`/api/sources/${created.body.id}/fingerprint`).set(auth).send({ fingerprint: fp.slice(7) }).expect(200);
    expect(saved.body.settings.host_fingerprint).toBe(fp);
  });

  it('lets an admin edit an item, locking the fields, and treat it as a module', async () => {
    const auth = { Authorization: `Bearer ${env.adminToken}` };
    const item = await env.library.createItem({
      title: 'Some Book',
      kind: 'supplement',
      file_name: 'book.pdf',
      mime_type: 'application/pdf',
      size_bytes: 10,
      sha256: 'a'.repeat(64),
      file_path: `${'a'.repeat(64)}.pdf`,
      source_markdown: '# Some Book',
      page_count: 2,
      locations: [],
    });
    await request(env.app).put(`/api/library/${item._id}`).send({ title: 'x' }).expect(401);
    await request(env.app).put(`/api/library/${item._id}`).set(auth).send({ kind: 'spaceship' }).expect(400);
    await request(env.app).put(`/api/library/${item._id}`).set(auth).send({ title: '' }).expect(400);
    const edited = await request(env.app).put(`/api/library/${item._id}`).set(auth).send({ title: 'The Real Title', author: 'Me' }).expect(200);
    expect(edited.body).toMatchObject({ title: 'The Real Title', author: 'Me', edited_fields: ['author', 'title'] });
    expect(edited.body.field_sources).toMatchObject({ title: 'manual', author: 'manual' });

    const treated = await request(env.app).post(`/api/library/${item._id}/treat-as-module`).set(auth).expect(200);
    const moduleId = treated.body.module_id as string;
    const module = await request(env.app).get(`/api/modules/${moduleId}`).set(auth).expect(200);
    expect(module.body).toMatchObject({ module_name: 'The Real Title', author: 'Me', library_item_id: item._id, page_count: 2 });
    expect(await env.library.getItem(item._id)).toMatchObject({ kind: 'adventure_module', module_id: moduleId });
    expect(await env.library.jobs.findOne({ library_item_id: item._id })).toMatchObject({ status: 'quick_filled', module_id: moduleId });
    await request(env.app).put(`/api/library/${item._id}`).set(auth).send({ kind: 'map' }).expect(409);

    const facets = await request(env.app).get('/api/library/facets').expect(200);
    expect(facets.body).toEqual({ systems: [], folders: [] });
    await request(env.app).get('/api/library?kind=spaceship').expect(400);
  });
});

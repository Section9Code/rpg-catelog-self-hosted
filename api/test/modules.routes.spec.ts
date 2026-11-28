import { existsSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, makePng, minimalModule, type TestEnv } from './helpers.js';

let env: TestEnv;
const auth = (): [string, string] => ['Authorization', `Bearer ${env.adminToken}`];

beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.db.collection('modules').deleteMany({});
});

/**
 * Creates a module through the API as admin and returns its id.
 */
async function create(name: string, extra: Record<string, unknown> = {}): Promise<string> {
  const res = await request(env.app).post('/api/modules').set(...auth()).send(minimalModule(name, extra)).expect(201);
  return res.body.id as string;
}

describe('health', () => {
  it('reports ok when Mongo answers', async () => {
    await request(env.app).get('/api/health').expect(200, { status: 'ok' });
  });
});

describe('POST /api/modules', () => {
  it('needs an admin token', async () => {
    await request(env.app).post('/api/modules').send(minimalModule('X')).expect(401);
  });

  it('creates a module with an id from its name and timestamps', async () => {
    const res = await request(env.app).post('/api/modules').set(...auth()).send(minimalModule('The Big Dungeon!')).expect(201);
    expect(res.body).toMatchObject({ id: 'the_big_dungeon', module_name: 'The Big Dungeon!', edited_fields: [] });
    expect(res.body).not.toHaveProperty('_id');
    expect(res.body.created_at).toBeTruthy();
  });

  it('returns 409 for a name that is taken', async () => {
    await create('Same');
    await request(env.app).post('/api/modules').set(...auth()).send(minimalModule('Same')).expect(409);
  });

  it('returns 400 naming the bad field', async () => {
    const res = await request(env.app).post('/api/modules').set(...auth()).send(minimalModule('X', { page_count: 'ten' })).expect(400);
    expect(res.body.error).toContain('page_count');
  });

  it('returns 400 for a body that is not JSON', async () => {
    await request(env.app).post('/api/modules').set(...auth()).set('Content-Type', 'application/json').send('{bad').expect(400);
  });
});

describe('GET /api/modules', () => {
  beforeEach(async () => {
    await create('Alpha Crypt', { themes: ['undead'], level: { min: 1, max: 3, display: '1-3' } });
    await create('Beta Heist', { themes: ['heist'], adventure_type: 'heist', level: { min: 5, max: 7, display: '5-7' }, system: 'Mothership', system_family: 'Sci-Fi' });
    await create('Hidden Draft', { active: false });
  });

  it('lists active modules only for the public', async () => {
    const res = await request(env.app).get('/api/modules').expect(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((m: { id: string }) => m.id).sort()).toEqual(['alpha_crypt', 'beta_heist']);
  });

  it('lets admins include inactive modules', async () => {
    const res = await request(env.app).get('/api/modules?includeInactive=true').set(...auth()).expect(200);
    expect(res.body.total).toBe(3);
  });

  it('lets admins list only unpublished modules', async () => {
    const res = await request(env.app).get('/api/modules?active=false').set(...auth()).expect(200);
    expect(res.body.items.map((m: { id: string }) => m.id)).toEqual(['hidden_draft']);
  });

  it('ignores includeInactive for the public', async () => {
    const res = await request(env.app).get('/api/modules?includeInactive=true').expect(200);
    expect(res.body.total).toBe(2);
  });

  it('searches text anywhere in the name, ignoring case', async () => {
    const res = await request(env.app).get('/api/modules?search=CRYPT').expect(200);
    expect(res.body.items.map((m: { id: string }) => m.id)).toEqual(['alpha_crypt']);
  });

  it('filters by overlapping level range', async () => {
    const res = await request(env.app).get('/api/modules?levelMin=4&levelMax=5').expect(200);
    expect(res.body.items.map((m: { id: string }) => m.id)).toEqual(['beta_heist']);
  });

  it('filters by theme and system family', async () => {
    expect((await request(env.app).get('/api/modules?themes=undead').expect(200)).body.total).toBe(1);
    expect((await request(env.app).get('/api/modules?systemFamily=Sci-Fi').expect(200)).body.total).toBe(1);
  });

  it('sorts by name and pages', async () => {
    const res = await request(env.app).get('/api/modules?sort=name&pageSize=1&page=2').expect(200);
    expect(res.body).toMatchObject({ total: 2, page: 2, pageSize: 1 });
    expect(res.body.items[0].id).toBe('beta_heist');
  });

  it('caps the page size', async () => {
    const res = await request(env.app).get('/api/modules?pageSize=5000').expect(200);
    expect(res.body.pageSize).toBe(100);
  });

  it('returns the newest active modules for the home page', async () => {
    const res = await request(env.app).get('/api/modules/recent').expect(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].id).toBe('beta_heist');
  });
});

describe('GET /api/modules/:id', () => {
  it('returns an active module', async () => {
    const id = await create('Open One');
    const res = await request(env.app).get(`/api/modules/${id}`).expect(200);
    expect(res.body.module_name).toBe('Open One');
  });

  it('hides inactive modules from the public but not from admins', async () => {
    const id = await create('Secret', { active: false });
    await request(env.app).get(`/api/modules/${id}`).expect(404);
    await request(env.app).get(`/api/modules/${id}`).set(...auth()).expect(200);
  });

  it('returns 404 for ids that are not valid', async () => {
    await request(env.app).get('/api/modules/..%2F..').expect(404);
  });
});

describe('PUT /api/modules/:id', () => {
  it('replaces fields, keeps created_at and records hand edits', async () => {
    const id = await create('Edit Me');
    const before = await request(env.app).get(`/api/modules/${id}`).expect(200);
    const res = await request(env.app)
      .put(`/api/modules/${id}`)
      .set(...auth())
      .send(minimalModule('Edit Me', { summary: 'New summary', themes: ['undead', 'ooze'] }))
      .expect(200);
    expect(res.body).toMatchObject({ id, summary: 'New summary', created_at: before.body.created_at });
    expect(res.body.edited_fields).toEqual(['summary', 'themes']);
    expect(res.body.field_sources).toEqual({ summary: 'manual', themes: 'manual' });
  });

  it('keeps the id when the name changes', async () => {
    const id = await create('Old Name');
    const res = await request(env.app).put(`/api/modules/${id}`).set(...auth()).send(minimalModule('New Name')).expect(200);
    expect(res.body).toMatchObject({ id: 'old_name', module_name: 'New Name' });
  });

  it('returns 404 for a missing module', async () => {
    await request(env.app).put('/api/modules/nope').set(...auth()).send(minimalModule('Nope')).expect(404);
  });
});

describe('PATCH /api/modules/:id/active', () => {
  it('publishes and unpublishes', async () => {
    const id = await create('Toggle', { active: false });
    await request(env.app).patch(`/api/modules/${id}/active`).set(...auth()).send({ active: true }).expect(200);
    await request(env.app).get(`/api/modules/${id}`).expect(200);
  });

  it('needs a boolean', async () => {
    const id = await create('Toggle');
    await request(env.app).patch(`/api/modules/${id}/active`).set(...auth()).send({ active: 'yes' }).expect(400);
  });
});

describe('cover upload and delete', () => {
  it('saves a PNG and a WebP thumbnail and serves them under /files', async () => {
    const id = await create('Covered');
    const res = await request(env.app)
      .post(`/api/modules/${id}/cover`)
      .set(...auth())
      .attach('cover', await makePng(), 'cover.png')
      .expect(200);
    expect(res.body).toMatchObject({
      cover_image: `images/${id}/${id}.png`,
      cover_image_thumb: `images/${id}/${id}_thumb.webp`,
    });
    const thumb = await request(env.app).get(`/files/${res.body.cover_image_thumb}`).expect(200);
    expect(thumb.headers['content-type']).toBe('image/webp');
    expect(thumb.headers['cache-control']).toContain('max-age=');
  });

  it('rejects a file that is not an image', async () => {
    const id = await create('Bad Cover');
    await request(env.app).post(`/api/modules/${id}/cover`).set(...auth()).attach('cover', Buffer.from('hello'), 'x.png').expect(400);
  });

  it('deletes the module and its images', async () => {
    const id = await create('Doomed');
    await request(env.app).post(`/api/modules/${id}/cover`).set(...auth()).attach('cover', await makePng(), 'c.png').expect(200);
    await request(env.app).delete(`/api/modules/${id}`).set(...auth()).expect(204);
    expect(existsSync(path.join(env.dataDir, 'images', id))).toBe(false);
    await request(env.app).get(`/api/modules/${id}`).set(...auth()).expect(404);
  });

  it('returns 404 for files that do not exist', async () => {
    await request(env.app).get('/files/images/nope/nope.png').expect(404);
  });
});

describe('unknown api routes', () => {
  it('answer 404 with JSON', async () => {
    const res = await request(env.app).get('/api/nothing').expect(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});

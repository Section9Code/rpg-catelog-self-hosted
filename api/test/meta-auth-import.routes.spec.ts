import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, makePng, minimalModule, readSeed, type TestEnv } from './helpers.js';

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

describe('POST /api/auth/login', () => {
  it('returns a token that opens admin routes', async () => {
    const res = await request(env.app).post('/api/auth/login').send({ password: 'test-password' }).expect(200);
    await request(env.app).post('/api/modules').set('Authorization', `Bearer ${res.body.token}`).send(minimalModule('X')).expect(201);
  });

  it('rejects a wrong or missing password', async () => {
    await request(env.app).post('/api/auth/login').send({ password: 'nope' }).expect(401);
    await request(env.app).post('/api/auth/login').send({}).expect(401);
  });
});

describe('filters and summary', () => {
  beforeEach(async () => {
    const add = (body: Record<string, unknown>): Promise<unknown> =>
      request(env.app).post('/api/modules').set(...auth()).send(body).expect(201);
    await add(minimalModule('One', { themes: ['undead', 'ooze'], hooks: [{ title: 'h', description: 'd' }] }));
    await add(minimalModule('Two', { system: 'Mothership', system_family: 'Sci-Fi', themes: ['space'], level: { min: 2, max: 4, display: '2-4' } }));
    await add(minimalModule('Draft', { active: false, themes: ['secret'], system: 'Hidden' }));
  });

  it('computes filter values from active modules only', async () => {
    const res = await request(env.app).get('/api/filters').expect(200);
    expect(res.body.system).toEqual({ OSR: ['Shadowdark RPG'], 'Sci-Fi': ['Mothership'] });
    expect(res.body.themes).toEqual(['ooze', 'space', 'undead']);
    expect(res.body.level_min).toEqual([1, 2]);
    expect(res.body.page_count).toEqual([12]);
  });

  it('totals the active modules', async () => {
    const res = await request(env.app).get('/api/summary').expect(200);
    expect(res.body).toEqual({ modules: 2, characters: 0, hooks: 1, rumours: 0 });
  });

  it('returns zeros for an empty catalog', async () => {
    await env.db.collection('modules').deleteMany({});
    expect((await request(env.app).get('/api/summary').expect(200)).body).toEqual({ modules: 0, characters: 0, hooks: 0, rumours: 0 });
  });
});

describe('POST /api/import', () => {
  it('imports CLI JSON with a cover as an inactive module', async () => {
    const seed = await readSeed('Lair of the Forgotten Queen');
    const res = await request(env.app)
      .post('/api/import')
      .set(...auth())
      .attach('module', Buffer.from(JSON.stringify({ ...seed, active: true })), 'lair.json')
      .attach('cover', await makePng(), 'lair.png')
      .expect(201);
    expect(res.body).toMatchObject({ id: 'lair_of_the_forgotten_queen', active: false });
    expect(res.body.cover_image_thumb).toBe('images/lair_of_the_forgotten_queen/lair_of_the_forgotten_queen_thumb.webp');
  });

  it('returns 409 when the module exists', async () => {
    const json = Buffer.from(JSON.stringify(minimalModule('Twice')));
    await request(env.app).post('/api/import').set(...auth()).attach('module', json, 'a.json').expect(201);
    await request(env.app).post('/api/import').set(...auth()).attach('module', json, 'a.json').expect(409);
  });

  it('rejects files that are not JSON or not modules', async () => {
    await request(env.app).post('/api/import').set(...auth()).attach('module', Buffer.from('nope'), 'a.json').expect(400);
    await request(env.app).post('/api/import').set(...auth()).attach('module', Buffer.from('[]'), 'a.json').expect(400);
    await request(env.app).post('/api/import').set(...auth()).expect(400);
  });

  it('needs an admin token', async () => {
    await request(env.app).post('/api/import').attach('module', Buffer.from('{}'), 'a.json').expect(401);
  });
});

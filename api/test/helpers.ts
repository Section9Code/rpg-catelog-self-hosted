import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient, type Db } from 'mongodb';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { ensureIndexes } from '../src/db.js';
import { createToken } from '../src/lib/auth.js';

/** Folder holding the example modules. */
export const SEED_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../seed');

/** A throwaway database, data folder and app for one test file. */
export interface TestEnv {
  client: MongoClient;
  db: Db;
  config: AppConfig;
  dataDir: string;
  app: ReturnType<typeof createApp>;
  adminToken: string;
  cleanup: () => Promise<void>;
}

/**
 * Creates a fresh database (with a unique name) and a temporary data folder, and builds the app over them.
 * Needs a MongoDB at MONGO_URL, default mongodb://localhost:27017.
 */
export async function createTestEnv(): Promise<TestEnv> {
  const mongoUrl = process.env['MONGO_URL'] ?? 'mongodb://localhost:27017';
  const dbName = `test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'rpg-catalog-test-'));
  const config = loadConfig({ ADMIN_PASSWORD: 'test-password', TOKEN_SECRET: 'test-secret', DATA_DIR: dataDir, MONGO_URL: mongoUrl, MONGO_DB: dbName });
  const client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const db = client.db(dbName);
  await ensureIndexes(db);
  return {
    client,
    db,
    config,
    dataDir,
    app: createApp({ db, config }),
    adminToken: createToken(config.tokenSecret, 1),
    cleanup: async () => {
      await db.dropDatabase();
      await client.close();
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}

/**
 * Reads one of the example modules from seed/ as a plain object.
 */
export async function readSeed(name = 'Trial of the Slime Lord'): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path.join(SEED_DIR, `${name}.json`), 'utf8')) as Record<string, unknown>;
}

/**
 * Returns a minimal valid module body with the given name.
 */
export function minimalModule(name: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    module_name: name,
    publisher: 'Test Press',
    author: 'A. Writer',
    system: 'Shadowdark RPG',
    system_family: 'OSR',
    level: { min: 1, max: 3, display: '1-3' },
    summary: 'A summary',
    gm_summary: 'A GM summary',
    adventure_type: 'dungeon_crawl',
    themes: ['undead'],
    estimated_sessions: '1',
    page_count: 12,
    active: true,
    ...extra,
  };
}

/**
 * Makes a small PNG image in memory, for cover upload tests.
 */
export function makePng(width = 800, height = 1000): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 30, b: 60 } } }).png().toBuffer();
}

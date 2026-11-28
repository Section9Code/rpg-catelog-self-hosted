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
import { FileStore } from '../src/lib/files.js';
import { LibraryRepository } from '../src/services/library-repository.js';
import { ModuleRepository } from '../src/services/module-repository.js';
import type { Pipeline } from '../src/pipeline/pipeline.js';

/** Folder holding the example modules. */
export const SEED_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../seed');

/** A throwaway database, data folder and app for one test file. */
export interface TestEnv {
  client: MongoClient;
  db: Db;
  config: AppConfig;
  dataDir: string;
  app: ReturnType<typeof createApp>;
  files: FileStore;
  modules: ModuleRepository;
  library: LibraryRepository;
  adminToken: string;
  cleanup: () => Promise<void>;
}

/** Optional parts for a test environment. */
export interface TestEnvOptions {
  /** Extra environment variables for loadConfig. */
  env?: Record<string, string>;
  /** Builds the import pipeline, for tests that pass fakes for the converter and model calls. */
  makePipeline?: (parts: { files: FileStore; modules: ModuleRepository; library: LibraryRepository; config: AppConfig }) => Pipeline;
}

/**
 * Creates a fresh database (with a unique name) and a temporary data folder, and builds the app over them.
 * Needs a MongoDB at MONGO_URL, default mongodb://localhost:27017.
 */
export async function createTestEnv(options: TestEnvOptions = {}): Promise<TestEnv> {
  const mongoUrl = process.env['MONGO_URL'] ?? 'mongodb://localhost:27017';
  const dbName = `test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'rpg-catalog-test-'));
  const config = loadConfig({
    ADMIN_PASSWORD: 'test-password',
    TOKEN_SECRET: 'test-secret',
    DATA_DIR: dataDir,
    MONGO_URL: mongoUrl,
    MONGO_DB: dbName,
    PIPELINE_ENABLED: 'false',
    ...options.env,
  });
  const client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const db = client.db(dbName);
  await ensureIndexes(db);
  const files = new FileStore(dataDir);
  const modules = new ModuleRepository(db);
  const library = new LibraryRepository(db);
  const pipeline = options.makePipeline?.({ files, modules, library, config });
  return {
    client,
    db,
    config,
    dataDir,
    app: createApp({ db, config, files, modules, library, ...(pipeline ? { pipeline } : {}) }),
    files,
    modules,
    library,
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

/**
 * Builds a small valid PDF with one page per entry in pages, and a metadata title.
 * Used to test conversion, covers and page counts without shipping a real book.
 */
export function makePdf(title: string, pages: string[]): Buffer {
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((text, i) => {
    const pageId = pageIds[i]!;
    const safe = text.replace(/[\\()]/g, (c) => `\\${c}`);
    const stream = `BT /F1 24 Tf 72 700 Td (${safe}) Tj ET`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  const infoId = objects.length;
  objects[infoId] = `<< /Title (${title}) >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(out);
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

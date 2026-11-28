import { MongoClient, type Db } from 'mongodb';
import type { StoredModuleDoc } from './services/module-repository.js';
import type { ImportJobDoc, LibraryItemDoc } from './models/library.model.js';

/** An open database connection plus the client that owns it. */
export interface Database {
  client: MongoClient;
  db: Db;
}

/**
 * Connects to MongoDB and returns the client and the named database.
 */
export async function connectDatabase(mongoUrl: string, dbName: string): Promise<Database> {
  const client = new MongoClient(mongoUrl);
  await client.connect();
  return { client, db: client.db(dbName) };
}

/**
 * Creates the indexes the catalog searches and the import pipeline rely on. Safe to call on every start up.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection<StoredModuleDoc>('modules').createIndexes([
    { key: { active: 1, created_at: -1 }, name: 'active_created' },
    { key: { system_family: 1, system: 1 }, name: 'system' },
    { key: { themes: 1 }, name: 'themes' },
    { key: { 'level.min': 1, 'level.max': 1 }, name: 'level' },
  ]);
  await db.collection<LibraryItemDoc>('library_items').createIndexes([
    { key: { sha256: 1 }, name: 'sha256', unique: true },
    { key: { kind: 1, created_at: -1 }, name: 'kind_created' },
    { key: { module_id: 1 }, name: 'module_id', sparse: true },
    { key: { md5: 1 }, name: 'md5', sparse: true },
    { key: { 'locations.source_id': 1, 'locations.key': 1 }, name: 'location' },
    { key: { title: 'text', source_markdown: 'text' }, name: 'text', weights: { title: 10, source_markdown: 1 }, default_language: 'english' },
  ]);
  await db.collection('sources').createIndexes([{ key: { created_at: 1 }, name: 'created' }]);
  await db.collection<ImportJobDoc>('import_jobs').createIndexes([
    { key: { status: 1, created_at: 1 }, name: 'status_created' },
    { key: { created_at: -1 }, name: 'created' },
    { key: { batch_id: 1 }, name: 'batch_id', sparse: true },
    { key: { module_id: 1 }, name: 'module_id', sparse: true },
  ]);
}

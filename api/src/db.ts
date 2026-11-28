import { MongoClient, type Db } from 'mongodb';
import type { StoredModuleDoc } from './services/module-repository.js';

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
 * Creates the indexes the catalog searches rely on. Safe to call on every start up.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection<StoredModuleDoc>('modules').createIndexes([
    { key: { active: 1, created_at: -1 }, name: 'active_created' },
    { key: { system_family: 1, system: 1 }, name: 'system' },
    { key: { themes: 1 }, name: 'themes' },
    { key: { 'level.min': 1, 'level.max': 1 }, name: 'level' },
  ]);
}

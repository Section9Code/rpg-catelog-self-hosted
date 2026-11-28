import { loadConfig } from '../config.js';
import { connectDatabase, ensureIndexes } from '../db.js';
import { FileStore } from '../lib/files.js';
import { ModuleRepository } from '../services/module-repository.js';
import type { ImportOutcome } from '../services/folder-import.js';

/** What a script gets to work with. */
export interface ScriptContext {
  repo: ModuleRepository;
  files: FileStore;
}

/**
 * Connects to the database, runs a script body, prints any error and closes the connection.
 * Scripts only need the database settings, so a missing ADMIN_PASSWORD is not an error here.
 */
export async function runScript(body: (ctx: ScriptContext) => Promise<void>): Promise<void> {
  const config = loadConfig({ ADMIN_PASSWORD: 'unused-by-scripts', ...process.env });
  const { client, db } = await connectDatabase(config.mongoUrl, config.dbName);
  try {
    await ensureIndexes(db);
    await body({ repo: new ModuleRepository(db), files: new FileStore(config.dataDir) });
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}

/**
 * Prints one line per imported file and a total. Sets a failing exit code when any file failed.
 */
export function reportOutcomes(outcomes: ImportOutcome[]): void {
  for (const o of outcomes) {
    console.log(`${o.status.padEnd(8)} ${o.file}${o.id ? ` -> ${o.id}` : ''}${o.message ? ` (${o.message})` : ''}`);
  }
  const count = (s: ImportOutcome['status']): number => outcomes.filter((o) => o.status === s).length;
  console.log(`${count('imported')} imported, ${count('skipped')} skipped, ${count('failed')} failed`);
  if (count('failed') > 0) process.exitCode = 1;
}

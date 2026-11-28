import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { FileStore } from '../lib/files.js';
import { HttpError } from '../lib/http-error.js';
import { importModule, parseJson } from './module-import.js';
import type { ModuleRepository } from './module-repository.js';

/** What happened to one file during a folder import. */
export interface ImportOutcome {
  file: string;
  status: 'imported' | 'skipped' | 'failed';
  id?: string;
  message?: string;
}

/** A module JSON file found on disk, with the cover image next to it if there is one. */
interface ModuleSource {
  jsonPath: string;
  coverPath?: string;
}

/**
 * Finds module JSON files in a folder. It reads both the CLI's layout
 * (one subfolder per module holding name.json and name.png) and plain .json files at the top level.
 */
export async function findModuleSources(folder: string): Promise<ModuleSource[]> {
  const sources: ModuleSource[] = [];
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(folder, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
      sources.push({ jsonPath: full, coverPath: await siblingPng(full) });
    } else if (entry.isDirectory()) {
      const inner = await readdir(full);
      for (const name of inner.filter((n) => n.toLowerCase().endsWith('.json')).sort()) {
        const jsonPath = path.join(full, name);
        sources.push({ jsonPath, coverPath: await siblingPng(jsonPath) });
      }
    }
  }
  return sources;
}

/**
 * Returns the path of a PNG with the same base name as the JSON file, when it exists.
 */
async function siblingPng(jsonPath: string): Promise<string | undefined> {
  const candidate = jsonPath.replace(/\.json$/i, '.png');
  try {
    return (await stat(candidate)).isFile() ? candidate : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Imports every module found in a folder. Modules that already exist are skipped, not overwritten.
 */
export async function importFolder(
  repo: ModuleRepository,
  files: FileStore,
  folder: string,
): Promise<ImportOutcome[]> {
  const outcomes: ImportOutcome[] = [];
  for (const source of await findModuleSources(folder)) {
    const file = path.relative(folder, source.jsonPath);
    try {
      const raw = parseJson(await readFile(source.jsonPath, 'utf8'));
      const cover = source.coverPath ? await readFile(source.coverPath) : undefined;
      const created = await importModule(repo, files, raw, cover);
      outcomes.push({ file, status: 'imported', id: created.id });
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        outcomes.push({ file, status: 'skipped', message: err.message });
      } else {
        outcomes.push({ file, status: 'failed', message: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  return outcomes;
}

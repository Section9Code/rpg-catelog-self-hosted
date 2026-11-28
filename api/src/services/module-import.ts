import type { FileStore } from '../lib/files.js';
import { HttpError } from '../lib/http-error.js';
import { normalizeModuleInput, pickModuleInput, validateModuleData } from '../lib/module-validator.js';
import type { ApiModule, ModuleRepository } from './module-repository.js';

/**
 * Imports one module produced by the PDF extraction CLI (or any GameModule shaped JSON).
 * The module is normalised, validated and saved as inactive, with its cover when one is given.
 * Throws an HttpError with status 400 for bad data and 409 when the module already exists.
 */
export async function importModule(
  repo: ModuleRepository,
  files: FileStore,
  raw: unknown,
  cover?: Buffer,
): Promise<ApiModule> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new HttpError(400, 'Module JSON must be an object');
  }
  const data = normalizeModuleInput(raw as Record<string, unknown>);
  data['active'] = false;
  const result = validateModuleData(data);
  if (!result.valid) throw new HttpError(400, result.error);
  const created = await repo.create(pickModuleInput(data));
  if (!cover) return created;
  try {
    const paths = await files.saveCover(created.id, cover);
    return (await repo.setCover(created.id, paths)) ?? created;
  } catch {
    // A broken cover image should not lose the module; it can be uploaded again in the editor.
    return created;
  }
}

/**
 * Parses JSON text, turning a syntax error into a 400 HttpError.
 */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'File is not valid JSON');
  }
}

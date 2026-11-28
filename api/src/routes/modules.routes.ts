import { Router, type Request } from 'express';
import { isReader, requireAdmin } from '../lib/auth.js';
import { HttpError } from '../lib/http-error.js';
import { isValidModuleId } from '../lib/module-id.js';
import { buildModuleFilter, parseModuleFilters, parseSearchOptions } from '../lib/module-query.js';
import { normalizeModuleInput, pickModuleInput, validateModuleData, type ModuleInput } from '../lib/module-validator.js';
import { EXTRACTED_FIELDS } from '../extract/prompt.js';
import type { RouteContext } from './context.js';
import { upload } from './upload.js';

/**
 * Validates a request body as editable module data and returns the clean input.
 * Throws a 400 HttpError naming the failing field.
 */
function readModuleBody(req: Request): ModuleInput {
  const body: unknown = req.body;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }
  const data = normalizeModuleInput(body as Record<string, unknown>);
  const result = validateModuleData(data);
  if (!result.valid) throw new HttpError(400, result.error);
  return pickModuleInput(data);
}

/**
 * Reads the :id route parameter. Ids are made only of lowercase letters, digits and underscores,
 * so anything else is a 404 and can never reach the file system as a path.
 */
function readId(req: Request): string {
  const id = req.params['id'];
  if (typeof id !== 'string' || !isValidModuleId(id)) throw new HttpError(404, 'Module not found');
  return id;
}

/**
 * Builds the module routes: public search and detail, plus admin create, edit, publish, delete and cover upload.
 */
export function modulesRouter({ config, files, modules, library, pipeline }: RouteContext): Router {
  const router = Router();
  const admin = requireAdmin(config.tokenSecret);

  router.get('/', async (req, res) => {
    const query = req.query as Record<string, unknown>;
    const filter = buildModuleFilter(parseModuleFilters(query, isReader(req, config.tokenSecret, config.mcpToken)));
    res.json(await modules.search(filter, parseSearchOptions(query)));
  });

  router.get('/recent', async (_req, res) => {
    res.json(await modules.recent());
  });

  router.get('/:id', async (req, res) => {
    const found = await modules.get(readId(req), isReader(req, config.tokenSecret, config.mcpToken));
    if (!found) throw new HttpError(404, 'Module not found');
    res.json(found);
  });

  router.post('/', admin, async (req, res) => {
    res.status(201).json(await modules.create(readModuleBody(req)));
  });

  router.put('/:id', admin, async (req, res) => {
    const updated = await modules.replace(readId(req), readModuleBody(req));
    if (!updated) throw new HttpError(404, 'Module not found');
    res.json(updated);
  });

  router.patch('/:id/active', admin, async (req, res) => {
    const active: unknown = req.body?.active;
    if (typeof active !== 'boolean') throw new HttpError(400, '"active" must be a boolean');
    const updated = await modules.setActive(readId(req), active);
    if (!updated) throw new HttpError(404, 'Module not found');
    res.json(updated);
  });

  router.delete('/:id', admin, async (req, res) => {
    const id = readId(req);
    if (!(await modules.remove(id))) throw new HttpError(404, 'Module not found');
    await files.deleteModuleFiles(id);
    // The book stays in the library; it just no longer has a module.
    await library.items.updateMany({ module_id: id }, { $unset: { module_id: '' } });
    await library.jobs.updateMany({ module_id: id }, { $unset: { module_id: '' } });
    res.status(204).end();
  });

  router.post('/:id/cover', admin, upload.single('cover'), async (req, res) => {
    const id = readId(req);
    if (!req.file) throw new HttpError(400, 'Attach the image as the "cover" field');
    if (!(await modules.get(id, true))) throw new HttpError(404, 'Module not found');
    let paths;
    try {
      paths = await files.saveCover(id, req.file.buffer);
    } catch {
      throw new HttpError(400, 'Cover must be a PNG, JPEG, WebP or GIF image');
    }
    res.json(await modules.setCover(id, paths));
  });

  router.post('/:id/re-extract', admin, async (req, res) => {
    const id = readId(req);
    if (!(await modules.get(id, true))) throw new HttpError(404, 'Module not found');
    res.status(202).json(await pipeline.reExtract(id));
  });

  router.post('/:id/unlock', admin, async (req, res) => {
    const field: unknown = req.body?.field;
    if (typeof field !== 'string' || !EXTRACTED_FIELDS.includes(field as (typeof EXTRACTED_FIELDS)[number])) {
      throw new HttpError(400, '"field" must name a field the extraction fills');
    }
    const updated = await modules.unlockField(readId(req), field);
    if (!updated) throw new HttpError(404, 'Module not found');
    res.json(updated);
  });

  return router;
}

import { Router, type Request } from 'express';
import { isAdmin, requireAdmin } from '../lib/auth.js';
import { HttpError } from '../lib/http-error.js';
import { LIBRARY_KINDS, type LibraryItemDoc, type LibraryKind } from '../models/library.model.js';
import { SYSTEM_FAMILIES } from '../extract/prompt.js';
import { toApiItem, type LibraryQuery } from '../services/library-repository.js';
import type { RouteContext } from './context.js';

/** Fields of an item the admin can edit on the library page. Each edit locks the field. */
const EDITABLE = ['title', 'kind', 'system_family', 'system', 'publisher', 'author'] as const;

/**
 * Reads the :id route parameter as an item id (24 hex characters). Anything else is a 404.
 */
function readItemId(req: Request, name = 'id'): string {
  const id = req.params[name];
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) throw new HttpError(404, 'Library item not found');
  return id;
}

/**
 * Reads one text query parameter, or undefined when it is absent or empty.
 */
function param(query: Record<string, unknown>, key: string): string | undefined {
  const value = query[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 200) : undefined;
}

/**
 * Turns the query string of GET /api/library into repository filters. Hidden items, duplicates
 * and full text search are for admins only.
 */
export function parseLibraryQuery(query: Record<string, unknown>, admin: boolean): LibraryQuery {
  const kind = param(query, 'kind');
  if (kind && !LIBRARY_KINDS.includes(kind as LibraryKind)) throw new HttpError(400, `kind must be one of ${LIBRARY_KINDS.join(', ')}`);
  const out: LibraryQuery = {
    limit: Number(param(query, 'limit') ?? 60) || 60,
    offset: Number(param(query, 'offset') ?? 0) || 0,
  };
  if (kind) out.kind = kind as LibraryKind;
  const system = param(query, 'system');
  if (system) out.system = system;
  const source = param(query, 'source');
  if (source) out.source_id = source;
  const folder = param(query, 'folder');
  if (folder) out.folder = folder;
  const search = param(query, 'search');
  if (search) out.search = search;
  if (admin) {
    if (query['text'] === 'true') out.withText = true;
    if (query['hidden'] === 'true') out.includeHidden = true;
    if (query['duplicates'] === 'true') out.duplicates = true;
  }
  return out;
}

/**
 * Shapes an item for a visitor who is not logged in: no stored path, hashes, first pass values,
 * or location keys (Drive ids and server paths), only each location's source, folder and name.
 */
export function toPublicItem(doc: LibraryItemDoc): Record<string, unknown> {
  const item = toApiItem(doc);
  return {
    id: item.id,
    title: item.title,
    kind: item.kind,
    system_family: item.system_family,
    system: item.system,
    publisher: item.publisher,
    author: item.author,
    page_count: item.page_count,
    file_name: item.file_name,
    mime_type: item.mime_type,
    size_bytes: item.size_bytes,
    cover_image: item.cover_image,
    cover_image_thumb: item.cover_image_thumb,
    module_id: item.module_id,
    locations: (item.locations ?? [])
      .filter((l) => !l.missing)
      .map((l) => ({ source_id: l.source_id, folder: l.folder, name: l.name })),
    created_at: item.created_at,
  };
}

/**
 * Builds the library routes: the public list and item page, plus the admin edit, Treat as module,
 * Merge and Keep both actions.
 */
export function libraryRouter({ config, library, pipeline }: RouteContext): Router {
  const router = Router();
  const admin = requireAdmin(config.tokenSecret);

  router.get('/', async (req, res) => {
    const isAdminUser = isAdmin(req, config.tokenSecret);
    const { items, total } = await library.listItems(parseLibraryQuery(req.query as Record<string, unknown>, isAdminUser));
    res.json({ items: items.map((i) => (isAdminUser ? toApiItem(i) : toPublicItem(i))), total });
  });

  router.get('/facets', async (_req, res) => {
    res.json(await library.facets());
  });

  router.get('/:id', async (req, res) => {
    const isAdminUser = isAdmin(req, config.tokenSecret);
    const item = await library.getItem(readItemId(req));
    if (!item || (!isAdminUser && (item.missing || item.merged_into))) throw new HttpError(404, 'Library item not found');
    if (!isAdminUser) {
      res.json(toPublicItem(item));
      return;
    }
    const duplicateOf = item.possible_duplicate_of ? await library.getItem(item.possible_duplicate_of) : null;
    res.json({
      ...toApiItem(item),
      has_text: Boolean(item.source_markdown),
      ...(duplicateOf ? { duplicate_of: toApiItem(duplicateOf) } : {}),
    });
  });

  router.put('/:id', admin, async (req, res) => {
    const id = readItemId(req);
    const item = await library.getItem(id);
    if (!item) throw new HttpError(404, 'Library item not found');
    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const update: Partial<LibraryItemDoc> = {};
    const edited = new Set(item.edited_fields ?? []);
    const sources = { ...(item.field_sources ?? {}) };
    for (const key of EDITABLE) {
      if (!(key in body)) continue;
      const raw = body[key];
      const value = typeof raw === 'string' ? raw.trim() : raw;
      if (key === 'title' && (typeof value !== 'string' || value === '')) throw new HttpError(400, 'Title is required');
      if (key === 'kind' && !LIBRARY_KINDS.includes(value as LibraryKind)) throw new HttpError(400, 'Unknown kind');
      if (key === 'system_family' && value !== '' && !SYSTEM_FAMILIES.includes(value as string)) {
        throw new HttpError(400, 'Unknown system family');
      }
      if (value !== undefined && value !== null && typeof value !== 'string') throw new HttpError(400, `${key} must be text`);
      if (value === (item[key] ?? '')) continue;
      (update as Record<string, unknown>)[key] = value ?? '';
      edited.add(key);
      sources[key] = 'manual';
    }
    if (update.kind === 'adventure_module') {
      throw new HttpError(400, 'Use Treat as module to make this item a module');
    }
    if (item.module_id && update.kind) throw new HttpError(409, 'This item is a module. Delete the module to change its kind');
    await library.updateItem(id, { ...update, edited_fields: [...edited].sort(), field_sources: sources });
    res.json(toApiItem((await library.getItem(id)) ?? item));
  });

  router.post('/:id/treat-as-module', admin, async (req, res) => {
    const moduleId = await pipeline.treatAsModule(readItemId(req));
    res.json({ module_id: moduleId });
  });

  router.post('/:id/keep-both', admin, async (req, res) => {
    res.json(toApiItem(await pipeline.keepBoth(readItemId(req))));
  });

  router.post('/:id/merge', admin, async (req, res) => {
    const into = (req.body as { into?: unknown } | undefined)?.into;
    if (typeof into !== 'string' || !/^[a-f0-9]{24}$/.test(into)) throw new HttpError(400, 'Send { "into": <item id> }');
    res.json(toApiItem(await pipeline.merge(readItemId(req), into)));
  });

  return router;
}

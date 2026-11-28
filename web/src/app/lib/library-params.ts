import { Params } from '@angular/router';
import { LIBRARY_KINDS, LibraryKind, LibraryQuery } from '../models/library.model';

/**
 * Reads library filters from URL query params, ignoring unknown kinds.
 */
export function libraryQueryFromParams(params: Params): LibraryQuery {
  const text = (key: string): string | undefined => {
    const value: unknown = params[key];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const query: LibraryQuery = {};
  const search = text('search');
  if (search) query.search = search;
  const kind = text('kind');
  if (kind && LIBRARY_KINDS.includes(kind as LibraryKind)) query.kind = kind as LibraryKind;
  const system = text('system');
  if (system) query.system = system;
  const source = text('source');
  const folder = text('folder');
  if (source && folder) {
    query.source = source;
    query.folder = folder;
  }
  if (params['text'] === 'true') query.text = true;
  if (params['duplicates'] === 'true') query.duplicates = true;
  return query;
}

/**
 * Writes library filters as URL query params, leaving out empty ones.
 */
export function libraryQueryToParams(query: LibraryQuery): Params {
  const params: Params = {};
  for (const key of ['search', 'kind', 'system', 'source', 'folder'] as const) {
    if (query[key]) params[key] = query[key];
  }
  if (query.text) params['text'] = 'true';
  if (query.duplicates) params['duplicates'] = 'true';
  return params;
}

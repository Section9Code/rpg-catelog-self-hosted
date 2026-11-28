import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ApiError, type CatalogApi } from './api-client.js';

/** Most results one search returns. */
export const MAX_RESULTS = 50;
/** Most characters of text one call returns, so a small local model is not flooded. */
export const MAX_CHARS = 20_000;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const KINDS = ['adventure_module', 'rulebook', 'supplement', 'setting', 'map', 'handout_or_sheet', 'other'] as const;

/** A module as the API returns it, with the fields the summaries use. */
interface ApiModule {
  id: string;
  module_name: string;
  system?: string;
  system_family?: string;
  level?: { display?: string };
  adventure_type?: string;
  themes?: string[];
  publisher?: string;
  author?: string;
  summary?: string;
  [key: string]: unknown;
}

/**
 * Turns a value into tool output: pretty JSON cut to MAX_CHARS, saying so when it was cut.
 */
export function jsonResult(value: unknown): CallToolResult {
  const text = JSON.stringify(value, null, 1);
  const cut = text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n... (cut at ${MAX_CHARS} characters; ask for fewer results)` : text;
  return { content: [{ type: 'text', text: cut }] };
}

/**
 * Turns an error into tool output the model can read, instead of failing the call.
 */
export function errorResult(err: unknown): CallToolResult {
  const message = err instanceof ApiError ? err.message : `The catalog could not be reached: ${(err as Error).message}`;
  return { content: [{ type: 'text', text: message }], isError: true };
}

/**
 * Runs a tool body and turns its answer, or its error, into tool output.
 */
async function run(body: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return jsonResult(await body());
  } catch (err) {
    return errorResult(err);
  }
}

/**
 * Shortens a module to the fields a search result needs.
 */
export function moduleSummary(m: ApiModule): Record<string, unknown> {
  return {
    id: m.id,
    module_name: m.module_name,
    system: m.system,
    level: m.level?.display,
    adventure_type: m.adventure_type,
    themes: m.themes,
    publisher: m.publisher,
    author: m.author,
    summary: m.summary && m.summary.length > 300 ? `${m.summary.slice(0, 300)}...` : m.summary,
  };
}

/**
 * Builds the MCP server over the catalog API. Every tool only reads.
 */
export function createCatalogServer(api: CatalogApi): McpServer {
  const server = new McpServer(
    { name: 'rpg-catalog', version: '0.1.0' },
    {
      instructions:
        'Read only access to an RPG library: adventure modules with full details, plus rulebooks, maps and other files and the text of every book. ' +
        'Use list_filters to learn exact system and theme names, search_modules or search_library to find things, search_text to find passages, and read_text to read a book in pieces.',
    },
  );

  server.registerTool(
    'search_modules',
    {
      title: 'Search adventure modules',
      description: 'Finds adventure modules by words and filters. Returns short summaries with ids for get_module.',
      inputSchema: {
        search: z.string().max(200).optional().describe('Words in the name, publisher, author, system or themes'),
        system: z.string().optional().describe('Exact system name, from list_filters'),
        system_family: z.string().optional().describe('D&D, OSR, Pathfinder, CoC, Sci-Fi, Universal or Other'),
        adventure_type: z.string().optional(),
        themes: z.array(z.string()).max(10).optional().describe('Every theme must match'),
        level_min: z.number().int().min(1).max(20).optional(),
        level_max: z.number().int().min(1).max(20).optional(),
        publisher: z.string().optional(),
        author: z.string().optional(),
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(MAX_RESULTS).optional().describe(`Results per page, at most ${MAX_RESULTS}`),
      },
      annotations: { title: 'Search adventure modules', ...READ_ONLY },
    },
    (args) =>
      run(async () => {
        const result = await api.get<{ items: ApiModule[]; total: number; page: number }>('/api/modules', {
          search: args.search,
          system: args.system,
          systemFamily: args.system_family,
          adventureType: args.adventure_type,
          themes: args.themes,
          levelMin: args.level_min,
          levelMax: args.level_max,
          publisher: args.publisher,
          author: args.author,
          page: args.page,
          pageSize: args.limit ?? 20,
          includeInactive: true,
        });
        return { total: result.total, page: result.page, modules: result.items.map(moduleSummary) };
      }),
  );

  server.registerTool(
    'get_module',
    {
      title: 'Get one module',
      description: 'One adventure module with every field: summary, GM summary, characters, locations, hooks, rumours and GM notes.',
      inputSchema: { id: z.string().regex(/^[a-z0-9_]+$/).describe('The module id from search_modules') },
      annotations: { title: 'Get one module', ...READ_ONLY },
    },
    ({ id }) => run(() => api.get(`/api/modules/${encodeURIComponent(id)}`)),
  );

  server.registerTool(
    'search_library',
    {
      title: 'Search the library',
      description: 'Finds any library item (modules, rulebooks, supplements, maps, other files) by title words, kind, system or source folder.',
      inputSchema: {
        search: z.string().max(200).optional().describe('Words in the title'),
        kind: z.enum(KINDS).optional(),
        system: z.string().optional(),
        source: z.string().optional().describe('Source id, with folder'),
        folder: z.string().optional().describe('Folder within the source; includes its subfolders'),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(MAX_RESULTS).optional(),
      },
      annotations: { title: 'Search the library', ...READ_ONLY },
    },
    (args) =>
      run(async () => {
        const result = await api.get<{ items: Record<string, unknown>[]; total: number }>('/api/library', {
          search: args.search,
          kind: args.kind,
          system: args.system,
          source: args.source,
          folder: args.folder,
          offset: args.offset,
          limit: args.limit ?? 20,
        });
        return {
          total: result.total,
          items: result.items.map((i) => ({
            id: i['id'],
            title: i['title'],
            kind: i['kind'],
            system: i['system'],
            page_count: i['page_count'],
            file_name: i['file_name'],
            module_id: i['module_id'],
            possible_duplicate_of: i['possible_duplicate_of'],
          })),
        };
      }),
  );

  server.registerTool(
    'get_library_item',
    {
      title: 'Get one library item',
      description: "One library item's fields, where its file is found, and any possible duplicate.",
      inputSchema: { id: z.string().regex(/^[a-f0-9]{24}$/).describe('The item id from search_library') },
      annotations: { title: 'Get one library item', ...READ_ONLY },
    },
    ({ id }) =>
      run(async () => {
        const item = await api.get<Record<string, unknown>>(`/api/library/${id}`);
        const { quick_fields: _quick, file_path: _path, ...rest } = item;
        return rest;
      }),
  );

  server.registerTool(
    'search_text',
    {
      title: "Search the books' text",
      description: 'Finds passages in the text of every book that match the words, best matches first. Each passage has the item id and its offset for read_text.',
      inputSchema: {
        query: z.string().min(1).max(200),
        limit: z.number().int().min(1).max(MAX_RESULTS).optional().describe('Books to return'),
      },
      annotations: { title: "Search the books' text", ...READ_ONLY },
    },
    ({ query, limit }) => run(() => api.get('/api/library/search-text', { q: query, limit: limit ?? 10 })),
  );

  server.registerTool(
    'read_text',
    {
      title: 'Read part of a book',
      description: `Reads a slice of one item's text (markdown) from an offset. Read long books in pieces of up to ${MAX_CHARS} characters; total says how long the book is.`,
      inputSchema: {
        id: z.string().regex(/^[a-f0-9]{24}$/),
        offset: z.number().int().min(0).optional(),
        length: z.number().int().min(1).max(MAX_CHARS).optional(),
      },
      annotations: { title: 'Read part of a book', ...READ_ONLY },
    },
    async ({ id, offset, length }) => {
      try {
        const slice = await api.get<{ title: string; offset: number; length: number; total: number; text: string }>(
          `/api/library/${id}/text`,
          { offset: offset ?? 0, length: length ?? MAX_CHARS },
        );
        const next = slice.offset + slice.length < slice.total ? `\n\n[next offset: ${slice.offset + slice.length}]` : '\n\n[end of text]';
        const header = `${slice.title}: characters ${slice.offset} to ${slice.offset + slice.length} of ${slice.total}\n\n`;
        return { content: [{ type: 'text', text: header + slice.text + next }] };
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    'list_filters',
    {
      title: 'List filter values',
      description: 'The systems, themes, adventure types, publishers, authors and library folders in use, so searches can use exact values.',
      inputSchema: {},
      annotations: { title: 'List filter values', ...READ_ONLY },
    },
    () =>
      run(async () => {
        const [modules, library] = await Promise.all([api.get('/api/filters'), api.get('/api/library/facets')]);
        return { modules, library };
      }),
  );

  server.registerTool(
    'get_summary',
    {
      title: 'Catalog totals',
      description: 'Totals of the catalog: modules, characters, hooks and rumours, and library items by kind and system.',
      inputSchema: {},
      annotations: { title: 'Catalog totals', ...READ_ONLY },
    },
    () =>
      run(async () => {
        const [modules, library] = await Promise.all([api.get('/api/summary'), api.get('/api/library/summary')]);
        return { modules, library };
      }),
  );

  server.registerResource(
    'module',
    new ResourceTemplate('catalog://modules/{id}', { list: undefined }),
    { title: 'Adventure module', description: 'One module with every field, as JSON', mimeType: 'application/json' },
    async (uri, { id }) => {
      const moduleId = String(Array.isArray(id) ? id[0] : id);
      if (!/^[a-z0-9_]+$/.test(moduleId)) throw new Error('Not a module id');
      const mod = await api.get(`/api/modules/${encodeURIComponent(moduleId)}`);
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(mod, null, 1) }] };
    },
  );

  return server;
}

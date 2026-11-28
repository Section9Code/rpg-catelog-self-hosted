import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { CatalogApi, type FetchLike } from '../src/api-client.js';
import { loadMcpConfig } from '../src/config.js';
import { createHttpApp } from '../src/http-app.js';
import { MAX_CHARS, createCatalogServer, jsonResult } from '../src/server.js';

const TOKEN = 'a-test-token-that-is-long-enough';
const ITEM = 'abcdefabcdefabcdefabcdef';

/** A fake catalog API that records every call and answers from a table. */
function fakeApi() {
  const calls: { method: string; url: URL; auth: string }[] = [];
  const answers: Record<string, unknown> = {
    '/api/modules': { items: [{ id: 'tomb', module_name: 'Tomb', summary: 'x'.repeat(400), level: { display: '1-3' }, characters: [] }], total: 1, page: 1 },
    '/api/modules/tomb': { id: 'tomb', module_name: 'Tomb', characters: [{ name: 'Lich' }] },
    '/api/library': { items: [{ id: ITEM, title: 'Core', kind: 'rulebook', file_path: 'secret' }], total: 1 },
    [`/api/library/${ITEM}`]: { id: ITEM, title: 'Core', quick_fields: {}, file_path: 'x.pdf', locations: [] },
    [`/api/library/${ITEM}/text`]: { title: 'Core', offset: 10, length: 5, total: 100, text: 'hello' },
    '/api/library/search-text': { items: [{ id: ITEM, passages: [{ offset: 3, text: 'lich' }] }] },
    '/api/filters': { themes: ['undead'] },
    '/api/library/facets': { systems: ['OSE'], folders: [] },
    '/api/summary': { modules: 1 },
    '/api/library/summary': { total: 2 },
  };
  const fetchFn: FetchLike = async (url, init) => {
    const parsed = new URL(url);
    calls.push({ method: init?.method ?? 'GET', url: parsed, auth: (init?.headers as Record<string, string>)['Authorization'] ?? '' });
    if (parsed.pathname in answers) return Response.json(answers[parsed.pathname]);
    return Response.json({ error: 'Module not found' }, { status: 404 });
  };
  return { api: new CatalogApi('http://api:3000', TOKEN, fetchFn), calls };
}

/** Connects an MCP client to the server over an in-memory pair. */
async function connect(api: CatalogApi): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createCatalogServer(api).connect(serverSide);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(clientSide);
  return client;
}

/** Reads the text of a tool result. */
function textOf(result: unknown): string {
  return ((result as { content: { text: string }[] }).content[0]!).text;
}

describe('catalog MCP server', () => {
  it('offers only read only tools and the module resource', async () => {
    const client = await connect(fakeApi().api);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_library_item', 'get_module', 'get_summary', 'list_filters', 'read_text', 'search_library', 'search_modules', 'search_text',
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false)).toBe(true);
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates[0]!.uriTemplate).toBe('catalog://modules/{id}');
  });

  it('maps searches to the API with the reader token, only with GET', async () => {
    const { api, calls } = fakeApi();
    const client = await connect(api);
    const found = JSON.parse(textOf(await client.callTool({ name: 'search_modules', arguments: { search: 'tomb', themes: ['undead', 'lich'], level_min: 2 } })));
    expect(found.modules[0]).toMatchObject({ id: 'tomb', level: '1-3' });
    expect(found.modules[0].summary).toHaveLength(303);
    expect(found.modules[0].characters).toBeUndefined();
    const q = calls[0]!.url.searchParams;
    expect([q.get('search'), q.get('themes'), q.get('levelMin'), q.get('pageSize'), q.get('includeInactive')]).toEqual(['tomb', 'undead,lich', '2', '20', 'true']);
    expect(q.has('system')).toBe(false);

    const item = JSON.parse(textOf(await client.callTool({ name: 'get_library_item', arguments: { id: ITEM } })));
    expect(item.file_path).toBeUndefined();
    const read = textOf(await client.callTool({ name: 'read_text', arguments: { id: ITEM, offset: 10, length: 5 } }));
    expect(read).toContain('characters 10 to 15 of 100');
    expect(read).toContain('[next offset: 15]');
    await client.callTool({ name: 'search_text', arguments: { query: 'lich' } });
    await client.callTool({ name: 'list_filters', arguments: {} });
    const summary = JSON.parse(textOf(await client.callTool({ name: 'get_summary', arguments: {} })));
    expect(summary).toEqual({ modules: { modules: 1 }, library: { total: 2 } });
    const resource = await client.readResource({ uri: 'catalog://modules/tomb' });
    expect((resource.contents[0] as { text: string }).text).toContain('Lich');
    expect(calls.every((c) => c.method === 'GET' && c.auth === `Bearer ${TOKEN}`)).toBe(true);
  });

  it('turns API errors and bad ids into readable tool errors', async () => {
    const client = await connect(fakeApi().api);
    const missing = await client.callTool({ name: 'get_module', arguments: { id: 'nope' } });
    expect(missing.isError).toBe(true);
    expect(textOf(missing)).toBe('Module not found');
    const bad = await client.callTool({ name: 'read_text', arguments: { id: '../../admin' } });
    expect(bad.isError).toBe(true);
  });

  it('caps long output', () => {
    const text = textOf(jsonResult({ big: 'x'.repeat(MAX_CHARS * 2) }));
    expect(text.length).toBeLessThan(MAX_CHARS + 100);
    expect(text).toContain('cut at');
  });
});

describe('HTTP app', () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  /** Starts the app on a free port and returns its base URL. */
  async function start(allowedHosts: string[] = []): Promise<string> {
    const server = createHttpApp(fakeApi().api, TOKEN, allowedHosts).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    close = () => server.close();
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } };
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

  it('needs the token, then answers initialize', async () => {
    const base = await start();
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect((await fetch(`${base}/mcp`, { method: 'POST', headers, body: JSON.stringify(init) })).status).toBe(401);
    const wrong = await fetch(`${base}/mcp`, { method: 'POST', headers: { ...headers, Authorization: 'Bearer wrong' }, body: JSON.stringify(init) });
    expect(wrong.status).toBe(401);
    const ok = await fetch(`${base}/mcp`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(init) });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { result: { serverInfo: { name: string } } }).result.serverInfo.name).toBe('rpg-catalog');
    expect((await fetch(`${base}/mcp`, { headers: { Authorization: `Bearer ${TOKEN}` } })).status).toBe(405);
  });

  it('refuses hosts outside the allowed list', async () => {
    const base = await start(['catalog.lan']);
    const res = await fetch(`${base}/mcp`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(init) });
    expect(res.status).toBe(403);
  });
});

describe('loadMcpConfig', () => {
  it('needs a long token and reads the rest with defaults', () => {
    expect(() => loadMcpConfig({ MCP_TOKEN: 'short' })).toThrow(/at least 24/);
    expect(loadMcpConfig({ MCP_TOKEN: TOKEN, MCP_ALLOWED_HOSTS: 'A.lan, b.lan' })).toEqual({
      apiUrl: 'http://api:3000',
      token: TOKEN,
      port: 8090,
      allowedHosts: ['a.lan', 'b.lan'],
    });
  });
});

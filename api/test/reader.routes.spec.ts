import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFileToken } from '../src/lib/auth.js';
import { contentDisposition } from '../src/routes/library.routes.js';
import { createTestEnv, makePdf, minimalModule, type TestEnv } from './helpers.js';

const MCP_TOKEN = 'mcp-token-that-is-long-enough-123';

describe('reader routes', () => {
  let env: TestEnv | undefined;
  let itemId: string;
  const pdf = makePdf('Lich Tomb', ['The Lich King waits', 'page two']);
  const markdown = `# The Lich Tomb\\n\\n${'Filler text. '.repeat(200)}The Lich King waits in the crypt.\\n`;

  /** Builds the test app with extra settings and one stored PDF item. */
  async function setup(extra: Record<string, string> = {}) {
    env = await createTestEnv({ env: { MCP_TOKEN, ...extra } });
    const sha = 'b'.repeat(64);
    await mkdir(env!.files.libraryDir, { recursive: true });
    await writeFile(path.join(env!.files.libraryDir, `${sha}.pdf`), pdf);
    const item = await env!.library.createItem({
      title: 'The Lich Tomb',
      kind: 'adventure_module',
      system: 'OSE',
      file_name: 'Lich Tomb é.pdf',
      mime_type: 'application/pdf',
      size_bytes: pdf.length,
      sha256: sha,
      file_path: `${sha}.pdf`,
      source_markdown: markdown,
      locations: [],
    });
    itemId = item._id;
  }

  afterEach(async () => {
    await env?.cleanup();
    env = undefined;
  });

  describe('with files private (the default)', () => {
    beforeEach(() => setup());

    it('keeps files and text from visitors and the MCP reader gets only text', async () => {
      await request(env!.app).get(`/api/library/${itemId}/file`).expect(401);
      await request(env!.app).get(`/api/library/${itemId}/text`).expect(401);
      await request(env!.app).get(`/api/library/${itemId}/link`).expect(401);
      await request(env!.app).get('/api/library/search-text?q=lich').expect(401);
      const mcp = { Authorization: `Bearer ${MCP_TOKEN}` };
      await request(env!.app).get(`/api/library/${itemId}/file`).set(mcp).expect(401);
      const text = await request(env!.app).get(`/api/library/${itemId}/text?offset=2&length=10`).set(mcp).expect(200);
      expect(text.body).toMatchObject({ offset: 2, length: 10, total: markdown.length, text: markdown.slice(2, 12) });
      // The reader can never write.
      await request(env!.app).put(`/api/library/${itemId}`).set(mcp).send({ title: 'x' }).expect(401);
      await request(env!.app).post('/api/modules').set(mcp).send(minimalModule('Nope')).expect(401);
      await request(env!.app).post(`/api/sources`).set(mcp).send({}).expect(401);
    });

    it('gives the admin a short lived link that opens the file with ranges', async () => {
      const auth = { Authorization: `Bearer ${env!.adminToken}` };
      const link = await request(env!.app).get(`/api/library/${itemId}/link`).set(auth).expect(200);
      expect(link.body).toMatchObject({ mime_type: 'application/pdf', has_text: true, text_length: markdown.length });
      const file = await request(env!.app).get(link.body.file_url).buffer(true).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
      expect(file.headers['content-disposition']).toContain('inline');
      expect(file.headers['content-security-policy']).toContain('sandbox');
      expect(file.headers['accept-ranges']).toBe('bytes');
      const range = await request(env!.app).get(link.body.file_url).set('Range', 'bytes=0-7').buffer(true).expect(206);
      expect(range.headers['content-range']).toBe(`bytes 0-7/${pdf.length}`);
      const dl = await request(env!.app).get(link.body.download_url).expect(200);
      expect(dl.headers['content-disposition']).toContain('attachment');
      const md = await request(env!.app).get(link.body.text_download_url).expect(200);
      expect(md.headers['content-type']).toContain('text/markdown');
      expect(md.text).toBe(markdown);

      // A link for one item does not open another, and expired links fail.
      const other = createFileToken(env!.config.tokenSecret, 'c'.repeat(24));
      await request(env!.app).get(`/api/library/${itemId}/file?t=${other}`).expect(401);
      const old = createFileToken(env!.config.tokenSecret, itemId, 1, Date.now() - 120_000);
      await request(env!.app).get(`/api/library/${itemId}/file?t=${old}`).expect(401);
      // A file link is never an admin token.
      const fileToken = createFileToken(env!.config.tokenSecret, itemId);
      await request(env!.app).get('/api/sources').set('Authorization', `Bearer ${fileToken}`).expect(401);
    });

    it('finds passages in the books and counts the catalog', async () => {
      const found = await request(env!.app).get('/api/library/search-text?q=lich king').set('Authorization', `Bearer ${MCP_TOKEN}`).expect(200);
      expect(found.body.items[0]).toMatchObject({ id: itemId, title: 'The Lich Tomb' });
      expect(found.body.items[0].passages.map((p: { text: string }) => p.text).join(' ')).toContain('The Lich King waits');
      const summary = await request(env!.app).get('/api/library/summary').expect(200);
      expect(summary.body).toEqual({ total: 1, by_kind: { adventure_module: 1 }, by_system: { OSE: 1 } });
    });
  });

  it('lets anyone read files when READ_FILES_PUBLIC is true', async () => {
    await setup({ READ_FILES_PUBLIC: 'true' });
    await request(env!.app).get(`/api/library/${itemId}/file`).expect(200);
    await request(env!.app).get(`/api/library/${itemId}/text`).expect(200);
    await request(env!.app).get('/api/library/search-text?q=lich').expect(200);
  });

  it('builds a safe Content-Disposition', () => {
    expect(contentDisposition('inline', 'Tomb "é".pdf')).toBe(`inline; filename="Tomb ___.pdf"; filename*=UTF-8''Tomb%20%22%C3%A9%22.pdf`);
  });
});

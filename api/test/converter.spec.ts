import { describe, expect, it } from 'vitest';
import { DoclingConverter, MupdfConverter, type FetchLike } from '../src/pipeline/converter.js';
import { makePdf } from './helpers.js';

/**
 * Builds a fake Docling Serve that answers the async endpoints from a list of poll statuses.
 */
function fakeDocling(statuses: string[], result: unknown): { fetch: FetchLike; urls: string[]; forms: FormData[] } {
  const urls: string[] = [];
  const forms: FormData[] = [];
  let poll = 0;
  const fetch: FetchLike = async (url, init) => {
    urls.push(url);
    if (url.endsWith('/v1/convert/file/async')) {
      forms.push(init?.body as FormData);
      return Response.json({ task_id: 'task-1', task_status: 'pending' });
    }
    if (url.includes('/v1/status/poll/task-1')) {
      return Response.json({ task_id: 'task-1', task_status: statuses[poll++] ?? 'success' });
    }
    if (url.endsWith('/v1/result/task-1')) return Response.json(result);
    return new Response('not found', { status: 404 });
  };
  return { fetch, urls, forms };
}

describe('DoclingConverter', () => {
  it('uploads the file, polls until done and returns the markdown', async () => {
    const fake = fakeDocling(['started', 'success'], { status: 'success', document: { md_content: '# Book' } });
    const converter = new DoclingConverter({ baseUrl: 'http://docling:5001', timeoutMs: 60_000, fetch: fake.fetch, sleep: async () => {} });
    await expect(converter.convert(Buffer.from('pdf'), 'book.pdf', 'application/pdf')).resolves.toBe('# Book');
    expect(fake.urls[0]).toBe('http://docling:5001/v1/convert/file/async');
    expect(fake.urls.filter((u) => u.includes('/status/poll/'))).toHaveLength(2);
    const form = fake.forms[0]!;
    expect(form.get('to_formats')).toBe('md');
    expect(form.get('image_export_mode')).toBe('placeholder');
    expect(form.get('do_ocr')).toBe('true');
    expect((form.get('files') as File).name).toBe('book.pdf');
  });

  it('fails with the task status or the reported errors', async () => {
    const failed = fakeDocling(['failure'], {});
    const a = new DoclingConverter({ baseUrl: 'http://d', timeoutMs: 60_000, fetch: failed.fetch, sleep: async () => {} });
    await expect(a.convert(Buffer.from('x'), 'a.pdf', 'application/pdf')).rejects.toThrow('Docling conversion failure');

    const empty = fakeDocling([], { status: 'failure', errors: [{ error_message: 'bad pdf' }], document: { md_content: '' } });
    const b = new DoclingConverter({ baseUrl: 'http://d', timeoutMs: 60_000, fetch: empty.fetch, sleep: async () => {} });
    await expect(b.convert(Buffer.from('x'), 'a.pdf', 'application/pdf')).rejects.toThrow('Docling returned no text: bad pdf');
  });

  it('explains when Docling cannot be reached or answers with an error', async () => {
    const down = new DoclingConverter({
      baseUrl: 'http://docling:5001',
      timeoutMs: 1000,
      fetch: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    await expect(down.convert(Buffer.from('x'), 'a.pdf', 'application/pdf')).rejects.toThrow(/Cannot reach Docling at http:\/\/docling:5001/);
    const bad = new DoclingConverter({ baseUrl: 'http://d', timeoutMs: 1000, fetch: async () => new Response('nope', { status: 500 }) });
    await expect(bad.convert(Buffer.from('x'), 'a.pdf', 'application/pdf')).rejects.toThrow('Docling answered 500: nope');
  });

  it('gives up after the timeout', async () => {
    const slow = fakeDocling(Array(100).fill('started'), {});
    const converter = new DoclingConverter({ baseUrl: 'http://d', timeoutMs: -1, fetch: slow.fetch, sleep: async () => {} });
    await expect(converter.convert(Buffer.from('x'), 'a.pdf', 'application/pdf')).rejects.toThrow('in time');
  });
});

describe('MupdfConverter', () => {
  it('extracts the text of each page', async () => {
    const text = await new MupdfConverter().convert(makePdf('T', ['First page', 'Second page']), 'a.pdf', 'application/pdf');
    expect(text).toContain('First page');
    expect(text).toContain('--- PAGE BREAK ---');
    expect(text).toContain('Second page');
  });

  it('refuses files that are not PDFs and PDFs without text', async () => {
    const converter = new MupdfConverter();
    await expect(converter.convert(Buffer.from('x'), 'a.docx', 'application/msword')).rejects.toThrow('only reads PDFs');
    await expect(converter.convert(makePdf('T', ['']), 'a.pdf', 'application/pdf')).rejects.toThrow('no text layer');
  });
});

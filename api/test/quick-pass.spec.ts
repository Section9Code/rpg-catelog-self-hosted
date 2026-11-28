import { describe, expect, it } from 'vitest';
import {
  QUICK_HEAD_BYTES,
  QuickPassClient,
  buildDecisionQuestions,
  buildQuickRecord,
  firstHeading,
  markdownHead,
  titleFromFileName,
  type QuickAnswers,
} from '../src/pipeline/quick-pass.js';
import { DECISIONS, EXTRACTIONS } from './fixtures/recorded.js';

const vocab = { systems: ['D&D 5e', 'OSE'], themes: ['undead', 'dragon', 'haunted'] };
const thresholds = { minConfidence: 0.6, moduleMinProbability: 0.7 };
const fallbacks = { pdfTitle: '', markdown: '# Heading Title\n\ntext', fileName: 'tomb_of-the-king.pdf', pageCount: 32 };
const none: QuickAnswers = { decisions: null, extractions: null, errors: [] };

describe('markdown helpers', () => {
  it('keeps short markdown whole and cuts long markdown on a character boundary', () => {
    expect(markdownHead('short')).toBe('short');
    const long = 'é'.repeat(QUICK_HEAD_BYTES); // 2 bytes each
    const head = markdownHead(long);
    expect(Buffer.byteLength(head)).toBeLessThanOrEqual(QUICK_HEAD_BYTES);
    expect(head).not.toContain('�');
    expect(markdownHead('aé', 2)).toBe('a');
  });

  it('finds the first heading and turns file names into titles', () => {
    expect(firstHeading('intro\n## The Title ##\n# Later')).toBe('The Title');
    expect(firstHeading('no headings')).toBe('');
    expect(titleFromFileName('the_lost-mine.v2.pdf')).toBe('the lost mine.v2');
  });
});

describe('buildDecisionQuestions', () => {
  it('asks kind and the headline fields, plus a system choice and one question per theme', () => {
    const questions = buildDecisionQuestions(vocab);
    expect(Object.keys(questions)).toEqual(
      expect.arrayContaining(['kind', 'system_family', 'adventure_type', 'estimated_sessions', 'level_min', 'level_max', 'system', 'theme_0', 'theme_2']),
    );
    expect(questions['system']).toMatchObject({ type: 'choice', criteria: { 'D&D 5e': expect.any(String), other: expect.any(String) } });
    expect((questions['level_min'] as { criteria: string[] }).criteria).toHaveLength(20);
    expect(questions['theme_0']).toMatchObject({ type: 'noul' });
  });

  it('leaves out the system question for an empty catalog', () => {
    expect(buildDecisionQuestions({ systems: [], themes: [] })['system']).toBeUndefined();
  });
});

describe('buildQuickRecord', () => {
  it('uses confident answers and marks where each came from', () => {
    const record = buildQuickRecord({ decisions: DECISIONS, extractions: EXTRACTIONS, errors: [] }, fallbacks, vocab, thresholds);
    expect(record.fields).toMatchObject({
      module_name: 'Tomb of the Test King',
      author: 'A. Writer',
      publisher: 'Unknown',
      system_family: 'D&D',
      system: 'D&D 5e',
      adventure_type: 'dungeon_crawl',
      level: { min: 1, max: 3, display: '1-3' },
      themes: ['undead'],
      page_count: 32,
    });
    expect(record.fields['estimated_sessions']).toBeUndefined(); // confidence 0.4 is too low
    expect(record.sources).toMatchObject({ module_name: 'extract', author: 'extract', system: 'jev', page_count: 'pdf' });
    expect(record.sources['publisher']).toBeUndefined();
    expect(record).toMatchObject({ kind: 'adventure_module', kindProbability: 0.92, kindUncertain: false });
    expect(record.usage).toMatchObject({ input_tokens: 18000, output_tokens: 120 });
    expect(record.usage.cost).toBeCloseTo(0.0013);
  });

  it('falls back to the PDF title, then the first heading, then the file name', () => {
    expect(buildQuickRecord(none, { ...fallbacks, pdfTitle: 'PDF Title' }, vocab, thresholds).fields['module_name']).toBe('PDF Title');
    expect(buildQuickRecord(none, fallbacks, vocab, thresholds).fields['module_name']).toBe('Heading Title');
    const fromFile = buildQuickRecord(none, { ...fallbacks, markdown: 'plain' }, vocab, thresholds);
    expect(fromFile.fields['module_name']).toBe('tomb of the king');
    expect(fromFile.sources['module_name']).toBe('pdf');
    expect(fromFile.kind).toBe('adventure_module');
    expect(fromFile.usage.cost).toBeUndefined();
  });

  it('follows the kind rule: uncertain between 0.4 and the threshold, else the best other kind', () => {
    const withKind = (p: Record<string, number>): QuickAnswers => ({
      decisions: { answers: { kind: { type: 'choice', choice: 'x', confidence: 0.5, probabilities: p } } },
      extractions: null,
      errors: [],
    });
    expect(buildQuickRecord(withKind({ adventure_module: 0.5, rulebook: 0.45 }), fallbacks, vocab, thresholds)).toMatchObject({
      kind: 'rulebook',
      kindUncertain: true,
    });
    expect(buildQuickRecord(withKind({ adventure_module: 0.1, map: 0.8 }), fallbacks, vocab, thresholds)).toMatchObject({
      kind: 'map',
      kindUncertain: false,
    });
  });

  it('ignores a system answer of other and choices outside the allowed options', () => {
    const answers: QuickAnswers = {
      decisions: {
        answers: {
          system: { type: 'choice', choice: 'other', confidence: 0.9 },
          system_family: { type: 'choice', choice: 'Made Up', confidence: 0.9 },
        },
      },
      extractions: null,
      errors: [],
    };
    const record = buildQuickRecord(answers, fallbacks, vocab, thresholds);
    expect(record.fields['system']).toBeUndefined();
    expect(record.fields['system_family']).toBeUndefined();
  });
});

describe('QuickPassClient', () => {
  it('posts both calls to the OpenRouter alpha routes and records a failed one', async () => {
    const calls: { url: string; body: Record<string, unknown>; auth: string }[] = [];
    const client = new QuickPassClient({
      apiKey: 'key-123',
      decisionModel: 'typesafe/jev-1.14',
      extractModel: 'x/extract',
      fetch: async (url, init) => {
        const headers = init?.headers as Record<string, string>;
        calls.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown>, auth: headers['Authorization'] ?? '' });
        if (url.endsWith('/extractions')) return new Response('overloaded', { status: 529 });
        return Response.json(DECISIONS);
      },
    });
    const answers = await client.run('# head', vocab);
    expect(calls.map((c) => c.url).sort()).toEqual([
      'https://openrouter.ai/api/alpha/decisions',
      'https://openrouter.ai/api/alpha/extractions',
    ]);
    expect(calls.every((c) => c.auth === 'Bearer key-123')).toBe(true);
    const decisionCall = calls.find((c) => c.url.endsWith('/decisions'))!;
    expect(decisionCall.body).toMatchObject({ model: 'typesafe/jev-1.14', state: '# head' });
    expect(answers.decisions).toEqual(DECISIONS);
    expect(answers.extractions).toBeNull();
    expect(answers.errors[0]).toMatch(/Extractions: OpenRouter answered 529/);
  });
});

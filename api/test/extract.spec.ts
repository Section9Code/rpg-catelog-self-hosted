import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { AnthropicExtractor, MAX_OUTPUT_TOKENS, readClaudeMessage, type ClaudeClient } from '../src/extract/anthropic.js';
import { createExtractor } from '../src/extract/index.js';
import { OpenRouterExtractor, readCompletion } from '../src/extract/openrouter.js';
import { estimateCost } from '../src/extract/pricing.js';
import { MAX_MARKDOWN_CHARS, MODULE_SCHEMA, buildUserPrompt, parseModuleJson } from '../src/extract/prompt.js';
import { loadPipelineConfig } from '../src/config.js';
import type { FetchLike } from '../src/pipeline/converter.js';
import { EXTRACTED_MODULE, claudeMessage } from './fixtures/recorded.js';

const json = JSON.stringify(EXTRACTED_MODULE);

/**
 * Builds a fake Claude client that records the batch it was given and replays recorded results.
 */
function fakeClaude(results: Anthropic.Messages.MessageBatchIndividualResponse[]): ClaudeClient & { created: Anthropic.Messages.BatchCreateParams[] } {
  const created: Anthropic.Messages.BatchCreateParams[] = [];
  return {
    created,
    createBatch: async (params) => {
      created.push(params);
      return { id: 'msgbatch_1' };
    },
    retrieveBatch: async () => ({ processing_status: 'ended' }),
    batchResults: async () =>
      (async function* () {
        yield* results;
      })(),
    streamMessage: async () => claudeMessage(json),
  };
}

describe('prompt', () => {
  it('requires every property and forbids extra ones at every level of the schema', () => {
    const check = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return;
      const obj = node as Record<string, unknown>;
      if (obj['type'] === 'object') {
        expect(obj['additionalProperties']).toBe(false);
        expect(obj['required']).toEqual(Object.keys(obj['properties'] as object));
      }
      Object.values(obj).forEach(check);
    };
    check(MODULE_SCHEMA);
    expect(Object.keys((MODULE_SCHEMA as { properties: object }).properties)).not.toContain('page_count');
  });

  it('cuts very long markdown and adds the schema in words when asked', () => {
    const prompt = buildUserPrompt('x'.repeat(MAX_MARKDOWN_CHARS + 10));
    expect(prompt.length).toBeLessThan(MAX_MARKDOWN_CHARS + 500);
    expect(buildUserPrompt('text', true)).toContain('"additionalProperties":false');
  });

  it('parses JSON, with or without a code fence', () => {
    expect(parseModuleJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => parseModuleJson('[1]')).toThrow('not a JSON object');
    expect(() => parseModuleJson('nope')).toThrow();
  });
});

describe('AnthropicExtractor', () => {
  it('builds a request with effort, structured output and a cached system prompt', () => {
    const extractor = new AnthropicExtractor(fakeClaude([]), 'claude-opus-5-5', 'high');
    const params = extractor.buildParams({ id: 'job1', markdown: '# Book' });
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: 'high', format: { type: 'json_schema', schema: MODULE_SCHEMA } },
    });
    expect(params.system).toEqual([expect.objectContaining({ type: 'text', cache_control: { type: 'ephemeral' } })]);
    expect(JSON.stringify(params.messages)).toContain('# Book');
    expect(params).not.toHaveProperty('thinking');
  });

  it('submits one batch with custom_id set to each job id', async () => {
    const client = fakeClaude([]);
    const extractor = new AnthropicExtractor(client, 'claude-opus-5-5', 'high');
    await expect(extractor.submitBatch([{ id: 'a', markdown: '1' }, { id: 'b', markdown: '2' }])).resolves.toBe('msgbatch_1');
    expect(client.created[0]!.requests.map((r) => r.custom_id)).toEqual(['a', 'b']);
    await expect(extractor.getBatch('msgbatch_1')).resolves.toEqual({ ended: true, status: 'ended' });
  });

  it('reads succeeded, errored and expired results', async () => {
    const extractor = new AnthropicExtractor(
      fakeClaude([
        { custom_id: 'ok', result: { type: 'succeeded', message: claudeMessage(json) } },
        {
          custom_id: 'bad',
          result: { type: 'errored', error: { type: 'error', error: { type: 'invalid_request_error', message: 'too long' } } },
        } as unknown as Anthropic.Messages.MessageBatchIndividualResponse,
        { custom_id: 'late', result: { type: 'expired' } },
      ]),
      'claude-opus-5-5',
      'high',
    );
    const results = await extractor.getResults('msgbatch_1');
    expect(results[0]).toMatchObject({ id: 'ok', ok: true, data: { module_name: 'Tomb of the Test King' } });
    expect(results[0]!.usage).toMatchObject({ input_tokens: 50_000, cache_read_input_tokens: 900 });
    expect(results[1]).toMatchObject({ id: 'bad', ok: false, retryable: false, error: 'Claude API error: too long' });
    expect(results[2]).toMatchObject({ id: 'late', ok: false, retryable: true });
  });

  it('checks stop_reason before reading the content', () => {
    expect(readClaudeMessage('a', claudeMessage(json, 'refusal'))).toMatchObject({ ok: false, error: expect.stringMatching(/declined/) });
    expect(readClaudeMessage('a', claudeMessage('{"cut', 'max_tokens'))).toMatchObject({ ok: false, error: expect.stringMatching(/cut off/) });
    expect(readClaudeMessage('a', claudeMessage('not json'))).toMatchObject({ ok: false, error: expect.stringMatching(/not valid JSON/) });
  });

  it('extracts one book straight away', async () => {
    const extractor = new AnthropicExtractor(fakeClaude([]), 'claude-opus-5-5', 'high');
    await expect(extractor.extractOne({ id: 'one', markdown: 'x' })).resolves.toMatchObject({ id: 'one', ok: true });
  });
});

describe('OpenRouterExtractor', () => {
  /**
   * Builds a fake OpenRouter API with two pages of batch results.
   */
  function fakeOpenRouter(): { fetch: FetchLike; bodies: string[] } {
    const bodies: string[] = [];
    const completion = (content: string, finish = 'stop') => ({
      choices: [{ finish_reason: finish, message: { content } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.01 },
    });
    const fetch: FetchLike = async (url, init) => {
      if (init?.body) bodies.push(String(init.body));
      if (url.endsWith('/batches') && init?.method === 'POST') return Response.json({ id: 'batch_or', status: 'validating' }, { status: 202 });
      if (url.endsWith('/batches/batch_or')) return Response.json({ id: 'batch_or', status: 'completed' });
      if (url.includes('/batches/batch_or/results') && !url.includes('cursor')) {
        return Response.json({
          data: [{ custom_id: 'a', response: { status_code: 200, body: completion(json) } }],
          next_cursor: 'c2',
        });
      }
      if (url.includes('cursor=c2')) {
        return Response.json({
          data: [
            { custom_id: 'b', response: { status_code: 200, body: completion('{"x', 'length') } },
            { custom_id: 'c', error: { code: 'server_error', message: 'boom' } },
          ],
          next_cursor: null,
        });
      }
      if (url.endsWith('/chat/completions')) return Response.json(completion(json));
      return new Response('nope', { status: 404 });
    };
    return { fetch, bodies };
  }

  it('submits a batch with requests last, then pages through the results', async () => {
    const fake = fakeOpenRouter();
    const extractor = new OpenRouterExtractor('key', 'anthropic/claude-opus-5.5', fake.fetch);
    await expect(extractor.submitBatch([{ id: 'a', markdown: 'm' }])).resolves.toBe('batch_or');
    const sent = JSON.parse(fake.bodies[0]!) as Record<string, unknown>;
    expect(Object.keys(sent).at(-1)).toBe('requests');
    expect(sent).toMatchObject({ endpoint: '/v1/chat/completions', model: 'anthropic/claude-opus-5.5' });
    await expect(extractor.getBatch('batch_or')).resolves.toEqual({ ended: true, status: 'completed' });
    const results = await extractor.getResults('batch_or');
    expect(results.map((r) => [r.id, r.ok])).toEqual([['a', true], ['b', false], ['c', false]]);
    expect(results[0]!.usage).toEqual({ input_tokens: 100, output_tokens: 50, cost: 0.01 });
  });

  it('reports a failed batch and reads single completions', async () => {
    const fetch: FetchLike = async () => Response.json({ id: 'x', status: 'expired' });
    await expect(new OpenRouterExtractor('k', 'm', fetch).getBatch('x')).resolves.toEqual({ ended: true, status: 'expired', error: 'The batch expired' });
    const fake = fakeOpenRouter();
    await expect(new OpenRouterExtractor('k', 'm', fake.fetch).extractOne({ id: 'z', markdown: 'm' })).resolves.toMatchObject({ ok: true });
    expect(readCompletion('q', { choices: [{ finish_reason: 'content_filter', message: { content: '' } }] })).toMatchObject({ ok: false });
  });
});

describe('createExtractor and estimateCost', () => {
  it('picks the provider whose key is set, or none', () => {
    expect(createExtractor(loadPipelineConfig({}))).toBeNull();
    expect(createExtractor(loadPipelineConfig({ ANTHROPIC_API_KEY: 'k' }))).toMatchObject({ provider: 'anthropic', model: 'claude-opus-5-5' });
    expect(createExtractor(loadPipelineConfig({ OPENROUTER_API_KEY: 'k' }))).toMatchObject({ provider: 'openrouter', model: 'anthropic/claude-opus-5.5' });
    expect(createExtractor(loadPipelineConfig({ EXTRACT_PROVIDER: 'anthropic' }))).toBeNull();
  });

  it('prices Claude usage, halves it for batches and prefers a reported cost', () => {
    const usage = { input_tokens: 1_000_000, output_tokens: 100_000 };
    expect(estimateCost('claude-opus-5-5', usage, false)).toBe(6);
    expect(estimateCost('claude-opus-5-5', usage, true)).toBe(3);
    expect(estimateCost('unknown', usage, true)).toBeUndefined();
    expect(estimateCost('unknown', { ...usage, cost: 0.5 }, true)).toBe(0.5);
  });
});

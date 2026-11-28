import type { TokenUsage } from '../models/library.model.js';
import type { FetchLike } from '../pipeline/converter.js';
import type { BatchState, ExtractRequest, ExtractResult, Extractor } from './extractor.js';
import { MODULE_SCHEMA, SYSTEM_PROMPT, buildUserPrompt, parseModuleJson } from './prompt.js';

const OPENROUTER_API = 'https://openrouter.ai/api/v1';
const MAX_OUTPUT_TOKENS = 32_000;

/** A chat completion, reduced to the fields this provider reads. */
interface ChatCompletion {
  choices?: { finish_reason?: string | null; message?: { content?: string | null; refusal?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
}

/** One line of a batch's results. Each has either a response or an error. */
interface BatchResultEntry {
  custom_id: string;
  response?: { status_code?: number; body?: ChatCompletion & { error?: { message?: string } } };
  error?: { code?: string | number; message?: string };
}

/** A page of batch results. */
interface ResultsPage {
  data?: BatchResultEntry[];
  results?: BatchResultEntry[];
  next_cursor?: string | null;
}

/** Batch statuses that are final. */
const FINAL = new Set(['completed', 'failed', 'expired', 'cancelled']);

/**
 * Turns an OpenRouter usage object into the token counts saved on a job.
 */
function toUsage(usage: ChatCompletion['usage']): TokenUsage {
  return {
    input_tokens: usage?.prompt_tokens ?? 0,
    output_tokens: usage?.completion_tokens ?? 0,
    ...(typeof usage?.cost === 'number' ? { cost: usage.cost } : {}),
  };
}

/**
 * Reads one chat completion. finish_reason is checked before the content, as with Claude.
 */
export function readCompletion(id: string, completion: ChatCompletion): ExtractResult {
  const usage = toUsage(completion.usage);
  const choice = completion.choices?.[0];
  if (!choice) return { id, ok: false, error: 'The reply had no choices', usage };
  if (choice.finish_reason === 'length') {
    return { id, ok: false, error: `The reply was cut off at ${MAX_OUTPUT_TOKENS} tokens`, usage };
  }
  if (choice.finish_reason === 'content_filter' || choice.message?.refusal) {
    return { id, ok: false, error: 'The model declined to extract this book', usage };
  }
  const text = choice.message?.content ?? '';
  if (!text.trim()) return { id, ok: false, error: 'The reply had no text', usage };
  try {
    return { id, ok: true, data: parseModuleJson(text), usage };
  } catch (err) {
    return { id, ok: false, error: `The reply was not valid JSON: ${(err as Error).message}`, usage };
  }
}

/**
 * Full extraction through OpenRouter's Batch API (chat completions bodies), for trying other models.
 * Structured output support depends on the model, so every reply is parsed and validated.
 */
export class OpenRouterExtractor implements Extractor {
  readonly provider = 'openrouter';
  private readonly fetch: FetchLike;

  /**
   * Creates the provider for the given OpenRouter model slug.
   */
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    fetchFn?: FetchLike,
  ) {
    this.fetch = fetchFn ?? ((input, init) => fetch(input, init));
  }

  /**
   * Builds the chat completions body for one book.
   */
  buildBody(request: ExtractRequest): Record<string, unknown> {
    return {
      model: this.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(request.markdown, true) },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'game_module', strict: true, schema: MODULE_SCHEMA },
      },
    };
  }

  /**
   * Submits every request as one batch. requests goes last, as OpenRouter asks.
   */
  async submitBatch(requests: ExtractRequest[]): Promise<string> {
    const body = {
      endpoint: '/v1/chat/completions',
      model: this.model,
      completion_window: '24h',
      requests: requests.map((request) => ({ custom_id: request.id, body: this.buildBody(request) })),
    };
    const batch = await this.call<{ id: string }>('POST', '/batches', body);
    return batch.id;
  }

  /**
   * Checks a batch. failed, expired and cancelled end it too; results that exist are still read.
   */
  async getBatch(batchId: string): Promise<BatchState> {
    const batch = await this.call<{ status: string }>('GET', `/batches/${encodeURIComponent(batchId)}`);
    const ended = FINAL.has(batch.status);
    return {
      ended,
      status: batch.status,
      ...(ended && batch.status !== 'completed' ? { error: `The batch ${batch.status}` } : {}),
    };
  }

  /**
   * Reads every result page of a batch.
   */
  async getResults(batchId: string): Promise<ExtractResult[]> {
    const results: ExtractResult[] = [];
    let cursor: string | null | undefined;
    do {
      const query = `?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const page = await this.call<ResultsPage>('GET', `/batches/${encodeURIComponent(batchId)}/results${query}`);
      for (const entry of page.data ?? page.results ?? []) results.push(readEntry(entry));
      cursor = page.next_cursor;
    } while (cursor);
    return results;
  }

  /**
   * Extracts one book straight away at full price.
   */
  async extractOne(request: ExtractRequest): Promise<ExtractResult> {
    try {
      return readCompletion(request.id, await this.call<ChatCompletion>('POST', '/chat/completions', this.buildBody(request)));
    } catch (err) {
      return { id: request.id, ok: false, error: (err as Error).message };
    }
  }

  /**
   * Sends a request to the OpenRouter API and parses the JSON reply, throwing on any non 2xx status.
   */
  private async call<T>(method: 'GET' | 'POST', route: string, body?: unknown): Promise<T> {
    const response = await this.fetch(`${OPENROUTER_API}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`OpenRouter answered ${response.status}${text ? `: ${text.slice(0, 300)}` : ''}`);
    }
    return (await response.json()) as T;
  }
}

/**
 * Turns one batch result line into an extraction result.
 */
function readEntry(entry: BatchResultEntry): ExtractResult {
  const id = entry.custom_id;
  if (entry.error) return { id, ok: false, error: `OpenRouter error: ${entry.error.message ?? entry.error.code}`, retryable: true };
  const body = entry.response?.body;
  const status = entry.response?.status_code ?? 200;
  if (!body || status >= 400) {
    return { id, ok: false, error: `OpenRouter error ${status}: ${body?.error?.message ?? 'no body'}`, retryable: status >= 500 };
  }
  return readCompletion(id, body);
}

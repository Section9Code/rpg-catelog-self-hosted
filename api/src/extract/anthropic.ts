import Anthropic from '@anthropic-ai/sdk';
import type { EffortLevel } from '../config.js';
import type { TokenUsage } from '../models/library.model.js';
import type { BatchState, ExtractRequest, ExtractResult, Extractor } from './extractor.js';
import { MODULE_SCHEMA, SYSTEM_PROMPT, buildUserPrompt, parseModuleJson } from './prompt.js';

/** A full module JSON can be long, so leave plenty of room for it. */
export const MAX_OUTPUT_TOKENS = 32_000;

/** A Claude message, reduced to the fields this provider reads. */
type ClaudeMessage = Pick<Anthropic.Message, 'content' | 'stop_reason' | 'usage'>;

/**
 * The calls this provider makes, as a small interface so tests can pass recorded responses.
 * A real Anthropic client is adapted to it by fromAnthropicClient.
 */
export interface ClaudeClient {
  createBatch(params: Anthropic.Messages.BatchCreateParams): Promise<{ id: string }>;
  retrieveBatch(id: string): Promise<Pick<Anthropic.Messages.MessageBatch, 'processing_status'>>;
  batchResults(id: string): Promise<AsyncIterable<Anthropic.Messages.MessageBatchIndividualResponse>>;
  /** Streams one message and returns the final one, so long outputs do not time out. */
  streamMessage(params: Anthropic.MessageCreateParamsNonStreaming): Promise<ClaudeMessage>;
}

/**
 * Adapts the official SDK client to ClaudeClient.
 */
export function fromAnthropicClient(client: Anthropic): ClaudeClient {
  return {
    createBatch: (params) => client.messages.batches.create(params),
    retrieveBatch: (id) => client.messages.batches.retrieve(id),
    batchResults: (id) => client.messages.batches.results(id),
    streamMessage: (params) => client.messages.stream(params).finalMessage(),
  };
}

/**
 * Turns the Claude usage object into the token counts saved on a job.
 */
function toUsage(usage: Anthropic.Usage): TokenUsage {
  return {
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
  };
}

/**
 * Reads a finished message. stop_reason is checked before the content:
 * a refusal or a cut off reply is a failure with that reason, not a half record.
 */
export function readClaudeMessage(id: string, message: ClaudeMessage): ExtractResult {
  const usage = toUsage(message.usage);
  if (message.stop_reason === 'refusal') {
    return { id, ok: false, error: 'The model declined to extract this book', usage };
  }
  if (message.stop_reason === 'max_tokens') {
    return { id, ok: false, error: `The reply was cut off at ${MAX_OUTPUT_TOKENS} tokens`, usage };
  }
  if (message.stop_reason === 'model_context_window_exceeded') {
    return { id, ok: false, error: 'The book is too long for the model', usage };
  }
  const text = message.content.find((block) => block.type === 'text');
  if (!text || text.type !== 'text') return { id, ok: false, error: 'The reply had no text', usage };
  try {
    return { id, ok: true, data: parseModuleJson(text.text), usage };
  } catch (err) {
    return { id, ok: false, error: `The reply was not valid JSON: ${(err as Error).message}`, usage };
  }
}

/**
 * Full extraction on the Claude API, using Message Batches for the queue and structured outputs
 * so every reply has the module shape.
 */
export class AnthropicExtractor implements Extractor {
  readonly provider = 'anthropic';

  /**
   * Creates the provider for the given model and effort.
   */
  constructor(
    private readonly client: ClaudeClient,
    readonly model: string,
    private readonly effort: EffortLevel,
  ) {}

  /**
   * Builds the request for one book. The shared system prompt sits behind a cache breakpoint,
   * so requests in the same batch can reuse it.
   */
  buildParams(request: ExtractRequest): Anthropic.MessageCreateParamsNonStreaming {
    return {
      model: this.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildUserPrompt(request.markdown) }],
      output_config: {
        effort: this.effort,
        format: { type: 'json_schema', schema: MODULE_SCHEMA },
      },
    };
  }

  /**
   * Submits every request as one Message Batch, with custom_id set to the job id.
   */
  async submitBatch(requests: ExtractRequest[]): Promise<string> {
    const batch = await this.client.createBatch({
      requests: requests.map((request) => ({ custom_id: request.id, params: this.buildParams(request) })),
    });
    return batch.id;
  }

  /**
   * Checks a batch. Claude batches end when every request has a result, expired ones included.
   */
  async getBatch(batchId: string): Promise<BatchState> {
    const batch = await this.client.retrieveBatch(batchId);
    return { ended: batch.processing_status === 'ended', status: batch.processing_status };
  }

  /**
   * Reads every result of an ended batch.
   */
  async getResults(batchId: string): Promise<ExtractResult[]> {
    const results: ExtractResult[] = [];
    for await (const entry of await this.client.batchResults(batchId)) {
      const id = entry.custom_id;
      switch (entry.result.type) {
        case 'succeeded':
          results.push(readClaudeMessage(id, entry.result.message));
          break;
        case 'errored': {
          const error = entry.result.error.error;
          const retryable = error.type !== 'invalid_request_error';
          results.push({ id, ok: false, error: `Claude API error: ${error.message}`, retryable });
          break;
        }
        case 'expired':
          results.push({ id, ok: false, error: 'The batch request expired before it ran', retryable: true });
          break;
        case 'canceled':
          results.push({ id, ok: false, error: 'The batch request was cancelled', retryable: true });
          break;
      }
    }
    return results;
  }

  /**
   * Extracts one book straight away at full price, streaming so the long reply does not time out.
   */
  async extractOne(request: ExtractRequest): Promise<ExtractResult> {
    try {
      return readClaudeMessage(request.id, await this.client.streamMessage(this.buildParams(request)));
    } catch (err) {
      if (err instanceof Anthropic.APIError) {
        return { id: request.id, ok: false, error: `Claude API error ${err.status ?? ''}: ${err.message}`.trim() };
      }
      throw err;
    }
  }
}

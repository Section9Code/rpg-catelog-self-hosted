import type { TokenUsage } from '../models/library.model.js';

/** One book to extract: the job id (used as custom_id) and its markdown. */
export interface ExtractRequest {
  id: string;
  markdown: string;
}

/** The outcome of one extraction. A failure carries the reason, shown on the job page. */
export type ExtractResult =
  | { id: string; ok: true; data: Record<string, unknown>; usage: TokenUsage }
  | { id: string; ok: false; error: string; usage?: TokenUsage; retryable?: boolean };

/** Where a submitted batch has got to. */
export interface BatchState {
  /** True once every request has a result (or the batch failed or expired as a whole). */
  ended: boolean;
  /** The provider's own status word, for the log. */
  status: string;
  /** Set when the batch as a whole failed, so every job in it fails with this reason. */
  error?: string;
}

/**
 * Runs the full extraction. The Claude API and OpenRouter both sit behind this interface,
 * so the pipeline does not care which one is used.
 */
export interface Extractor {
  readonly provider: string;
  readonly model: string;
  /** Sends many books as one batch at about half price. Returns the batch id. */
  submitBatch(requests: ExtractRequest[]): Promise<string>;
  /** Checks a batch. */
  getBatch(batchId: string): Promise<BatchState>;
  /** Reads every result of an ended batch, matched to requests by id. */
  getResults(batchId: string): Promise<ExtractResult[]>;
  /** Extracts one book straight away at full price. */
  extractOne(request: ExtractRequest): Promise<ExtractResult>;
}

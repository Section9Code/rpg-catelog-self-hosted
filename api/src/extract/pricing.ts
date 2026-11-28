import type { TokenUsage } from '../models/library.model.js';

/** List prices in US dollars per million tokens. */
interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

/**
 * Claude API list prices for the models this app suggests. Cache writes (5 minute) cost 1.25x input.
 * Batches cost half. Update this table when prices change; unknown models show no cost.
 */
const CLAUDE_PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
};

/**
 * Estimates the cost of one extraction in US dollars. OpenRouter reports its own cost, which wins.
 * Returns undefined for a model with no known price.
 */
export function estimateCost(model: string, usage: TokenUsage, batch: boolean): number | undefined {
  if (typeof usage.cost === 'number') return usage.cost;
  const price = CLAUDE_PRICES[model];
  if (!price) return undefined;
  const perToken =
    usage.input_tokens * price.input +
    usage.output_tokens * price.output +
    (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
    (usage.cache_creation_input_tokens ?? 0) * price.input * 1.25;
  const dollars = perToken / 1_000_000;
  return Math.round((batch ? dollars / 2 : dollars) * 1e6) / 1e6;
}

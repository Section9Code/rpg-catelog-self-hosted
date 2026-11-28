import Anthropic from '@anthropic-ai/sdk';
import type { PipelineConfig } from '../config.js';
import { AnthropicExtractor, fromAnthropicClient } from './anthropic.js';
import type { Extractor } from './extractor.js';
import { OpenRouterExtractor } from './openrouter.js';

/**
 * Creates the extractor chosen in EXTRACT_PROVIDER, or null when it is none or its key is missing.
 * With no extractor, jobs go live from the first pass and wait in the queue.
 */
export function createExtractor(config: PipelineConfig): Extractor | null {
  if (config.extractProvider === 'anthropic' && config.anthropicApiKey) {
    const client = new Anthropic({ apiKey: config.anthropicApiKey, maxRetries: 3 });
    return new AnthropicExtractor(fromAnthropicClient(client), config.extractModel, config.extractEffort);
  }
  if (config.extractProvider === 'openrouter' && config.openrouterApiKey) {
    return new OpenRouterExtractor(config.openrouterApiKey, config.extractModel);
  }
  return null;
}

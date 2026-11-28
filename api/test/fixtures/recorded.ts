/**
 * Recorded API replies, in the shapes the OpenRouter and Claude API documentation give.
 * Tests use these instead of live calls.
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { DecisionsResponse, ExtractionsResponse } from '../../src/pipeline/quick-pass.js';

/** A Jev Decisions reply for a 5e dungeon crawl for levels 1 to 3, with one confident theme. */
export const DECISIONS: DecisionsResponse = {
  answers: {
    kind: {
      type: 'choice',
      choice: 'adventure_module',
      confidence: 0.9,
      probabilities: { adventure_module: 0.92, rulebook: 0.02, supplement: 0.03, setting: 0.01, map: 0, handout_or_sheet: 0, other: 0.02 },
    },
    system_family: { type: 'choice', choice: 'D&D', confidence: 0.88, probabilities: { 'D&D': 0.93 } },
    system: { type: 'choice', choice: 'D&D 5e', confidence: 0.81, probabilities: { 'D&D 5e': 0.86, other: 0.1 } },
    adventure_type: { type: 'choice', choice: 'dungeon_crawl', confidence: 0.74 },
    estimated_sessions: { type: 'choice', choice: '2-3', confidence: 0.4 },
    level_min: { type: 'score', score: 0.2, confidence: 0.8 },
    level_max: { type: 'score', score: 2.1, confidence: 0.7 },
    theme_0: { type: 'noul', noul: 0.91 },
    theme_1: { type: 'noul', noul: 0.2 },
    theme_2: { type: 'refusal' },
  },
  usage: { input_tokens: 9000, output_tokens: 120, cost: 0.0004 },
};

/** An Extractions reply that finds the title and author but not the publisher. */
export const EXTRACTIONS: ExtractionsResponse = {
  answers: {
    module_name: { type: 'text', value: 'Tomb of the Test King', confidence: 0.97, p_null: 0.001 },
    author: { type: 'text', value: 'A. Writer', confidence: 0.9, p_null: 0.02 },
    publisher: { type: 'text', value: null, confidence: 0.3, p_null: 0.8 },
  },
  usage: { input_tokens: 9000, output_tokens: 0, cost: 0.0009 },
};

/** A full extraction, as the model returns it in the output schema. */
export const EXTRACTED_MODULE: Record<string, unknown> = {
  module_name: 'Tomb of the Test King',
  publisher: 'Test Press',
  author: 'Ann Writer',
  system: 'D&D 5e',
  system_family: 'D&D',
  level: { min: 1, max: 3, display: '1-3' },
  summary: 'Heroes explore a buried tomb.',
  gm_summary: 'The king is a lich in disguise.',
  adventure_type: 'dungeon_crawl',
  themes: ['undead', 'tomb'],
  estimated_sessions: '2-3',
  gm_notes: [{ title: 'Pacing', description: 'Let the players rest in the chapel.' }],
  gm_adventure_notes: [{ title: 'The twist', description: 'The king never died.' }],
  characters: [
    { name: 'The Test King', description: 'A lich.', role: 'villain', location: 'Throne room', alignment: 'lawful_evil' },
  ],
  adventure_locations: [
    { name: 'The Tomb', description: 'A buried crypt.', type: 'dungeon', sub_locations: [{ name: 'Chapel', description: 'Quiet.' }] },
  ],
  rumours: [{ text: 'The king still walks.', is_true: true, notes: '' }],
  hooks: [{ title: 'Grave robbers', description: 'A guild hires the party.' }],
};

/**
 * Builds a Claude message as the API returns it, with the given stop reason and text.
 */
export function claudeMessage(text: string, stopReason: Anthropic.Message['stop_reason'] = 'end_turn'): Anthropic.Message {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text, citations: null }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: {
      input_tokens: 50_000,
      output_tokens: 4_000,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 900,
      server_tool_use: null,
      service_tier: 'batch',
    },
  } as unknown as Anthropic.Message;
}

import type { FieldSource } from '../models/module.model.js';
import { LIBRARY_KINDS, type LibraryKind, type TokenUsage } from '../models/library.model.js';
import type { FetchLike } from './converter.js';

/** Most of the markdown the first pass reads. Jev slows down above 32 KB. */
export const QUICK_HEAD_BYTES = 30_000;
/** Most catalog themes asked about, one yes/no question each. */
export const MAX_THEME_QUESTIONS = 40;

/** Base URL of OpenRouter's alpha routes. */
const OPENROUTER_ALPHA = 'https://openrouter.ai/api/alpha';

const FAMILY_GUIDANCE: Record<string, string> = {
  'D&D': 'Dungeons & Dragons, any edition, or a 5e compatible game',
  OSR: 'Old school renaissance games such as OSE, OSRIC, Shadowdark or Basic/Expert clones',
  Pathfinder: 'Pathfinder, any edition, or Starfinder',
  CoC: 'Call of Cthulhu or another Lovecraftian investigation game',
  'Sci-Fi': 'A science fiction game such as Mothership, Traveller or Alien',
  Universal: 'System neutral, or written for several systems',
  Other: 'Any other game system',
};

const ADVENTURE_TYPE_GUIDANCE: Record<string, string> = {
  dungeon_crawl: 'Exploring a dungeon room by room',
  city_adventure: 'Set mostly in a town or city',
  wilderness_exploration: 'Travel and exploration in the wilds',
  monster_hunt: 'Tracking down and defeating a monster',
  mystery: 'Solving a mystery or investigation',
  political_intrigue: 'Factions, politics and social manoeuvring',
  horror: 'Horror and dread are the focus',
  heist: 'Planning and carrying out a theft or break in',
  sandbox: 'An open sandbox with no set path',
  hex_crawl: 'A hex map explored hex by hex',
  other: 'None of these',
};

const SESSION_GUIDANCE: Record<string, string> = {
  '1': 'A one shot that fits in one session',
  '2-3': 'Two or three sessions',
  '4+': 'Four or more sessions, or a campaign',
};

const KIND_GUIDANCE: Record<LibraryKind, string> = {
  adventure_module: 'A playable scenario or campaign for a GM, with a plot, locations, NPCs and encounters',
  rulebook: "Core rules, a player's handbook or a GM guide",
  supplement: 'Monsters, spells, items, classes or other options, with no single plot',
  setting: 'A world or region guide with no single plot',
  map: 'Mostly maps or battle maps',
  handout_or_sheet: 'Character sheets, handouts or reference cards',
  other: 'Anything else',
};

/** One answer from the Jev Decisions API. Refusals carry only their type. */
export interface DecisionAnswer {
  type: 'noul' | 'choice' | 'score' | 'refusal' | string;
  noul?: number;
  choice?: string;
  score?: number;
  confidence?: number;
  probabilities?: Record<string, number>;
}

/** The parts of a Decisions API reply the first pass reads. */
export interface DecisionsResponse {
  answers: Record<string, DecisionAnswer>;
  usage?: { input_tokens?: number; output_tokens?: number; cost?: number };
}

/** One answer from the Extractions API. */
export interface ExtractionAnswer {
  type: string;
  value: unknown;
  confidence?: number;
  p_null?: number;
}

/** The parts of an Extractions API reply the first pass reads. */
export interface ExtractionsResponse {
  answers: Record<string, ExtractionAnswer>;
  usage?: { input_tokens?: number; output_tokens?: number; cost?: number };
}

/** What the catalog already holds, so Jev picks from values in use. */
export interface CatalogVocabulary {
  systems: string[];
  themes: string[];
}

/** Raw replies of the two first pass calls. Either is null when it failed or was skipped. */
export interface QuickAnswers {
  decisions: DecisionsResponse | null;
  extractions: ExtractionsResponse | null;
  /** Why a call failed, for the job log. */
  errors: string[];
}

/** Settings for the first pass client. */
export interface QuickPassOptions {
  apiKey: string;
  decisionModel: string;
  extractModel: string;
  fetch?: FetchLike;
}

/**
 * Returns the start of a markdown document, at most maxBytes of UTF-8, cut on a character boundary.
 */
export function markdownHead(markdown: string, maxBytes = QUICK_HEAD_BYTES): string {
  const bytes = Buffer.from(markdown, 'utf8');
  if (bytes.length <= maxBytes) return markdown;
  let end = maxBytes;
  // Step back over UTF-8 continuation bytes (10xxxxxx) so no character is split.
  while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString('utf8');
}

/**
 * Returns the text of the first markdown heading, or an empty string.
 */
export function firstHeading(markdown: string): string {
  const match = /^#{1,3}\s+(.+?)\s*#*\s*$/m.exec(markdown);
  return match?.[1]?.trim() ?? '';
}

/**
 * Turns a file name such as "the_lost_mine-v2.pdf" into a readable title, "the lost mine v2".
 */
export function titleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds the Decisions API questions: the file's kind plus the headline module fields.
 */
export function buildDecisionQuestions(vocab: CatalogVocabulary): Record<string, unknown> {
  const levels = Array.from({ length: 20 }, (_, i) => `Character level ${i + 1}`);
  const questions: Record<string, unknown> = {
    kind: {
      type: 'choice',
      instructions: 'What kind of tabletop RPG book or file is this?',
      criteria: KIND_GUIDANCE,
    },
    system_family: {
      type: 'choice',
      instructions: 'Which family of game systems is this written for?',
      criteria: FAMILY_GUIDANCE,
    },
    adventure_type: {
      type: 'choice',
      instructions: 'Which best describes the adventure?',
      criteria: ADVENTURE_TYPE_GUIDANCE,
    },
    estimated_sessions: {
      type: 'choice',
      instructions: 'How many game sessions will the adventure take?',
      criteria: SESSION_GUIDANCE,
    },
    level_min: {
      type: 'score',
      instructions: 'What is the lowest character level the adventure is written for?',
      criteria: levels,
    },
    level_max: {
      type: 'score',
      instructions: 'What is the highest character level the adventure is written for?',
      criteria: levels,
    },
  };
  const systems = vocab.systems.filter((s) => s && s !== 'other');
  if (systems.length > 0) {
    const criteria: Record<string, string> = {};
    for (const system of systems) criteria[system] = `Written for ${system}`;
    criteria['other'] = 'Written for a system not in this list';
    questions['system'] = {
      type: 'choice',
      instructions: 'Which exact game system is this written for?',
      criteria,
    };
  }
  vocab.themes.slice(0, MAX_THEME_QUESTIONS).forEach((theme, i) => {
    questions[`theme_${i}`] = {
      type: 'noul',
      instructions: `Is "${theme}" one of the main themes of this adventure?`,
      criteria: { true: `${theme} is a main theme`, false: `${theme} is not a main theme` },
    };
  });
  return questions;
}

/** The Extractions API fields for the short text the first pass needs. */
export const EXTRACTION_FIELDS = {
  module_name: { type: 'text', instructions: 'The title of the book or adventure, as printed on its title page' },
  author: { type: 'text', instructions: 'The author or authors, comma separated' },
  publisher: { type: 'text', instructions: 'The publisher or studio' },
} as const;

/**
 * Calls OpenRouter's Jev Decisions API and Extractions API for the first pass.
 */
export class QuickPassClient {
  private readonly fetch: FetchLike;

  /**
   * Creates a client that authenticates with the given OpenRouter key.
   */
  constructor(private readonly options: QuickPassOptions) {
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
  }

  /**
   * Runs both calls in parallel on the head of the markdown. A failed call is recorded, not thrown,
   * because the record is still created from the PDF title when both fail.
   */
  async run(head: string, vocab: CatalogVocabulary): Promise<QuickAnswers> {
    const [decisions, extractions] = await Promise.allSettled([
      this.post<DecisionsResponse>('/decisions', {
        model: this.options.decisionModel,
        state: head,
        questions: buildDecisionQuestions(vocab),
      }),
      this.post<ExtractionsResponse>('/extractions', {
        model: this.options.extractModel,
        state: head,
        fields: EXTRACTION_FIELDS,
      }),
    ]);
    const errors: string[] = [];
    if (decisions.status === 'rejected') errors.push(`Decisions: ${(decisions.reason as Error).message}`);
    if (extractions.status === 'rejected') errors.push(`Extractions: ${(extractions.reason as Error).message}`);
    return {
      decisions: decisions.status === 'fulfilled' ? decisions.value : null,
      extractions: extractions.status === 'fulfilled' ? extractions.value : null,
      errors,
    };
  }

  /**
   * Posts JSON to an OpenRouter alpha route and returns the parsed reply.
   */
  private async post<T extends { answers?: unknown }>(route: string, body: unknown): Promise<T> {
    const response = await this.fetch(`${OPENROUTER_ALPHA}${route}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.options.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`OpenRouter answered ${response.status}${text ? `: ${text.slice(0, 300)}` : ''}`);
    }
    const parsed = (await response.json()) as T;
    if (typeof parsed.answers !== 'object' || parsed.answers === null) throw new Error('Reply has no answers');
    return parsed;
  }
}

/** What the file facts give the first pass without any model call. */
export interface QuickFallbacks {
  pdfTitle: string;
  markdown: string;
  fileName: string;
  pageCount: number;
}

/** Thresholds for using first pass answers. */
export interface QuickThresholds {
  minConfidence: number;
  moduleMinProbability: number;
}

/** The first pass result: module fields to save, where each came from, and the file's kind. */
export interface QuickRecord {
  fields: Record<string, unknown>;
  sources: Record<string, FieldSource>;
  kind: LibraryKind;
  kindProbability?: number;
  kindUncertain: boolean;
  usage: TokenUsage;
}

/**
 * Returns a choice answer's option when it is confident enough, else undefined.
 */
function confidentChoice(answer: DecisionAnswer | undefined, min: number, allowed: string[]): string | undefined {
  if (!answer || answer.type !== 'choice' || typeof answer.choice !== 'string') return undefined;
  if ((answer.confidence ?? 0) < min || !allowed.includes(answer.choice)) return undefined;
  return answer.choice;
}

/**
 * Returns a score answer as a character level (1 to 20) when it is confident enough, else undefined.
 */
function confidentLevel(answer: DecisionAnswer | undefined, min: number): number | undefined {
  if (!answer || answer.type !== 'score' || typeof answer.score !== 'number') return undefined;
  if ((answer.confidence ?? 0) < min) return undefined;
  return Math.min(20, Math.max(1, Math.round(answer.score) + 1));
}

/**
 * Returns an extracted text value, or undefined when it is missing or probably absent from the text.
 */
function extractedText(answer: ExtractionAnswer | undefined): string | undefined {
  if (!answer || typeof answer.value !== 'string') return undefined;
  if ((answer.p_null ?? 0) > 0.5) return undefined;
  const value = answer.value.trim();
  return value || undefined;
}

/**
 * Decides the file's kind from Jev's probabilities, following the plan's rule:
 * module at or above the threshold, uncertain module between 0.4 and the threshold,
 * otherwise the most likely other kind. With no answer, a manual PDF upload counts as a module.
 */
function decideKind(
  answer: DecisionAnswer | undefined,
  threshold: number,
): Pick<QuickRecord, 'kind' | 'kindProbability' | 'kindUncertain'> {
  const probabilities = answer?.type === 'choice' ? answer.probabilities : undefined;
  if (!probabilities) return { kind: 'adventure_module', kindUncertain: false };
  const pModule = probabilities['adventure_module'] ?? 0;
  if (pModule >= threshold) return { kind: 'adventure_module', kindProbability: pModule, kindUncertain: false };
  let best: LibraryKind = 'other';
  let bestP = -1;
  for (const kind of LIBRARY_KINDS) {
    if (kind === 'adventure_module') continue;
    const p = probabilities[kind] ?? 0;
    if (p > bestP) {
      best = kind;
      bestP = p;
    }
  }
  if (pModule >= 0.4) return { kind: best, kindProbability: bestP, kindUncertain: true };
  return { kind: best, kindProbability: bestP, kindUncertain: false };
}

/**
 * Adds up the usage of the two first pass calls. cost is left out when no call reported one.
 */
function sumUsage(answers: QuickAnswers): TokenUsage {
  const usage: TokenUsage = { input_tokens: 0, output_tokens: 0 };
  for (const reply of [answers.decisions, answers.extractions]) {
    usage.input_tokens += reply?.usage?.input_tokens ?? 0;
    usage.output_tokens += reply?.usage?.output_tokens ?? 0;
    if (typeof reply?.usage?.cost === 'number') usage.cost = (usage.cost ?? 0) + reply.usage.cost;
  }
  return usage;
}

/**
 * Turns the first pass replies and the file facts into module fields.
 * Every field the answers do not settle keeps its default until the batch fills it.
 */
export function buildQuickRecord(
  answers: QuickAnswers,
  fallbacks: QuickFallbacks,
  vocab: CatalogVocabulary,
  thresholds: QuickThresholds,
): QuickRecord {
  const d = answers.decisions?.answers ?? {};
  const x = answers.extractions?.answers ?? {};
  const min = thresholds.minConfidence;
  const fields: Record<string, unknown> = {};
  const sources: Record<string, FieldSource> = {};

  const extractedTitle = extractedText(x['module_name']);
  const heading = firstHeading(fallbacks.markdown);
  if (extractedTitle) {
    fields['module_name'] = extractedTitle;
    sources['module_name'] = 'extract';
  } else {
    fields['module_name'] = fallbacks.pdfTitle || heading || titleFromFileName(fallbacks.fileName) || 'Untitled';
    sources['module_name'] = 'pdf';
  }
  for (const key of ['author', 'publisher'] as const) {
    const value = extractedText(x[key]);
    fields[key] = value ?? 'Unknown';
    if (value) sources[key] = 'extract';
  }

  const family = confidentChoice(d['system_family'], min, Object.keys(FAMILY_GUIDANCE));
  if (family) {
    fields['system_family'] = family;
    sources['system_family'] = 'jev';
  }
  const system = confidentChoice(d['system'], min, vocab.systems);
  if (system && system !== 'other') {
    fields['system'] = system;
    sources['system'] = 'jev';
  }
  const adventureType = confidentChoice(d['adventure_type'], min, Object.keys(ADVENTURE_TYPE_GUIDANCE));
  if (adventureType) {
    fields['adventure_type'] = adventureType;
    sources['adventure_type'] = 'jev';
  }
  const sessions = confidentChoice(d['estimated_sessions'], min, Object.keys(SESSION_GUIDANCE));
  if (sessions) {
    fields['estimated_sessions'] = sessions;
    sources['estimated_sessions'] = 'jev';
  }

  const low = confidentLevel(d['level_min'], min);
  const high = confidentLevel(d['level_max'], min);
  if (low !== undefined && high !== undefined) {
    const [a, b] = low <= high ? [low, high] : [high, low];
    fields['level'] = { min: a, max: b, display: a === b ? `${a}` : `${a}-${b}` };
    sources['level'] = 'jev';
  }

  const themes = vocab.themes
    .slice(0, MAX_THEME_QUESTIONS)
    .filter((_, i) => {
      const answer = d[`theme_${i}`];
      return answer?.type === 'noul' && (answer.noul ?? 0) >= 0.7;
    });
  if (themes.length > 0) {
    fields['themes'] = themes;
    sources['themes'] = 'jev';
  }

  if (fallbacks.pageCount > 0) {
    fields['page_count'] = fallbacks.pageCount;
    sources['page_count'] = 'pdf';
  }

  return {
    fields,
    sources,
    ...decideKind(d['kind'], thresholds.moduleMinProbability),
    usage: sumUsage(answers),
  };
}

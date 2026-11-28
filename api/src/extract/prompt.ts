/**
 * The extraction prompt and output schema. The system prompt follows the extraction CLI's prompt.ts
 * (module-library-cli/src/prompt.ts) so records look the same whichever tool made them.
 */

const ALIGNMENTS = [
  'lawful_good', 'neutral_good', 'chaotic_good', 'lawful_neutral', 'neutral',
  'chaotic_neutral', 'lawful_evil', 'neutral_evil', 'chaotic_evil', 'unknown',
];
const ADVENTURE_TYPES = [
  'dungeon_crawl', 'city_adventure', 'wilderness_exploration', 'monster_hunt', 'mystery',
  'political_intrigue', 'horror', 'heist', 'sandbox', 'hex_crawl', 'other',
];
const ROLES = ['villain', 'ally', 'neutral', 'quest_giver', 'boss', 'minion', 'rival', 'victim', 'mysterious'];
const LOCATION_TYPES = [
  'dungeon', 'town', 'wilderness', 'building', 'cave', 'ruins', 'temple', 'castle', 'underground', 'planar', 'other',
];
/** The system families a module may have. */
export const SYSTEM_FAMILIES: readonly string[] = ['D&D', 'OSR', 'Pathfinder', 'CoC', 'Sci-Fi', 'Universal', 'Other'];

/** Most characters of markdown sent to the model; well inside a 1M token context. */
export const MAX_MARKDOWN_CHARS = 2_500_000;

/** Fields the full extraction fills. page_count comes from the PDF and purchase links are added by hand. */
export const EXTRACTED_FIELDS = [
  'module_name', 'publisher', 'author', 'system', 'system_family', 'level', 'summary', 'gm_summary',
  'adventure_type', 'themes', 'estimated_sessions', 'gm_notes', 'gm_adventure_notes', 'characters',
  'adventure_locations', 'rumours', 'hooks',
] as const;

export const SYSTEM_PROMPT = `You are an expert RPG module analyst. Your job is to read the text of a tabletop RPG adventure module and extract structured data from it.

The text was converted from a PDF to markdown, so expect page headers, footers, image placeholders and broken tables. Ignore them.

CRITICAL RULES:
- NEVER quote directly from the module text. Always paraphrase.
- All descriptions should be in your own words, summarising the content.
- The "summary" field must be spoiler-free (suitable for players to read).
- The "gm_summary" field should contain spoilers and plot details for the GM.
- Keep all description fields to one paragraph maximum.
- If information is not available in the text, use reasonable defaults or empty arrays. Use "Unknown" for a publisher or author that is not named.
- For alignment, use ONLY these exact values: ${ALIGNMENTS.join(', ')}
- For adventure_type, use ONLY: ${ADVENTURE_TYPES.join(', ')}
- For character role, use ONLY: ${ROLES.join(', ')}
- For location type, use ONLY: ${LOCATION_TYPES.join(', ')}
- For system_family, use ONLY: ${SYSTEM_FAMILIES.join(', ')}
- For system, use canonical short names: D&D 5e, OSE, OSRIC, Shadowdark, Pathfinder 2e, Call of Cthulhu 7e, Mothership, etc.
- level.display is the level range as text, for example "1-3"; use the same number twice for a single level.
- estimated_sessions is text such as "1", "2-3" or "4+".
- themes are short lower case tags such as "undead", "dragon" or "haunted".

Field guide:
- gm_notes: practical tips for running the adventure.
- gm_adventure_notes: key events, secrets and plot points.
- characters: named NPCs and monsters that matter to the plot, with where they are found.
- adventure_locations: the main areas, each with its rooms or sub areas in sub_locations.
- rumours: rumours the players can hear, with is_true and a GM note (may be empty).
- hooks: ways the GM can draw the players into the adventure.`;

/** A JSON schema object with every property required and no extra keys, as structured outputs needs. */
function object(properties: Record<string, unknown>): Record<string, unknown> {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

const str = { type: 'string' };
const titled = object({ title: str, description: str });

/** The output schema: the GameModule shape without id, cover, page count and purchase links. */
export const MODULE_SCHEMA: Record<string, unknown> = object({
  module_name: str,
  publisher: str,
  author: str,
  system: str,
  system_family: { type: 'string', enum: SYSTEM_FAMILIES },
  level: object({ min: { type: 'integer' }, max: { type: 'integer' }, display: str }),
  summary: str,
  gm_summary: str,
  adventure_type: { type: 'string', enum: ADVENTURE_TYPES },
  themes: { type: 'array', items: str },
  estimated_sessions: str,
  gm_notes: { type: 'array', items: titled },
  gm_adventure_notes: { type: 'array', items: titled },
  characters: {
    type: 'array',
    items: object({
      name: str,
      description: str,
      role: { type: 'string', enum: ROLES },
      location: str,
      alignment: { type: 'string', enum: ALIGNMENTS },
    }),
  },
  adventure_locations: {
    type: 'array',
    items: object({
      name: str,
      description: str,
      type: { type: 'string', enum: LOCATION_TYPES },
      sub_locations: { type: 'array', items: object({ name: str, description: str }) },
    }),
  },
  rumours: { type: 'array', items: object({ text: str, is_true: { type: 'boolean' }, notes: str }) },
  hooks: { type: 'array', items: titled },
});

/**
 * Builds the user message: the whole markdown, cut to MAX_MARKDOWN_CHARS.
 * withSchema adds the JSON shape in words, for providers without structured outputs.
 */
export function buildUserPrompt(markdown: string, withSchema = false): string {
  const text = markdown.length > MAX_MARKDOWN_CHARS ? markdown.slice(0, MAX_MARKDOWN_CHARS) : markdown;
  const schemaNote = withSchema
    ? `\n\nRespond with ONLY a JSON object, no code fences or explanation, matching this JSON schema:\n${JSON.stringify(MODULE_SCHEMA)}`
    : '';
  return `Analyse the following RPG adventure module text and fill in the module record.${schemaNote}

<module_text>
${text}
</module_text>`;
}

/**
 * Parses the model's JSON reply. Strips a code fence if a model added one anyway.
 * Throws when the text is not a JSON object.
 */
export function parseModuleJson(text: string): Record<string, unknown> {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const parsed: unknown = JSON.parse(trimmed);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('The reply is not a JSON object');
  }
  return parsed as Record<string, unknown>;
}

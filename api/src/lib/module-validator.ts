import type { GameModule, PurchaseLink } from '../models/module.model.js';

/** Result of validating module data. */
export type ValidationResult = { valid: true } | { valid: false; error: string };

/** Editable module data: everything except the fields the server manages. */
export type ModuleInput = Omit<GameModule, 'id' | 'cover_image' | 'cover_image_thumb'> & {
  active: boolean;
};

/** Fields the server manages. They are ignored when present in input. */
const SYSTEM_FIELDS = new Set([
  '_id',
  'id',
  'created_at',
  'updated_at',
  'cover_image',
  'cover_image_thumb',
  'library_item_id',
  'fill_status',
  'field_sources',
  'edited_fields',
]);

/** All allowed top level keys in editable module data. */
export const ALLOWED_KEYS = new Set([
  'module_name', 'publisher', 'author', 'system', 'system_family',
  'active', 'level', 'summary', 'gm_summary', 'adventure_type',
  'themes', 'estimated_sessions', 'page_count', 'purchase_links',
  'gm_notes', 'gm_adventure_notes', 'characters',
  'adventure_locations', 'rumours', 'hooks',
]);

const PURCHASE_FORMATS = new Set(['pdf', 'print', 'pdf_and_print', 'digital']);

/**
 * Returns true when a value is a plain (non array, non null) object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Turns a purchase link given as a bare URL into a PurchaseLink object.
 * The old admin app stored links as strings while the public site expected objects.
 */
function normalizePurchaseLink(link: unknown): unknown {
  if (typeof link !== 'string') return link;
  let retailer = 'Unknown';
  try {
    retailer = new URL(link).hostname.replace(/^www\./, '');
  } catch {
    // Not a valid URL; keep the default retailer name.
  }
  const normalized: PurchaseLink = { retailer, url: link, format: 'pdf' };
  return normalized;
}

/**
 * Fixes a rumour where the extractor wrote is_false instead of is_true, and fills in missing notes.
 * One of the example modules has this slip, so LLM output can be expected to have it too.
 */
function normalizeRumour(rumour: unknown): unknown {
  if (!isRecord(rumour)) return rumour;
  const fixed: Record<string, unknown> = { ...rumour };
  if (fixed['is_true'] === undefined && typeof fixed['is_false'] === 'boolean') {
    fixed['is_true'] = !fixed['is_false'];
  }
  delete fixed['is_false'];
  fixed['notes'] ??= '';
  return fixed;
}

/**
 * Fills in missing optional parts of module data and drops server managed fields,
 * so JSON produced by the PDF extraction CLI can be stored without hand editing.
 * It never invents required text such as the module name.
 */
export function normalizeModuleInput(raw: Record<string, unknown>): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!SYSTEM_FIELDS.has(key)) data[key] = value;
  }
  const stringDefaults = [
    'publisher', 'author', 'system', 'summary', 'gm_summary', 'estimated_sessions',
  ];
  for (const key of stringDefaults) {
    if (data[key] === undefined || data[key] === null) data[key] = '';
  }
  data['system_family'] ??= 'Other';
  data['adventure_type'] ??= 'other';
  data['active'] ??= false;
  data['page_count'] ??= 0;
  data['level'] ??= { min: 0, max: 0, display: '' };
  const arrays = [
    'themes', 'purchase_links', 'gm_notes', 'gm_adventure_notes',
    'characters', 'adventure_locations', 'rumours', 'hooks',
  ];
  for (const key of arrays) {
    if (data[key] === undefined || data[key] === null) data[key] = [];
  }
  if (Array.isArray(data['purchase_links'])) {
    data['purchase_links'] = data['purchase_links'].map(normalizePurchaseLink);
  }
  if (Array.isArray(data['rumours'])) {
    data['rumours'] = data['rumours'].map(normalizeRumour);
  }
  if (Array.isArray(data['adventure_locations'])) {
    data['adventure_locations'] = data['adventure_locations'].map((loc) =>
      isRecord(loc) && loc['sub_locations'] === undefined ? { ...loc, sub_locations: [] } : loc,
    );
  }
  return data;
}

/**
 * Checks that a field exists and has the expected type.
 * Returns an error result, or null when the field is fine.
 */
function requireType(
  obj: Record<string, unknown>,
  field: string,
  type: 'string' | 'number' | 'boolean' | 'object',
  prefix?: string,
): ValidationResult | null {
  const path = prefix ? `${prefix}.${field}` : field;
  if (!(field in obj)) {
    return { valid: false, error: `Missing required field: "${path}"` };
  }
  const value = obj[field];
  if (type === 'object' ? !isRecord(value) : typeof value !== type) {
    return { valid: false, error: `"${path}" must be a ${type}` };
  }
  if (type === 'number' && !Number.isFinite(value)) {
    return { valid: false, error: `"${path}" must be a finite number` };
  }
  return null;
}

/**
 * Checks that a field is an array of objects whose listed fields have the given types.
 * Returns an error result, or null when every item is fine.
 */
function requireObjectArray(
  obj: Record<string, unknown>,
  field: string,
  shape: Record<string, 'string' | 'number' | 'boolean'>,
  prefix?: string,
): ValidationResult | null {
  const path = prefix ? `${prefix}.${field}` : field;
  const value = obj[field];
  if (!Array.isArray(value)) {
    return { valid: false, error: `"${path}" must be an array` };
  }
  for (let i = 0; i < value.length; i++) {
    const item: unknown = value[i];
    const itemPath = `${path}[${i}]`;
    if (!isRecord(item)) {
      return { valid: false, error: `${itemPath} must be an object` };
    }
    for (const [key, type] of Object.entries(shape)) {
      const err = requireType(item, key, type, itemPath);
      if (err) return err;
    }
  }
  return null;
}

/**
 * Validates editable module data against the GameModule shape.
 * Server managed fields are ignored. Errors name the failing path, such as "characters[2].role".
 */
export function validateModuleData(data: Record<string, unknown>): ValidationResult {
  for (const key of Object.keys(data)) {
    if (!SYSTEM_FIELDS.has(key) && !ALLOWED_KEYS.has(key)) {
      return { valid: false, error: `Unknown field: "${key}"` };
    }
  }

  for (const field of [
    'module_name', 'publisher', 'author', 'system', 'system_family',
    'summary', 'gm_summary', 'adventure_type', 'estimated_sessions',
  ]) {
    const err = requireType(data, field, 'string');
    if (err) return err;
  }
  if (!(data['module_name'] as string).trim()) {
    return { valid: false, error: '"module_name" must not be empty' };
  }

  const checks: (ValidationResult | null)[] = [
    requireType(data, 'active', 'boolean'),
    requireType(data, 'page_count', 'number'),
    requireType(data, 'level', 'object'),
  ];
  for (const err of checks) if (err) return err;

  const level = data['level'] as Record<string, unknown>;
  for (const [key, type] of [['min', 'number'], ['max', 'number'], ['display', 'string']] as const) {
    const err = requireType(level, key, type, 'level');
    if (err) return err;
  }

  const themes = data['themes'];
  if (!Array.isArray(themes)) return { valid: false, error: '"themes" must be an array' };
  const badTheme = themes.findIndex((t) => typeof t !== 'string');
  if (badTheme >= 0) return { valid: false, error: `"themes[${badTheme}]" must be a string` };

  const arrayChecks: (ValidationResult | null)[] = [
    requireObjectArray(data, 'purchase_links', { retailer: 'string', url: 'string', format: 'string' }),
    requireObjectArray(data, 'gm_notes', { title: 'string', description: 'string' }),
    requireObjectArray(data, 'gm_adventure_notes', { title: 'string', description: 'string' }),
    requireObjectArray(data, 'characters', {
      name: 'string', description: 'string', role: 'string', location: 'string', alignment: 'string',
    }),
    requireObjectArray(data, 'hooks', { title: 'string', description: 'string' }),
    requireObjectArray(data, 'rumours', { text: 'string', is_true: 'boolean', notes: 'string' }),
    requireObjectArray(data, 'adventure_locations', { name: 'string', description: 'string', type: 'string' }),
  ];
  for (const err of arrayChecks) if (err) return err;

  const links = data['purchase_links'] as PurchaseLink[];
  const badLink = links.findIndex((l) => !PURCHASE_FORMATS.has(l.format));
  if (badLink >= 0) {
    return { valid: false, error: `"purchase_links[${badLink}].format" is not a known format` };
  }

  const locations = data['adventure_locations'] as Record<string, unknown>[];
  for (let i = 0; i < locations.length; i++) {
    const err = requireObjectArray(
      locations[i] as Record<string, unknown>,
      'sub_locations',
      { name: 'string', description: 'string' },
      `adventure_locations[${i}]`,
    );
    if (err) return err;
  }

  return { valid: true };
}

/**
 * Copies only the editable fields from validated data, in a stable order.
 */
export function pickModuleInput(data: Record<string, unknown>): ModuleInput {
  const picked: Record<string, unknown> = {};
  for (const key of ALLOWED_KEYS) picked[key] = data[key];
  return picked as unknown as ModuleInput;
}

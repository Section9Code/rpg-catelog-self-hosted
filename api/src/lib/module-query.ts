import type { Filter } from 'mongodb';
import type { ModuleSort, SearchOptions, StoredModuleDoc } from '../services/module-repository.js';

/** Filters a catalog search can apply. Names match the web app's URL query params. */
export interface ModuleFilters {
  search?: string;
  system?: string;
  systemFamily?: string;
  adventureType?: string;
  themes?: string[];
  levelMin?: number;
  levelMax?: number;
  author?: string;
  publisher?: string;
  estimatedSessions?: string;
  /** Admin only: include modules that are not active. */
  includeInactive?: boolean;
  /** Admin only: list only published (true) or only unpublished (false) modules. */
  active?: boolean;
}

/**
 * Escapes a string so it can be used literally inside a regular expression.
 */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Reads a single string query parameter, ignoring arrays and empty values.
 */
function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/**
 * Reads an integer query parameter, ignoring values that are not numbers.
 */
function readInt(value: unknown): number | undefined {
  const text = readString(value);
  if (text === undefined) return undefined;
  const parsed = Number.parseInt(text, 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/**
 * Parses Express query parameters into ModuleFilters.
 * Inactive modules are only included when the caller is an admin and asked for them.
 */
export function parseModuleFilters(query: Record<string, unknown>, admin: boolean): ModuleFilters {
  const themes = readString(query['themes'])
    ?.split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    search: readString(query['search']),
    system: readString(query['system']),
    systemFamily: readString(query['systemFamily']),
    adventureType: readString(query['adventureType']),
    themes: themes?.length ? themes : undefined,
    levelMin: readInt(query['levelMin']),
    levelMax: readInt(query['levelMax']),
    author: readString(query['author']),
    publisher: readString(query['publisher']),
    estimatedSessions: readString(query['estimatedSessions']),
    includeInactive: admin && query['includeInactive'] === 'true',
    active: admin && (query['active'] === 'true' || query['active'] === 'false') ? query['active'] === 'true' : undefined,
  };
}

/**
 * Builds the MongoDB filter for a catalog search.
 * The search text matches anywhere in the name, publisher, author, system or themes, ignoring case.
 * The level filters keep any module whose level range overlaps the requested range.
 */
export function buildModuleFilter(filters: ModuleFilters): Filter<StoredModuleDoc> {
  const filter: Record<string, unknown> = {};
  if (filters.active !== undefined) filter['active'] = filters.active;
  else if (!filters.includeInactive) filter['active'] = true;
  if (filters.search) {
    const pattern = { $regex: escapeRegex(filters.search), $options: 'i' };
    filter['$or'] = ['module_name', 'publisher', 'author', 'system', 'themes'].map((field) => ({
      [field]: pattern,
    }));
  }
  if (filters.system) filter['system'] = filters.system;
  if (filters.systemFamily) filter['system_family'] = filters.systemFamily;
  if (filters.adventureType) filter['adventure_type'] = filters.adventureType;
  if (filters.author) filter['author'] = filters.author;
  if (filters.publisher) filter['publisher'] = filters.publisher;
  if (filters.estimatedSessions) filter['estimated_sessions'] = filters.estimatedSessions;
  if (filters.themes?.length) filter['themes'] = { $in: filters.themes };
  if (filters.levelMin !== undefined) filter['level.max'] = { $gte: filters.levelMin };
  if (filters.levelMax !== undefined) filter['level.min'] = { $lte: filters.levelMax };
  return filter as Filter<StoredModuleDoc>;
}

const SORT_VALUES = new Set<ModuleSort>(['newest', 'oldest', 'name']);

/**
 * Parses the sort, page and pageSize query parameters, ignoring values that are not valid.
 */
export function parseSearchOptions(query: Record<string, unknown>): SearchOptions {
  const sort = readString(query['sort']);
  return {
    sort: sort && SORT_VALUES.has(sort as ModuleSort) ? (sort as ModuleSort) : undefined,
    page: readInt(query['page']),
    pageSize: readInt(query['pageSize']),
  };
}

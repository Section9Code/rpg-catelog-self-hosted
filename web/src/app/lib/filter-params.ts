import { Params } from '@angular/router';
import { ModuleFilters } from '../services/module.service';

/**
 * Reads module filters from URL query params, ignoring empty or broken values.
 */
export function filtersFromParams(params: Params): ModuleFilters {
  const text = (key: string): string | undefined => {
    const value: unknown = params[key];
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
  };
  const int = (key: string): number | undefined => {
    const value = text(key);
    if (value === undefined) return undefined;
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? undefined : n;
  };
  const themes = text('themes')?.split(',').map((t) => t.trim()).filter(Boolean);
  const filters: ModuleFilters = {
    search: text('search'),
    systemFamily: text('systemFamily') as ModuleFilters['systemFamily'],
    system: text('system'),
    adventureType: text('adventureType') as ModuleFilters['adventureType'],
    themes: themes?.length ? themes : undefined,
    levelMin: int('levelMin'),
    levelMax: int('levelMax'),
    author: text('author'),
    publisher: text('publisher'),
    estimatedSessions: text('estimatedSessions'),
  };
  return Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined)) as ModuleFilters;
}

/**
 * Writes module filters as URL query params, leaving out empty values so URLs stay short.
 */
export function filtersToParams(filters: ModuleFilters): Params {
  const params: Params = {};
  for (const [key, value] of Object.entries(filters) as [string, unknown][]) {
    if (value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) params[key] = value.join(',');
    } else {
      params[key] = String(value);
    }
  }
  return params;
}

/**
 * Reads the page number from URL query params, defaulting to 1.
 */
export function pageFromParams(params: Params): number {
  const n = Number.parseInt(String(params['page'] ?? '1'), 10);
  return Number.isNaN(n) || n < 1 ? 1 : n;
}

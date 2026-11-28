import { SiteFilters, StoredModule } from '../models/module.model';

/**
 * Builds a complete module for tests, with any fields overridden.
 */
export function makeModule(overrides: Partial<StoredModule> = {}): StoredModule {
  return {
    id: 'tomb_of_horrors',
    module_name: 'Tomb of Horrors',
    publisher: 'TSR',
    author: 'Gary Gygax',
    system: 'AD&D 1e',
    system_family: 'D&D',
    level: { min: 10, max: 14, display: '10-14' },
    summary: 'A deadly dungeon.',
    gm_summary: 'Acererak waits.',
    adventure_type: 'dungeon_crawl',
    themes: ['undead', 'tomb', 'traps'],
    estimated_sessions: '4+',
    page_count: 48,
    purchase_links: [],
    gm_notes: [],
    gm_adventure_notes: [],
    characters: [],
    adventure_locations: [],
    rumours: [],
    hooks: [],
    active: true,
    created_at: '2026-11-28T10:00:00.000Z',
    updated_at: '2026-11-28T10:00:00.000Z',
    ...overrides,
  };
}

/** Filter values for tests. */
export const SITE_FILTERS: SiteFilters = {
  system: { 'D&D': ['AD&D 1e', 'D&D 5e'], OSR: ['Shadowdark RPG'] },
  themes: ['tomb', 'traps', 'undead'],
  adventure_type: ['dungeon_crawl', 'horror'],
  author: ['Gary Gygax'],
  publisher: ['TSR'],
  estimated_sessions: ['1', '4+'],
  level_min: [1, 10],
  level_max: [5, 14],
  page_count: [48],
};

/**
 * Builds an unsigned token whose payload expires at the given time, for auth tests.
 */
export function fakeToken(exp: number): string {
  const body = btoa(JSON.stringify({ role: 'admin', exp })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${body}.signature`;
}

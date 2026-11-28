import { ImportJob, PipelineStatus } from '../models/import-job.model';
import { LibraryItem } from '../models/library.model';
import { SiteFilters, StoredModule } from '../models/module.model';
import { Source } from '../models/source.model';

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

/**
 * Builds an import job for tests, with any fields overridden.
 */
export function makeJob(overrides: Partial<ImportJob> = {}): ImportJob {
  return {
    id: '0123456789abcdef01234567',
    status: 'quick_filled',
    file_name: 'tomb.pdf',
    library_item_id: 'abcdefabcdefabcdefabcdef',
    module_id: 'tomb_of_horrors',
    page_count: 48,
    attempts: 1,
    created_at: '2026-11-28T10:00:00.000Z',
    updated_at: '2026-11-28T10:05:00.000Z',
    ...overrides,
  };
}

/** A pipeline status with every feature on, for tests. */
export const PIPELINE_STATUS: PipelineStatus = {
  counts: { quick_filled: 2, done: 5, failed: 1 },
  converter: 'docling',
  first_pass: true,
  extract_provider: 'anthropic',
  extract_model: 'claude-opus-5-5',
  batch_interval_minutes: 30,
  max_upload_mb: 500,
};

/**
 * Builds a library item for tests, with any fields overridden.
 */
export function makeLibraryItem(overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: 'abcdefabcdefabcdefabcdef',
    title: 'Core Rules',
    kind: 'rulebook',
    system: 'D&D 5e',
    page_count: 320,
    file_name: 'core.pdf',
    mime_type: 'application/pdf',
    size_bytes: 25 * 1024 * 1024,
    locations: [{ source_id: '111111111111111111111111', folder: 'Rules', name: 'core.pdf' }],
    created_at: '2026-11-28T10:00:00.000Z',
    ...overrides,
  };
}

/**
 * Builds a library source for tests, with any fields overridden.
 */
export function makeSource(overrides: Partial<Source> = {}): Source {
  return {
    id: '111111111111111111111111',
    type: 'drive',
    name: 'My Drive',
    enabled: true,
    settings: { folder: 'https://drive.google.com/drive/folders/abcdefghijkl' },
    last_sync_at: '2026-11-28T10:00:00.000Z',
    last_sync_status: 'ok',
    last_sync_summary: { seen: 10, unchanged: 7, added: 2, linked: 1, updated: 0, missing: 0, skipped: 0, errors: 0 },
    created_at: '2026-11-28T09:00:00.000Z',
    updated_at: '2026-11-28T09:00:00.000Z',
    ...overrides,
  };
}

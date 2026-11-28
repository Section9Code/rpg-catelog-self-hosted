export interface PurchaseLink {
  retailer: string;
  url: string;
  format: 'pdf' | 'print' | 'pdf_and_print' | 'digital';
}

export interface GmNote {
  title: string;
  description: string;
}

export interface ModuleCharacter {
  name: string;
  description: string;
  role:
    | 'villain'
    | 'ally'
    | 'neutral'
    | 'quest_giver'
    | 'boss'
    | 'minion'
    | 'rival'
    | 'victim'
    | 'mysterious';
  location: string;
  alignment:
    | 'lawful_good'
    | 'neutral_good'
    | 'chaotic_good'
    | 'lawful_neutral'
    | 'neutral'
    | 'chaotic_neutral'
    | 'lawful_evil'
    | 'neutral_evil'
    | 'chaotic_evil'
    | 'unknown';
}

export interface SubLocation {
  name: string;
  description: string;
}

export interface AdventureLocation {
  name: string;
  description: string;
  type:
    | 'dungeon'
    | 'town'
    | 'wilderness'
    | 'building'
    | 'cave'
    | 'ruins'
    | 'temple'
    | 'castle'
    | 'underground'
    | 'planar'
    | 'other';
  sub_locations: SubLocation[];
}

export interface Rumour {
  text: string;
  is_true: boolean;
  notes: string;
}

export interface Hook {
  title: string;
  description: string;
}

export interface LevelRange {
  min: number;
  max: number;
  display: string;
}

export type AdventureType =
  | 'dungeon_crawl'
  | 'city_adventure'
  | 'wilderness_exploration'
  | 'monster_hunt'
  | 'mystery'
  | 'political_intrigue'
  | 'horror'
  | 'heist'
  | 'sandbox'
  | 'hex_crawl'
  | 'other';

export type SystemFamily =
  | 'D&D'
  | 'OSR'
  | 'Pathfinder'
  | 'CoC'
  | 'Sci-Fi'
  | 'Universal'
  | 'Other';

export interface GameModule {
  id: string;
  module_name: string;
  cover_image?: string;
  cover_image_thumb?: string;
  publisher: string;
  author: string;
  system: string;
  system_family: SystemFamily;
  level: LevelRange;
  summary: string;
  gm_summary: string;
  adventure_type: AdventureType;
  themes: string[];
  estimated_sessions: string;
  page_count: number;
  purchase_links: PurchaseLink[];
  gm_notes: GmNote[];
  gm_adventure_notes: GmNote[];
  characters: ModuleCharacter[];
  adventure_locations: AdventureLocation[];
  rumours: Rumour[];
  hooks: Hook[];
}

/**
 * Site filters available for filtering modules in the library.
 * It is computed live from the active modules in the database.
 */
export interface SiteFilters {
  /** System family and system names tree. Keys are families, values are systems under each. */
  system: Record<string, string[]>;
  /** Available themes for filtering */
  themes: string[];
  /** Available adventure types for filtering */
  adventure_type: string[];
  /** Available authors for filtering */
  author: string[];
  /** Available publishers for filtering */
  publisher: string[];
  /** Available estimated session counts for filtering */
  estimated_sessions: string[];
  /** Available minimum levels for filtering */
  level_min: number[];
  /** Available maximum levels for filtering */
  level_max: number[];
  /** Available page counts for filtering */
  page_count: number[];
}

/**
 * A module as the API returns it. Dates arrive as ISO strings.
 * Adds the system-managed fields that the admin editor uses on top of GameModule.
 */
export interface StoredModule extends GameModule {
  /** Whether the module shows up in the public catalog. */
  active: boolean;
  /** When the module was first added to the catalog. */
  created_at: string;
  /** When the module was last changed. */
  updated_at: string;
  /** The library item (file) this module was extracted from, when there is one. */
  library_item_id?: string;
  /** quick while only the first pass has run, complete once full extraction has merged. */
  fill_status?: FillStatus;
  /** Where each field's current value came from. */
  field_sources?: Partial<Record<string, FieldSource>>;
  /** Fields changed by hand. Extraction runs never overwrite these. */
  edited_fields?: string[];
}

/** How far automatic filling of a module has got. */
export type FillStatus = 'quick' | 'complete';

/** Where a field's value came from. */
export type FieldSource = 'pdf' | 'jev' | 'extract' | 'llm' | 'manual';

/** Site wide totals shown on the home page. */
export interface SiteSummary {
  modules: number;
  characters: number;
  hooks: number;
  rumours: number;
}

/** One page of module search results from GET /api/modules. */
export interface ModuleSearchResult {
  items: StoredModule[];
  total: number;
  page: number;
  pageSize: number;
}

import { SystemFamily } from './module.model';

/** What kind of file a library item is. Only adventure modules get a full module record. */
export type LibraryKind = 'adventure_module' | 'rulebook' | 'supplement' | 'setting' | 'map' | 'handout_or_sheet' | 'other';

/** Every kind, in the order the filters show them. */
export const LIBRARY_KINDS: readonly LibraryKind[] = [
  'adventure_module',
  'rulebook',
  'supplement',
  'setting',
  'map',
  'handout_or_sheet',
  'other',
];

/** One place a file was found. Visitors see only source_id, folder and name. */
export interface LibraryLocation {
  source_id: string;
  folder: string;
  name: string;
  key?: string;
  size?: number;
  modified_time?: string;
  seen_at?: string;
  missing?: boolean;
}

/** One file in the library. Admin only fields are optional. */
export interface LibraryItem {
  id: string;
  title: string;
  kind: LibraryKind;
  system_family?: SystemFamily;
  system?: string;
  publisher?: string;
  author?: string;
  page_count?: number;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  cover_image?: string;
  cover_image_thumb?: string;
  module_id?: string;
  locations: LibraryLocation[];
  created_at: string;
  kind_uncertain?: boolean;
  missing?: boolean;
  merged_into?: string;
  possible_duplicate_of?: string;
  duplicate_checked?: boolean;
  edited_fields?: string[];
  has_text?: boolean;
  /** Admin item page only: the item this one may duplicate. */
  duplicate_of?: LibraryItem;
}

/** A page of library items. */
export interface LibraryList {
  items: LibraryItem[];
  total: number;
}

/** Filter values in use across the library. */
export interface LibraryFacets {
  systems: string[];
  folders: { source_id: string; folder: string }[];
}

/** Filters for the library list. */
export interface LibraryQuery {
  search?: string;
  kind?: LibraryKind | '';
  system?: string;
  source?: string;
  folder?: string;
  /** Admin only: search the books' text too. */
  text?: boolean;
  /** Admin only: only possible duplicates. */
  duplicates?: boolean;
  offset?: number;
  limit?: number;
}

/** Fields an admin can edit on a library item. */
export interface LibraryItemEdit {
  title: string;
  kind: LibraryKind;
  system: string;
  publisher: string;
  author: string;
}

/** Short lived links to open an item's file and text, from GET /api/library/:id/link. */
export interface FileLink {
  file_url: string;
  download_url: string;
  text_download_url: string | null;
  /** Token for the text route. */
  text_token: string;
  mime_type: string;
  file_name: string;
  has_text: boolean;
  text_length: number;
}

/** One slice of an item's text. */
export interface TextSlice {
  id: string;
  title: string;
  offset: number;
  length: number;
  total: number;
  text: string;
}

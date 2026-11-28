import type { FieldSource, SystemFamily } from './module.model.js';

/** What kind of file a library item is. Only adventure_module goes on to full extraction. */
export type LibraryKind =
  | 'adventure_module'
  | 'rulebook'
  | 'supplement'
  | 'setting'
  | 'map'
  | 'handout_or_sheet'
  | 'other';

/** Every kind, in the order shown to Jev and in the web app. */
export const LIBRARY_KINDS: readonly LibraryKind[] = [
  'adventure_module',
  'rulebook',
  'supplement',
  'setting',
  'map',
  'handout_or_sheet',
  'other',
];

/**
 * One unique file in the library, whatever its kind. A module points back to it with library_item_id.
 * The markdown is kept here for every text file, not only modules.
 */
export interface LibraryItemDoc {
  _id: string;
  title: string;
  kind: LibraryKind;
  kind_probability?: number;
  kind_uncertain?: boolean;
  system_family?: SystemFamily;
  system?: string;
  publisher?: string;
  author?: string;
  page_count?: number;
  /** The title in the PDF's metadata, used when the first pass finds none. */
  pdf_title?: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  /** Path of the stored copy, relative to the data folder. */
  file_path: string;
  cover_image?: string;
  cover_image_thumb?: string;
  source_markdown?: string;
  module_id?: string;
  field_sources?: Partial<Record<string, FieldSource>>;
  edited_fields?: string[];
  created_at: Date;
  updated_at: Date;
}

/** Where an import job has got to. The record is public from quick_filled onwards. */
export type JobStatus =
  | 'uploaded'
  | 'converting'
  | 'converted'
  | 'quick_filled'
  | 'extracting'
  | 'done'
  | 'failed';

/** Token counts for one model call, as the provider reports them. */
export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  /** Cost in US dollars, when the provider reports it (OpenRouter does). */
  cost?: number;
}

/** One file going through the import pipeline. */
export interface ImportJobDoc {
  _id: string;
  status: JobStatus;
  file_name: string;
  library_item_id: string;
  module_id?: string;
  page_count?: number;
  /** Provider and model of the full extraction, once sent. */
  provider?: string;
  model?: string;
  batch_id?: string;
  /** How the last full extraction was sent. */
  mode?: 'batch' | 'single';
  /** Usage of the first pass calls on OpenRouter. */
  quick_usage?: TokenUsage;
  /** Usage of the full extraction. */
  usage?: TokenUsage;
  error?: string;
  /** Status the job failed in, so a retry knows where to restart. */
  failed_at?: JobStatus;
  attempts: number;
  created_at: Date;
  updated_at: Date;
}

/** An import job as the API returns it. */
export type ApiImportJob = Omit<ImportJobDoc, '_id'> & { id: string };

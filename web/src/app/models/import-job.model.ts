import { FieldSource, SystemFamily } from './module.model';

/** Where an import job has got to. The record is public from quick_filled onwards. */
export type JobStatus = 'uploaded' | 'converting' | 'converted' | 'quick_filled' | 'extracting' | 'done' | 'failed';

/** What kind of file a library item is. */
export type LibraryKind =
  | 'adventure_module'
  | 'rulebook'
  | 'supplement'
  | 'setting'
  | 'map'
  | 'handout_or_sheet'
  | 'other';

/** Token counts and cost of one model call. */
export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  cost?: number;
}

/** One file going through the import pipeline. Dates are ISO strings. */
export interface ImportJob {
  id: string;
  status: JobStatus;
  file_name: string;
  library_item_id: string;
  module_id?: string;
  page_count?: number;
  provider?: string;
  model?: string;
  batch_id?: string;
  mode?: 'batch' | 'single';
  quick_usage?: TokenUsage;
  usage?: TokenUsage;
  error?: string;
  failed_at?: JobStatus;
  attempts: number;
  created_at: string;
  updated_at: string;
}

/** One unique file in the library. */
export interface LibraryItem {
  id: string;
  title: string;
  kind: LibraryKind;
  kind_probability?: number;
  kind_uncertain?: boolean;
  system_family?: SystemFamily;
  system?: string;
  publisher?: string;
  author?: string;
  page_count?: number;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  cover_image?: string;
  cover_image_thumb?: string;
  module_id?: string;
  field_sources?: Partial<Record<string, FieldSource>>;
  created_at: string;
  updated_at: string;
}

/** A job with its library item and the start of its markdown. */
export interface ImportJobDetail {
  job: ImportJob;
  item: LibraryItem | null;
  markdown_length: number;
  markdown_preview: string;
}

/** How the pipeline is set up, and how many jobs are in each status. */
export interface PipelineStatus {
  counts: Partial<Record<JobStatus, number>>;
  converter: 'docling' | 'mupdf';
  first_pass: boolean;
  extract_provider: 'anthropic' | 'openrouter' | 'none';
  extract_model: string | null;
  batch_interval_minutes: number;
  max_upload_mb: number;
}

/** What happened to one uploaded file. */
export interface UploadOutcome {
  file_name: string;
  job?: ImportJob;
  library_item_id: string;
  duplicate: boolean;
}

/** The reply to a PDF upload. */
export interface UploadResponse {
  results: UploadOutcome[];
  errors: { file_name: string; error: string }[];
}

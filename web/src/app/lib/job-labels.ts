import { ImportJob, JobStatus, LibraryKind } from '../models/import-job.model';
import { FieldSource } from '../models/module.model';

const STATUS_LABELS: Record<JobStatus, string> = {
  uploaded: 'Waiting to convert',
  converting: 'Converting',
  converted: 'Converted',
  quick_filled: 'Live, waiting for batch',
  extracting: 'Extracting',
  done: 'Done',
  failed: 'Failed',
};

const KIND_LABELS: Record<LibraryKind, string> = {
  adventure_module: 'Adventure module',
  rulebook: 'Rulebook',
  supplement: 'Supplement',
  setting: 'Setting',
  map: 'Map',
  handout_or_sheet: 'Handout or sheet',
  other: 'Other',
};

const SOURCE_LABELS: Record<FieldSource, string> = {
  pdf: 'From PDF',
  jev: 'First pass',
  extract: 'First pass',
  llm: 'LLM',
  manual: 'You',
};

/** Statuses a job stays in only briefly, while the pipeline works on it. */
export const ACTIVE_STATUSES: readonly JobStatus[] = ['uploaded', 'converting', 'converted', 'extracting'];

/**
 * Returns the words shown for a job status.
 */
export function jobStatusLabel(status: JobStatus): string {
  return STATUS_LABELS[status] ?? status;
}

/**
 * Returns the words shown for a library item's kind.
 */
export function kindLabel(kind: LibraryKind): string {
  return KIND_LABELS[kind] ?? kind;
}

/**
 * Returns the words shown for where a field's value came from.
 */
export function sourceLabel(source: FieldSource | undefined): string {
  return source ? (SOURCE_LABELS[source] ?? source) : 'Not set';
}

/**
 * Adds up the known cost of a job's first pass and full extraction, in US dollars.
 * Returns null when neither has a known cost.
 */
export function jobCost(job: Pick<ImportJob, 'quick_usage' | 'usage'>): number | null {
  const parts = [job.quick_usage?.cost, job.usage?.cost].filter((c): c is number => typeof c === 'number');
  return parts.length ? parts.reduce((a, b) => a + b, 0) : null;
}

/**
 * Formats a cost in US dollars, with more decimals for small amounts.
 */
export function formatCost(cost: number | null): string {
  if (cost === null) return '-';
  if (cost === 0) return '$0';
  return cost < 0.01 ? `$${cost.toFixed(4)}` : `$${cost.toFixed(2)}`;
}

/**
 * Formats a file size in bytes as KB or MB.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

import { LibraryKind } from '../models/library.model';
import { SourceType } from '../models/source.model';

/** Words for each library kind. */
export const KIND_LABELS: Record<LibraryKind, string> = {
  adventure_module: 'Adventure',
  rulebook: 'Rulebook',
  supplement: 'Supplement',
  setting: 'Setting',
  map: 'Map',
  handout_or_sheet: 'Handout or sheet',
  other: 'Other',
};

/** Words for each source type. */
export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  drive: 'Google Drive',
  sftp: 'SFTP server',
  local: 'Local folder',
};

/**
 * Formats a file size in bytes as KB, MB or GB.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/**
 * Builds a Google Drive link for a Drive file id.
 */
export function driveFileUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

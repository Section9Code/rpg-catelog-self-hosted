/**
 * Formats an enum style value such as dungeon_crawl for display: underscores become spaces
 * and each word starts with a capital letter.
 */
export function formatLabel(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Shown when a module has no cover, or its cover fails to load. */
export const PLACEHOLDER_COVER = '/images/placeholder-cover.svg';

/**
 * Turns a stored file path such as images/x/x_thumb.webp into the URL the API serves it at.
 * Returns the placeholder cover when there is no path.
 */
export function imageUrl(path: string | null | undefined): string {
  if (!path) return PLACEHOLDER_COVER;
  if (/^https?:\/\//.test(path) || path.startsWith('/')) return path;
  return `/files/${path.split('/').map(encodeURIComponent).join('/')}`;
}

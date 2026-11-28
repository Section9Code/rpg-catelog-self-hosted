/**
 * Generates a URL safe module id from a module name.
 * Matches the id format used by the original Firebase apps, so links stay the same.
 */
export function generateModuleId(moduleName: string): string {
  return moduleName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '_');
}

/**
 * Returns true when a string has the shape of a module id: lowercase letters, digits and underscores only.
 */
export function isValidModuleId(id: string): boolean {
  return /^[a-z0-9_]+$/.test(id);
}

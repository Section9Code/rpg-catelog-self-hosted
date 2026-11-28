import { importFolder } from '../services/folder-import.js';
import { reportOutcomes, runScript } from './cli.js';

/**
 * Bulk imports the extraction CLI's output folders as inactive modules.
 * Usage: npm run import -- /import
 */
const folder = process.argv[2];
if (!folder) {
  console.error('Usage: npm run import -- <folder>');
  process.exit(2);
}
await runScript(async ({ repo, files }) => {
  reportOutcomes(await importFolder(repo, files, folder));
});

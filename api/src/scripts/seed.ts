import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importFolder } from '../services/folder-import.js';
import { reportOutcomes, runScript } from './cli.js';

/**
 * Loads the example modules in seed/ when the catalog is empty, so a fresh install has something to show.
 * Seeded modules are inactive; publish them from the admin area. Usage: npm run seed [-- <folder>]
 */
const defaultSeedDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed');
const folder = process.argv[2] ?? defaultSeedDir;
await runScript(async ({ repo, files }) => {
  if ((await repo.count()) > 0) {
    console.log('Catalog already has modules, nothing to seed');
    return;
  }
  reportOutcomes(await importFolder(repo, files, folder));
});

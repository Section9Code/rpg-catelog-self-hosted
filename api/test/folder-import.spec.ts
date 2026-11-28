import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileStore } from '../src/lib/files.js';
import { findModuleSources, importFolder } from '../src/services/folder-import.js';
import { ModuleRepository } from '../src/services/module-repository.js';
import { SEED_DIR, createTestEnv, makePng, minimalModule, type TestEnv } from './helpers.js';

let env: TestEnv;
let folder: string;

beforeAll(async () => {
  env = await createTestEnv();
  folder = await mkdtemp(path.join(os.tmpdir(), 'rpg-import-'));
  // The CLI layout: one folder per module with name.json and name.png.
  await mkdir(path.join(folder, 'Cli Module'));
  await writeFile(path.join(folder, 'Cli Module', 'Cli Module.json'), JSON.stringify(minimalModule('Cli Module')));
  await writeFile(path.join(folder, 'Cli Module', 'Cli Module.png'), await makePng());
  await writeFile(path.join(folder, 'broken.json'), '{nope');
  await cp(SEED_DIR, path.join(folder, 'seed'), { recursive: true });
});
afterAll(async () => {
  await env.cleanup();
  await rm(folder, { recursive: true, force: true });
});

describe('findModuleSources', () => {
  it('finds top level JSON and JSON inside subfolders, with covers', async () => {
    const sources = await findModuleSources(folder);
    expect(sources).toHaveLength(5);
    expect(sources.find((s) => s.jsonPath.endsWith('Cli Module.json'))?.coverPath).toMatch(/Cli Module\.png$/);
  });
});

describe('importFolder', () => {
  it('imports good files, reports bad ones and skips existing modules on a second run', async () => {
    const repo = new ModuleRepository(env.db);
    const files = new FileStore(env.dataDir);
    const first = await importFolder(repo, files, folder);
    expect(first.filter((o) => o.status === 'imported')).toHaveLength(4);
    expect(first.find((o) => o.file === 'broken.json')?.status).toBe('failed');

    const cli = await repo.get('cli_module', true);
    expect(cli).toMatchObject({ active: false, cover_image: 'images/cli_module/cli_module.png' });

    const second = await importFolder(repo, files, folder);
    expect(second.filter((o) => o.status === 'skipped')).toHaveLength(4);
    expect(await repo.count()).toBe(4);
  });
});

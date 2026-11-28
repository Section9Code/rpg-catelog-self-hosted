import { describe, expect, it } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, loadPipelineConfig, readSecret } from '../src/config.js';

describe('loadConfig', () => {
  it('refuses to start without an admin password', () => {
    expect(() => loadConfig({})).toThrow(/ADMIN_PASSWORD/);
  });

  it('fills in defaults', () => {
    const config = loadConfig({ ADMIN_PASSWORD: 'pw' });
    expect(config).toMatchObject({ port: 3000, dbName: 'rpg_catalog', dataDir: './data', tokenTtlHours: 168 });
    expect(config.tokenSecret).toBe('pw');
  });

  it('reads values from the environment', () => {
    const config = loadConfig({ ADMIN_PASSWORD: 'pw', TOKEN_SECRET: 's', PORT: '4000', MONGO_DB: 'x' });
    expect(config).toMatchObject({ port: 4000, tokenSecret: 's', dbName: 'x' });
  });
});

describe('loadPipelineConfig', () => {
  it('has safe defaults with no keys', () => {
    const p = loadPipelineConfig({});
    expect(p).toMatchObject({
      enabled: true,
      converter: 'docling',
      doclingUrl: 'http://docling:5001',
      extractProvider: 'none',
      extractModel: 'claude-opus-5-5',
      extractEffort: 'high',
      batchIntervalMinutes: 30,
      quickDecisionModel: 'typesafe/jev-1.14',
      quickMinConfidence: 0.6,
      moduleMinProbability: 0.7,
    });
  });

  it('picks the provider from the key, reads keys from files and rejects typos', async () => {
    expect(loadPipelineConfig({ ANTHROPIC_API_KEY: 'a' }).extractProvider).toBe('anthropic');
    expect(loadPipelineConfig({ OPENROUTER_API_KEY: 'o' })).toMatchObject({ extractProvider: 'openrouter', extractModel: 'anthropic/claude-opus-5.5' });
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cfg-'));
    await writeFile(path.join(dir, 'key'), 'from-file\n');
    expect(readSecret({ ANTHROPIC_API_KEY_FILE: path.join(dir, 'key') }, 'ANTHROPIC_API_KEY')).toBe('from-file');
    expect(() => readSecret({ X_FILE: path.join(dir, 'missing') }, 'X')).toThrow(/cannot be read/);
    expect(() => loadPipelineConfig({ EXTRACT_EFFORT: 'huge' })).toThrow(/EXTRACT_EFFORT/);
    expect(() => loadPipelineConfig({ BATCH_INTERVAL_MINUTES: 'soon' })).toThrow(/number/);
    expect(loadPipelineConfig({ DOCLING_URL: 'http://x:1/' }).doclingUrl).toBe('http://x:1');
  });
});

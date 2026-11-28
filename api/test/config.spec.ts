import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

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

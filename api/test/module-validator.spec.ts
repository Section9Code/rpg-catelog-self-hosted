import { describe, expect, it } from 'vitest';
import { normalizeModuleInput, pickModuleInput, validateModuleData } from '../src/lib/module-validator.js';
import { minimalModule, readSeed } from './helpers.js';

describe('normalizeModuleInput', () => {
  it('fills in missing arrays and defaults', () => {
    const data = normalizeModuleInput({ module_name: 'X' });
    expect(data).toMatchObject({ publisher: '', system_family: 'Other', adventure_type: 'other', active: false, themes: [], hooks: [] });
  });

  it('turns bare purchase link URLs into objects', () => {
    const data = normalizeModuleInput({ purchase_links: ['https://www.drivethrurpg.com/x', 'not a url'] });
    expect(data['purchase_links']).toEqual([
      { retailer: 'drivethrurpg.com', url: 'https://www.drivethrurpg.com/x', format: 'pdf' },
      { retailer: 'Unknown', url: 'not a url', format: 'pdf' },
    ]);
  });

  it('adds empty sub_locations', () => {
    const data = normalizeModuleInput({ adventure_locations: [{ name: 'a', description: 'b', type: 'cave' }] });
    expect(data['adventure_locations']).toEqual([{ name: 'a', description: 'b', type: 'cave', sub_locations: [] }]);
  });

  it('fixes rumours written with is_false', () => {
    const data = normalizeModuleInput({ rumours: [{ text: 't', is_false: true }] });
    expect(data['rumours']).toEqual([{ text: 't', is_true: false, notes: '' }]);
  });

  it('drops server managed fields', () => {
    const data = normalizeModuleInput({ id: 'x', _id: 'x', created_at: 1, cover_image: 'a', edited_fields: ['x'] });
    for (const key of ['id', '_id', 'created_at', 'cover_image', 'edited_fields']) expect(data).not.toHaveProperty(key);
  });
});

describe('validateModuleData', () => {
  it('accepts every seed module after normalising', async () => {
    for (const name of ['Trial of the Slime Lord', 'Lair of the Forgotten Queen', 'The Wavestone Monolith']) {
      expect(validateModuleData(normalizeModuleInput(await readSeed(name)))).toEqual({ valid: true });
    }
  });

  it('rejects unknown fields', () => {
    const result = validateModuleData(normalizeModuleInput(minimalModule('X', { colour: 'red' })));
    expect(result).toEqual({ valid: false, error: 'Unknown field: "colour"' });
  });

  it('rejects an empty name', () => {
    expect(validateModuleData(normalizeModuleInput(minimalModule('  ')))).toMatchObject({ valid: false });
  });

  it('names the failing path inside arrays', () => {
    const data = normalizeModuleInput(
      minimalModule('X', {
        characters: [
          { name: 'a', description: 'b', role: 'ally', location: 'c', alignment: 'neutral' },
          { name: 'a', description: 'b', role: 7, location: 'c', alignment: 'neutral' },
        ],
      }),
    );
    expect(validateModuleData(data)).toEqual({ valid: false, error: '"characters[1].role" must be a string' });
  });

  it('checks sub locations', () => {
    const data = normalizeModuleInput(
      minimalModule('X', { adventure_locations: [{ name: 'a', description: 'b', type: 'cave', sub_locations: [{ name: 1 }] }] }),
    );
    expect(validateModuleData(data)).toMatchObject({ valid: false, error: expect.stringContaining('adventure_locations[0].sub_locations[0]') });
  });

  it('rejects an unknown purchase format', () => {
    const data = normalizeModuleInput(minimalModule('X', { purchase_links: [{ retailer: 'a', url: 'b', format: 'vhs' }] }));
    expect(validateModuleData(data)).toMatchObject({ valid: false });
  });

  it('rejects a non finite page count', () => {
    const data = normalizeModuleInput(minimalModule('X', { page_count: Number.NaN }));
    expect(validateModuleData(data)).toMatchObject({ valid: false });
  });
});

describe('pickModuleInput', () => {
  it('keeps only editable fields', () => {
    const picked = pickModuleInput({ ...normalizeModuleInput(minimalModule('X')), extra: 1 });
    expect(picked).not.toHaveProperty('extra');
    expect(picked.module_name).toBe('X');
  });
});

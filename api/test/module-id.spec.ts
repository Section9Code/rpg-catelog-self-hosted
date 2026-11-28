import { describe, expect, it } from 'vitest';
import { generateModuleId, isValidModuleId } from '../src/lib/module-id.js';

describe('generateModuleId', () => {
  it('lowercases, strips punctuation and joins words with underscores', () => {
    expect(generateModuleId('Trial of the Slime Lord!')).toBe('trial_of_the_slime_lord');
  });

  it('collapses repeated spaces and trims the ends', () => {
    expect(generateModuleId('  The   Wavestone: Monolith ')).toBe('the_wavestone_monolith');
  });

  it('drops accents and other non ascii characters like the original apps did', () => {
    expect(generateModuleId('Café Noir')).toBe('caf_noir');
  });
});

describe('isValidModuleId', () => {
  it('accepts generated ids', () => {
    expect(isValidModuleId('lair_of_the_forgotten_queen_2')).toBe(true);
  });

  it('rejects path traversal and other characters', () => {
    for (const bad of ['../etc', 'a/b', '', 'UPPER', 'a.b']) expect(isValidModuleId(bad)).toBe(false);
  });
});

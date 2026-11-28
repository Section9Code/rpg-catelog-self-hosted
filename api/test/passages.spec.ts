import { describe, expect, it } from 'vitest';
import { findPassages, searchWords } from '../src/lib/passages.js';

describe('passages', () => {
  it('picks the words worth searching for', () => {
    expect(searchWords('The lich of the TOMB, a lich')).toEqual(['the', 'lich', 'tomb']);
  });

  it('finds the phrase first, then words, without overlapping passages', () => {
    const text = `${'x'.repeat(1000)} the Lich King waits ${'y'.repeat(1000)} a lich ${'z'.repeat(1000)} king`;
    const found = findPassages(text, 'lich king', 3, 100);
    expect(found[0]!.text).toContain('Lich King');
    expect(found[0]!.offset).toBe(1005 - 33);
    expect(found.map((p) => p.text).join('|')).toContain('a lich');
    for (let i = 1; i < found.length; i++) expect(found[i]!.offset).toBeGreaterThanOrEqual(found[i - 1]!.offset + 100);
    expect(findPassages('nothing here', 'dragon')).toEqual([]);
  });
});

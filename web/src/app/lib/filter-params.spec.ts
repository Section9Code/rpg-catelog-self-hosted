import { filtersFromParams, filtersToParams, pageFromParams } from './filter-params';

describe('filter params', () => {
  it('reads filters from the URL', () => {
    expect(filtersFromParams({ search: ' tomb ', themes: 'undead, traps', levelMin: '3', levelMax: 'x', system: '' })).toEqual({
      search: 'tomb',
      themes: ['undead', 'traps'],
      levelMin: 3,
    });
  });

  it('writes filters back without empty values', () => {
    expect(filtersToParams({ search: 'tomb', themes: ['a', 'b'], levelMin: 0, system: '' })).toEqual({
      search: 'tomb',
      themes: 'a,b',
      levelMin: '0',
    });
  });

  it('round trips', () => {
    const filters = { systemFamily: 'OSR' as const, themes: ['ooze'], levelMax: 5 };
    expect(filtersFromParams(filtersToParams(filters))).toEqual(filters);
  });

  it('reads the page, defaulting to 1', () => {
    expect(pageFromParams({ page: '3' })).toBe(3);
    expect(pageFromParams({ page: '-1' })).toBe(1);
    expect(pageFromParams({})).toBe(1);
  });
});

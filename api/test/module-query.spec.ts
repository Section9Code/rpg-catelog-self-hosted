import { describe, expect, it } from 'vitest';
import { buildModuleFilter, escapeRegex, parseModuleFilters, parseSearchOptions } from '../src/lib/module-query.js';

describe('parseModuleFilters', () => {
  it('reads the web app query params', () => {
    const filters = parseModuleFilters(
      { search: ' slime ', themes: 'undead, ooze,', levelMin: '2', levelMax: 'x', systemFamily: 'OSR' },
      false,
    );
    expect(filters).toMatchObject({ search: 'slime', themes: ['undead', 'ooze'], levelMin: 2, systemFamily: 'OSR' });
    expect(filters.levelMax).toBeUndefined();
  });

  it('only lets admins include inactive modules', () => {
    expect(parseModuleFilters({ includeInactive: 'true' }, false).includeInactive).toBe(false);
    expect(parseModuleFilters({ includeInactive: 'true' }, true).includeInactive).toBe(true);
  });

  it('lets admins list only unpublished modules', () => {
    expect(parseModuleFilters({ active: 'false' }, true).active).toBe(false);
    expect(parseModuleFilters({ active: 'false' }, false).active).toBeUndefined();
    expect(buildModuleFilter({ active: false })).toEqual({ active: false });
  });

  it('ignores repeated params given as arrays', () => {
    expect(parseModuleFilters({ system: ['a', 'b'] }, false).system).toBeUndefined();
  });
});

describe('buildModuleFilter', () => {
  it('limits to active modules by default', () => {
    expect(buildModuleFilter({})).toEqual({ active: true });
  });

  it('builds the level overlap filter', () => {
    expect(buildModuleFilter({ levelMin: 3, levelMax: 5, includeInactive: true })).toEqual({
      'level.max': { $gte: 3 },
      'level.min': { $lte: 5 },
    });
  });

  it('escapes search text so it is matched literally', () => {
    const filter = buildModuleFilter({ search: 'a.b(' }) as Record<string, unknown>;
    const or = filter['$or'] as Record<string, { $regex: string }>[];
    expect(or).toHaveLength(5);
    expect(or[0]?.['module_name']?.$regex).toBe('a\\.b\\(');
  });

  it('matches any of the given themes', () => {
    expect(buildModuleFilter({ themes: ['a', 'b'] })).toMatchObject({ themes: { $in: ['a', 'b'] } });
  });
});

describe('escapeRegex', () => {
  it('escapes every regex special character', () => {
    expect(escapeRegex('.*+?^${}()|[]\\')).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
  });
});

describe('parseSearchOptions', () => {
  it('reads sort and paging', () => {
    expect(parseSearchOptions({ sort: 'name', page: '2', pageSize: '10' })).toEqual({ sort: 'name', page: 2, pageSize: 10 });
  });

  it('drops an unknown sort', () => {
    expect(parseSearchOptions({ sort: 'random' }).sort).toBeUndefined();
  });
});

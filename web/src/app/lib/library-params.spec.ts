import { libraryQueryFromParams, libraryQueryToParams } from './library-params';

describe('library params', () => {
  it('reads known filters and drops bad ones', () => {
    expect(libraryQueryFromParams({ search: 'tomb', kind: 'spaceship', system: '', source: 's', folder: 'Rules', text: 'true' })).toEqual({
      search: 'tomb',
      source: 's',
      folder: 'Rules',
      text: true,
    });
    expect(libraryQueryFromParams({ kind: 'map', folder: 'no source', duplicates: 'true' })).toEqual({ kind: 'map', duplicates: true });
  });

  it('round trips through params', () => {
    const query = { search: 'x', kind: 'rulebook' as const, source: 's', folder: 'f', duplicates: true };
    expect(libraryQueryFromParams(libraryQueryToParams(query))).toEqual(query);
    expect(libraryQueryToParams({})).toEqual({});
  });
});

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LibraryService } from './library.service';

describe('LibraryService', () => {
  let service: LibraryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LibraryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists items with only the filters that are set', () => {
    service.list({ search: 'tomb', kind: 'map', system: '', text: true, duplicates: true, offset: 60, limit: 30 }).subscribe();
    const req = http.expectOne((r) => r.url === '/api/library');
    expect(req.request.params.keys().sort()).toEqual(['duplicates', 'kind', 'limit', 'offset', 'search', 'text']);
    expect(req.request.params.get('kind')).toBe('map');
    req.flush({ items: [], total: 0 });
    service.list().subscribe();
    expect(http.expectOne('/api/library').request.params.keys()).toEqual([]);
  });

  it('reads facets and one item, and runs the admin actions', () => {
    service.facets().subscribe();
    http.expectOne('/api/library/facets').flush({ systems: [], folders: [] });
    service.get('abc').subscribe();
    http.expectOne('/api/library/abc').flush({});
    service.update('abc', { title: 'T' }).subscribe();
    expect(http.expectOne({ method: 'PUT', url: '/api/library/abc' }).request.body).toEqual({ title: 'T' });
    service.treatAsModule('abc').subscribe();
    http.expectOne({ method: 'POST', url: '/api/library/abc/treat-as-module' }).flush({ module_id: 'm' });
    service.merge('abc', 'def').subscribe();
    expect(http.expectOne({ method: 'POST', url: '/api/library/abc/merge' }).request.body).toEqual({ into: 'def' });
    service.keepBoth('abc').subscribe();
    http.expectOne({ method: 'POST', url: '/api/library/abc/keep-both' }).flush({});
  });

  it('gets file links and text slices', () => {
    service.link('abc').subscribe();
    http.expectOne('/api/library/abc/link').flush({});
    service.text('abc', 'tok', 100, 10).subscribe();
    const req = http.expectOne((r) => r.url === '/api/library/abc/text');
    expect([req.request.params.get('t'), req.request.params.get('offset'), req.request.params.get('length')]).toEqual(['tok', '100', '10']);
  });
});

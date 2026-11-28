import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SITE_FILTERS } from '../testing/fixtures';
import { CatalogMetaService } from './catalog-meta.service';

describe('CatalogMetaService', () => {
  let service: CatalogMetaService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CatalogMetaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('fetches filters once and caches them in a signal', () => {
    service.filters().subscribe();
    service.filters().subscribe();
    http.expectOne('/api/filters').flush(SITE_FILTERS);
    expect(service.siteFilters()).toEqual(SITE_FILTERS);
    service.filters().subscribe();
    http.expectNone('/api/filters');
  });

  it('fetches the summary once', () => {
    service.summary().subscribe();
    http.expectOne('/api/summary').flush({ modules: 2, characters: 5, hooks: 1, rumours: 3 });
    expect(service.siteSummary()?.modules).toBe(2);
  });

  it('fetches again after invalidate', () => {
    service.summary().subscribe();
    http.expectOne('/api/summary').flush({ modules: 1, characters: 0, hooks: 0, rumours: 0 });
    service.invalidate();
    expect(service.siteSummary()).toBeNull();
    service.summary().subscribe();
    http.expectOne('/api/summary').flush({ modules: 2, characters: 0, hooks: 0, rumours: 0 });
    expect(service.siteSummary()?.modules).toBe(2);
  });
});

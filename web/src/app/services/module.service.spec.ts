import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { makeModule } from '../testing/fixtures';
import { ModuleService, toSearchParams } from './module.service';

describe('toSearchParams', () => {
  it('sends set filters and leaves out empty ones', () => {
    const params = toSearchParams(
      { search: 'tomb', themes: ['undead', 'traps'], levelMin: 0, system: '' },
      { sort: 'name', page: 2 },
    );
    expect(params.toString()).toBe('search=tomb&themes=undead,traps&levelMin=0&sort=name&page=2');
  });

  it('only sends includeInactive when true', () => {
    expect(toSearchParams({}, { includeInactive: false }).has('includeInactive')).toBe(false);
    expect(toSearchParams({}, { includeInactive: true }).get('includeInactive')).toBe('true');
  });
});

describe('ModuleService', () => {
  let service: ModuleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ModuleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('searches with query params', () => {
    let total = -1;
    service.search({ systemFamily: 'OSR' }, { pageSize: 10 }).subscribe((r) => (total = r.total));
    const req = http.expectOne((r) => r.url === '/api/modules');
    expect(req.request.params.get('systemFamily')).toBe('OSR');
    expect(req.request.params.get('pageSize')).toBe('10');
    req.flush({ items: [makeModule()], total: 1, page: 1, pageSize: 10 });
    expect(total).toBe(1);
  });

  it('gets recent modules', () => {
    let count = 0;
    service.recent().subscribe((m) => (count = m.length));
    http.expectOne('/api/modules/recent').flush([makeModule(), makeModule({ id: 'b' })]);
    expect(count).toBe(2);
  });

  it('gets one module by id, encoding it', () => {
    service.get('a b').subscribe();
    http.expectOne('/api/modules/a%20b').flush(makeModule());
  });

  it('creates, updates, publishes and deletes', () => {
    const { id, created_at, updated_at, ...input } = makeModule();
    service.create(input).subscribe();
    expect(http.expectOne({ method: 'POST', url: '/api/modules' }).request.body).toEqual(input);
    service.update(id, input).subscribe();
    http.expectOne({ method: 'PUT', url: `/api/modules/${id}` }).flush(makeModule());
    service.setActive(id, false).subscribe();
    expect(http.expectOne({ method: 'PATCH', url: `/api/modules/${id}/active` }).request.body).toEqual({ active: false });
    service.remove(id).subscribe();
    http.expectOne({ method: 'DELETE', url: `/api/modules/${id}` }).flush(null);
    expect(created_at && updated_at).toBeTruthy();
  });

  it('uploads covers and imports as multipart form data', () => {
    service.uploadCover('x', new Blob(['png'])).subscribe();
    const cover = http.expectOne({ method: 'POST', url: '/api/modules/x/cover' });
    expect((cover.request.body as FormData).has('cover')).toBe(true);
    service.import(new Blob(['{}']), new Blob(['png'])).subscribe();
    const body = http.expectOne({ method: 'POST', url: '/api/import' }).request.body as FormData;
    expect(body.has('module') && body.has('cover')).toBe(true);
  });


  it('queues a re-extraction and unlocks a field', () => {
    service.reExtract('a b').subscribe();
    http.expectOne({ method: 'POST', url: '/api/modules/a%20b/re-extract' }).flush({});
    service.unlock('x', 'author').subscribe();
    const req = http.expectOne({ method: 'POST', url: '/api/modules/x/unlock' });
    expect(req.request.body).toEqual({ field: 'author' });
    req.flush(makeModule());
  });
});

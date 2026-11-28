import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SourceService } from './source.service';

describe('SourceService', () => {
  let service: SourceService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(SourceService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('calls every sources route', () => {
    const input = { type: 'local' as const, name: 'Books', enabled: true, settings: { path: 'books' } };
    service.info().subscribe();
    http.expectOne('/api/sources/info').flush({});
    service.list().subscribe();
    http.expectOne('/api/sources').flush([]);
    service.create(input).subscribe();
    expect(http.expectOne({ method: 'POST', url: '/api/sources' }).request.body).toEqual(input);
    service.update('s1', input).subscribe();
    http.expectOne({ method: 'PUT', url: '/api/sources/s1' }).flush({});
    service.remove('s1').subscribe();
    http.expectOne({ method: 'DELETE', url: '/api/sources/s1' }).flush(null);
    service.test('s1').subscribe();
    http.expectOne({ method: 'POST', url: '/api/sources/s1/test' }).flush({ ok: true });
    service.saveFingerprint('s1', 'SHA256:x').subscribe();
    expect(http.expectOne({ method: 'POST', url: '/api/sources/s1/fingerprint' }).request.body).toEqual({ fingerprint: 'SHA256:x' });
    service.sync('s1').subscribe();
    http.expectOne({ method: 'POST', url: '/api/sources/s1/sync' }).flush({ started: true });
  });
});

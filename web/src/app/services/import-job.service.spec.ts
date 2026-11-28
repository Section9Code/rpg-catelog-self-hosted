import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ImportJobService } from './import-job.service';

describe('ImportJobService', () => {
  let service: ImportJobService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ImportJobService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the status, the job list and one job', () => {
    service.status().subscribe();
    http.expectOne('/api/import/status').flush({});
    service.list().subscribe();
    expect(http.expectOne('/api/import/jobs').request.params.has('status')).toBe(false);
    service.list('failed').subscribe();
    http.expectOne((r) => r.url === '/api/import/jobs' && r.params.get('status') === 'failed').flush({ items: [] });
    service.get('abc').subscribe();
    http.expectOne('/api/import/jobs/abc').flush({});
    service.markdown('abc').subscribe();
    expect(http.expectOne('/api/import/jobs/abc/markdown').request.responseType).toBe('blob');
  });

  it('uploads files as one multipart request with progress events', () => {
    const types: HttpEventType[] = [];
    service.upload([new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')]).subscribe((e) => types.push(e.type));
    const req = http.expectOne({ method: 'POST', url: '/api/import/pdf' });
    expect((req.request.body as FormData).getAll('files')).toHaveLength(2);
    expect(req.request.reportProgress).toBe(true);
    req.flush({ results: [], errors: [] });
    expect(types).toContain(HttpEventType.Response);
  });

  it('retries, extracts now and sends the queue', () => {
    service.retry('j1').subscribe();
    http.expectOne({ method: 'POST', url: '/api/import/jobs/j1/retry' }).flush({});
    service.extractNow('j1').subscribe();
    http.expectOne({ method: 'POST', url: '/api/import/jobs/j1/extract-now' }).flush({});
    service.sendQueue().subscribe();
    http.expectOne({ method: 'POST', url: '/api/import/batches/send' }).flush({ sent: 0, batches: [] });
  });
});

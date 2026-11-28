import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CatalogMetaService } from '../../../services/catalog-meta.service';
import { ImportJobService } from '../../../services/import-job.service';
import { PIPELINE_STATUS, makeJob } from '../../../testing/fixtures';
import { JobsPage } from './jobs';

/** The page's protected handlers, for driving it from tests. */
interface JobsPageHandlers {
  onUpload(files: File[]): void;
  onRetry(id: string): void;
  onSendNow(): void;
}

describe('JobsPage', () => {
  /**
   * Builds the page over a fake ImportJobService.
   */
  function setup(overrides: Partial<Record<keyof ImportJobService, unknown>> = {}) {
    const api = {
      status: vi.fn(() => of(PIPELINE_STATUS)),
      list: vi.fn(() => of({ items: [makeJob({ id: 'a', status: 'failed', error: 'boom' })] })),
      upload: vi.fn(() =>
        of(
          { type: HttpEventType.UploadProgress, loaded: 5, total: 10 },
          { type: HttpEventType.Response, body: { results: [{ file_name: 'x.pdf', library_item_id: '1', duplicate: false }], errors: [] } },
        ),
      ),
      retry: vi.fn(() => of(makeJob())),
      extractNow: vi.fn(() => of(makeJob())),
      sendQueue: vi.fn(() => of({ sent: 2, batches: ['b1'] })),
      ...overrides,
    };
    TestBed.configureTestingModule({
      imports: [JobsPage],
      providers: [provideRouter([]), { provide: ImportJobService, useValue: api }, { provide: CatalogMetaService, useValue: { invalidate: vi.fn() } }],
    });
    const fixture = TestBed.createComponent(JobsPage);
    fixture.detectChanges();
    return { fixture, api, page: fixture.componentInstance as unknown as JobsPageHandlers, el: fixture.nativeElement as HTMLElement };
  }

  it('loads the status and jobs', () => {
    const { el, api } = setup();
    expect(api.status).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Pipeline');
    expect(el.textContent).toContain('boom');
  });

  it('uploads files, shows the results and refreshes', () => {
    const { fixture, page, api, el } = setup();
    page.onUpload([new File(['x'], 'x.pdf')]);
    fixture.detectChanges();
    expect(el.querySelector('[aria-label="Upload results"]')!.textContent).toContain('x.pdf');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('retries a job and sends the queue, reporting each outcome', () => {
    const { fixture, page, api, el } = setup();
    page.onRetry('a');
    fixture.detectChanges();
    expect(api.retry).toHaveBeenCalledWith('a');
    expect(el.textContent).toContain('Sent through again.');
    page.onSendNow();
    fixture.detectChanges();
    expect(el.textContent).toContain('Sent 2 books in a batch.');
  });

  it('shows API errors', () => {
    const { fixture, page, el } = setup({
      sendQueue: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'No extraction provider' } }))),
    });
    page.onSendNow();
    fixture.detectChanges();
    expect(el.textContent).toContain('No extraction provider');
  });
});

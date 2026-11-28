import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ImportJobDetail } from '../../../models/import-job.model';
import { ImportJobService } from '../../../services/import-job.service';
import { makeJob } from '../../../testing/fixtures';
import { JobDetailPage } from './job-detail';

const DETAIL: ImportJobDetail = {
  job: makeJob({ status: 'failed', failed_at: 'extracting', error: 'The model declined', quick_usage: { input_tokens: 1, output_tokens: 0, cost: 0.002 } }),
  item: {
    id: 'abcdefabcdefabcdefabcdef',
    title: 'Tomb',
    kind: 'adventure_module',
    kind_uncertain: true,
    file_name: 'tomb.pdf',
    mime_type: 'application/pdf',
    size_bytes: 3 * 1024 * 1024,
    sha256: 'f'.repeat(64),
    created_at: '2026-11-28T10:00:00.000Z',
    updated_at: '2026-11-28T10:00:00.000Z',
  },
  markdown_length: 50_000,
  markdown_preview: '# Tomb\n\nText',
};

/** The page's protected handlers, for driving it from tests. */
interface Handlers {
  onRetry(): void;
  onExtractNow(): void;
}

describe('JobDetailPage', () => {
  /**
   * Builds the page for job id x over a fake service.
   */
  function setup(get = vi.fn(() => of(DETAIL)), retry = vi.fn(() => of(makeJob()))) {
    TestBed.configureTestingModule({
      imports: [JobDetailPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'x' })) } },
        { provide: ImportJobService, useValue: { get, retry, extractNow: vi.fn(() => of(makeJob())), markdown: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(JobDetailPage);
    fixture.detectChanges();
    return { fixture, get, retry, el: fixture.nativeElement as HTMLElement, page: fixture.componentInstance as unknown as Handlers };
  }

  it('shows the job, its error, cost and the start of its text', () => {
    const { el } = setup();
    expect(el.querySelector('h1')!.textContent).toContain('tomb.pdf');
    expect(el.textContent).toContain('The model declined');
    expect(el.textContent).toContain('$0.0020');
    expect(el.textContent).toContain('(unsure)');
    expect(el.textContent).toContain('3.0 MB');
    expect(el.textContent).toContain('Showing the first');
    expect(el.querySelector('pre')!.textContent).toContain('# Tomb');
    expect(el.textContent).toContain('Download markdown');
  });

  it('retries and reloads', () => {
    const { fixture, page, get, retry, el } = setup();
    page.onRetry();
    fixture.detectChanges();
    expect(retry).toHaveBeenCalledWith(DETAIL.job.id);
    expect(get).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('Sent through again.');
  });

  it('says when the job does not exist', () => {
    const { el } = setup(vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))));
    expect(el.textContent).toContain('Import job not found');
  });
});

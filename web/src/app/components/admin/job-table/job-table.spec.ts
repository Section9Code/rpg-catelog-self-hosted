import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeJob } from '../../../testing/fixtures';
import { JobTableComponent } from './job-table';

describe('JobTableComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [JobTableComponent], providers: [provideRouter([])] });
  });

  it('says when there are no jobs', () => {
    const fixture = TestBed.createComponent(JobTableComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No PDFs imported yet');
  });

  it('shows status, error and cost, and offers the right actions', () => {
    const fixture = TestBed.createComponent(JobTableComponent);
    fixture.componentRef.setInput('canExtract', true);
    fixture.componentRef.setInput('jobs', [
      makeJob({ id: 'a', status: 'quick_filled', quick_usage: { input_tokens: 1, output_tokens: 0, cost: 0.0013 } }),
      makeJob({ id: 'b', file_name: 'bad.pdf', status: 'failed', failed_at: 'converting', error: 'Docling answered 500', module_id: undefined }),
      makeJob({ id: 'c', status: 'done', usage: { input_tokens: 1, output_tokens: 1, cost: 1.5 } }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(rows[0]).toContain('Live, waiting for batch');
    expect(rows[0]).toContain('$0.0013');
    expect(rows[0]).toContain('Extract now');
    expect(rows[1]).toContain('Docling answered 500');
    expect(rows[1]).toContain('Retry');
    expect(rows[1]).not.toContain('Extract now');
    expect(rows[2]).toContain('$1.50');
    expect(rows[2]).not.toContain('Retry');

    const retried: string[] = [];
    const extracted: string[] = [];
    fixture.componentInstance.retry.subscribe((id) => retried.push(id));
    fixture.componentInstance.extractNow.subscribe((id) => extracted.push(id));
    const buttons = [...el.querySelectorAll('button')];
    buttons.find((b) => b.textContent?.includes('Retry'))!.click();
    buttons.find((b) => b.textContent?.includes('Extract now'))!.click();
    expect(retried).toEqual(['b']);
    expect(extracted).toEqual(['a']);
  });

  it('hides Extract now without a provider and disables busy rows', () => {
    const fixture = TestBed.createComponent(JobTableComponent);
    fixture.componentRef.setInput('jobs', [makeJob({ id: 'a' }), makeJob({ id: 'b', status: 'failed' })]);
    fixture.componentRef.setInput('busyIds', new Set(['b']));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Extract now');
    expect((el.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });
});

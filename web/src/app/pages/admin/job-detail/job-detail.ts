import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../../lib/api-error';
import { formatBytes, formatCost, jobCost, jobStatusLabel, kindLabel } from '../../../lib/job-labels';
import { ImportJobDetail } from '../../../models/import-job.model';
import { ImportJobService } from '../../../services/import-job.service';

/**
 * One import job: its file, status, cost and error, the start of its markdown with a download,
 * and Retry or Extract now when they apply.
 */
@Component({
  selector: 'app-job-detail-page',
  imports: [RouterLink, DatePipe],
  templateUrl: './job-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ImportJobService);

  protected readonly detail = signal<ImportJobDetail | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'missing'>('loading');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  protected readonly statusLabel = jobStatusLabel;
  protected readonly kindLabel = kindLabel;
  protected readonly formatBytes = formatBytes;

  /** The job's total cost, formatted. */
  protected readonly cost = computed(() => {
    const d = this.detail();
    return d ? formatCost(jobCost(d.job)) : '-';
  });

  /** True when Extract now applies to this job. */
  protected readonly canExtractNow = computed(() => {
    const job = this.detail()?.job;
    return !!job?.module_id && ['quick_filled', 'failed', 'done'].includes(job.status);
  });

  /**
   * Loads the job named in the URL whenever it changes.
   */
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((p) => this.load(p.get('id') ?? ''));
  }

  /**
   * Retries the job.
   */
  protected onRetry(): void {
    const id = this.detail()?.job.id;
    if (id) this.run(this.api.retry(id), 'Sent through again.');
  }

  /**
   * Extracts the book straight away.
   */
  protected onExtractNow(): void {
    const id = this.detail()?.job.id;
    if (id) this.run(this.api.extractNow(id), 'Extraction started. It can take a few minutes; reload to see the result.');
  }

  /**
   * Downloads the full markdown as a file.
   */
  protected onDownload(): void {
    const d = this.detail();
    if (!d) return;
    this.api.markdown(d.job.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${d.job.file_name.replace(/\.[^.]+$/, '')}.md`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err: unknown) => this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The markdown could not be downloaded.') }),
    });
  }

  /**
   * Loads one job.
   */
  private load(id: string): void {
    this.state.set('loading');
    this.api.get(id).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.state.set('ready');
      },
      error: () => this.state.set('missing'),
    });
  }

  /**
   * Runs an action on the job, then reloads it.
   */
  private run(request: ReturnType<ImportJobService['retry']>, done: string): void {
    const id = this.detail()?.job.id ?? '';
    this.busy.set(true);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.message.set({ kind: 'ok', text: done });
        this.load(id);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'That did not work.') });
      },
    });
  }
}

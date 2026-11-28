import { HttpEventType } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, forkJoin, interval, merge, of, startWith, switchMap } from 'rxjs';
import { JobTableComponent } from '../../../components/admin/job-table/job-table';
import { PdfDropComponent } from '../../../components/admin/pdf-drop/pdf-drop';
import { PipelineStatusComponent } from '../../../components/admin/pipeline-status/pipeline-status';
import { apiErrorMessage } from '../../../lib/api-error';
import { ImportJob, PipelineStatus, UploadResponse } from '../../../models/import-job.model';
import { CatalogMetaService } from '../../../services/catalog-meta.service';
import { ImportJobService } from '../../../services/import-job.service';

/** How often the page refreshes the job list, in milliseconds. */
export const REFRESH_MS = 10_000;

/**
 * PDF import page. Uploads PDFs, shows the pipeline status and the job list (refreshed every
 * few seconds), and passes Retry, Extract now and Send queue now on to the API.
 */
@Component({
  selector: 'app-jobs-page',
  imports: [PdfDropComponent, PipelineStatusComponent, JobTableComponent],
  templateUrl: './jobs.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobsPage {
  private readonly api = inject(ImportJobService);
  private readonly meta = inject(CatalogMetaService);
  private readonly refresh$ = new Subject<void>();

  protected readonly status = signal<PipelineStatus | null>(null);
  protected readonly jobs = signal<ImportJob[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly uploading = signal(false);
  protected readonly progress = signal<number | null>(null);
  protected readonly outcome = signal<UploadResponse | null>(null);
  protected readonly sending = signal(false);
  protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
  /** The last action's outcome. */
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  /**
   * Loads the status and jobs now, then every REFRESH_MS and after every action.
   */
  constructor() {
    merge(interval(REFRESH_MS), this.refresh$)
      .pipe(
        startWith(0),
        switchMap(() =>
          forkJoin({ status: this.api.status(), list: this.api.list() }).pipe(
            catchError((err: unknown) => {
              this.loadError.set(apiErrorMessage(err, 'The import jobs could not be loaded.'));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (!result) return;
        this.loadError.set(null);
        this.status.set(result.status);
        this.jobs.set(result.list.items);
      });
  }

  /**
   * Uploads the picked files, tracking progress, then refreshes the list.
   */
  protected onUpload(files: File[]): void {
    this.uploading.set(true);
    this.progress.set(0);
    this.outcome.set(null);
    this.api.upload(files).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.progress.set(Math.round((100 * event.loaded) / event.total));
        } else if (event.type === HttpEventType.Response) {
          this.outcome.set(event.body);
        }
      },
      error: (err: unknown) => {
        this.uploading.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The upload failed.') });
      },
      complete: () => {
        this.uploading.set(false);
        this.meta.invalidate();
        this.refresh$.next();
      },
    });
  }

  /**
   * Retries a failed job.
   */
  protected onRetry(id: string): void {
    this.runAction(id, this.api.retry(id), 'Sent through again.');
  }

  /**
   * Extracts one book straight away.
   */
  protected onExtractNow(id: string): void {
    this.runAction(id, this.api.extractNow(id), 'Extraction started. It can take a few minutes.');
  }

  /**
   * Sends the waiting queue as a batch now.
   */
  protected onSendNow(): void {
    this.sending.set(true);
    this.api.sendQueue().subscribe({
      next: (r) => {
        this.sending.set(false);
        this.message.set({ kind: 'ok', text: r.sent ? `Sent ${r.sent} books in a batch.` : 'Nothing was waiting.' });
        this.refresh$.next();
      },
      error: (err: unknown) => {
        this.sending.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The queue could not be sent.') });
      },
    });
  }

  /**
   * Runs one job action, marking the job busy while it runs, then refreshes.
   */
  private runAction(id: string, request: ReturnType<ImportJobService['retry']>, done: string): void {
    this.busyIds.update((ids) => new Set([...ids, id]));
    const clear = (): void => this.busyIds.update((ids) => new Set([...ids].filter((x) => x !== id)));
    request.subscribe({
      next: () => {
        clear();
        this.message.set({ kind: 'ok', text: done });
        this.refresh$.next();
      },
      error: (err: unknown) => {
        clear();
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'That did not work.') });
      },
    });
  }
}

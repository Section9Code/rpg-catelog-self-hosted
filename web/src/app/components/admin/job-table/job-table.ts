import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatCost, jobCost, jobStatusLabel } from '../../../lib/job-labels';
import { ImportJob } from '../../../models/import-job.model';

/**
 * Lists import jobs with their status and cost, with Retry for failed jobs
 * and Extract now for books waiting in the queue.
 */
@Component({
  selector: 'app-job-table',
  host: { class: 'block' },
  imports: [RouterLink, DatePipe],
  templateUrl: './job-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobTableComponent {
  /** The jobs to show, newest first. */
  readonly jobs = input<ImportJob[]>([]);
  /** Ids of jobs with an action running. */
  readonly busyIds = input<ReadonlySet<string>>(new Set());
  /** True when an extraction provider is configured, so Extract now can work. */
  readonly canExtract = input(false);
  /** Emitted with a job id when the admin asks to retry it. */
  readonly retry = output<string>();
  /** Emitted with a job id when the admin asks to extract it now. */
  readonly extractNow = output<string>();

  protected readonly statusLabel = jobStatusLabel;

  /**
   * Returns a job's cost, formatted.
   */
  protected cost(job: ImportJob): string {
    return formatCost(jobCost(job));
  }

  /**
   * Returns true when Extract now makes sense for a job.
   */
  protected canExtractNow(job: ImportJob): boolean {
    return this.canExtract() && !!job.module_id && (job.status === 'quick_filled' || (job.status === 'failed' && job.failed_at === 'extracting'));
  }
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { jobStatusLabel } from '../../../lib/job-labels';
import { JobStatus, PipelineStatus } from '../../../models/import-job.model';

/** The order statuses are listed in. */
const ORDER: JobStatus[] = ['uploaded', 'converting', 'converted', 'quick_filled', 'extracting', 'done', 'failed'];

/**
 * Shows how the import pipeline is set up and how many jobs are in each status,
 * with a button to send the waiting queue as a batch now.
 */
@Component({
  selector: 'app-pipeline-status',
  host: { class: 'block' },
  templateUrl: './pipeline-status.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PipelineStatusComponent {
  /** The pipeline's setup and counts. */
  readonly status = input.required<PipelineStatus>();
  /** True while a send is running. */
  readonly sending = input(false);
  /** Emitted when the admin asks to send the queue now. */
  readonly sendNow = output<void>();

  /** Status counts in pipeline order, leaving out empty ones. */
  protected readonly counts = computed(() => {
    const counts = this.status().counts;
    return ORDER.filter((s) => (counts[s] ?? 0) > 0).map((s) => ({ status: s, label: jobStatusLabel(s), n: counts[s] ?? 0 }));
  });

  /** How many jobs wait for the next batch. */
  protected readonly waiting = computed(() => this.status().counts.quick_filled ?? 0);

  /** The extraction setup in words. */
  protected readonly extraction = computed(() => {
    const s = this.status();
    if (s.extract_provider === 'none') return 'Off: add ANTHROPIC_API_KEY or OPENROUTER_API_KEY to .env';
    const provider = s.extract_provider === 'anthropic' ? 'Claude API' : 'OpenRouter';
    const every = s.batch_interval_minutes === 1 ? 'every minute' : `every ${s.batch_interval_minutes} minutes`;
    return `${provider}, ${s.extract_model}, batch ${every}`;
  });
}

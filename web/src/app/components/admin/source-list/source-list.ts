import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SOURCE_TYPE_LABELS } from '../../../lib/library-labels';
import { SftpSettings, Source, SourceTestResult, SyncSummary } from '../../../models/source.model';

/**
 * The list of library sources, each with its last sync, Test connection, Sync now, Change and
 * Delete. Test results show under their source; for SFTP the admin can save the fingerprint seen.
 */
@Component({
  selector: 'app-source-list',
  imports: [DatePipe],
  templateUrl: './source-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class SourceListComponent {
  /** The sources. */
  readonly sources = input.required<Source[]>();
  /** The last Test connection result of each source, by id. */
  readonly tests = input<Readonly<Record<string, SourceTestResult>>>({});
  /** Sources with an action running. */
  readonly busyIds = input<ReadonlySet<string>>(new Set());
  /** Emitted with a source id to test. */
  readonly test = output<string>();
  /** Emitted with a source id to sync now. */
  readonly sync = output<string>();
  /** Emitted with the source to change. */
  readonly edit = output<Source>();
  /** Emitted with the source to delete. */
  readonly remove = output<Source>();
  /** Emitted to save the fingerprint a test saw. */
  readonly acceptFingerprint = output<{ id: string; fingerprint: string }>();

  protected readonly typeLabels = SOURCE_TYPE_LABELS;

  /**
   * Describes where a source reads from, in one line.
   */
  protected where(source: Source): string {
    const s = source.settings as Partial<SftpSettings> & { folder?: string };
    if (source.type === 'drive') return s.folder ?? '';
    if (source.type === 'sftp') return `${s.username}@${s.host}:${s.port ?? 22}${s.path ?? '/'}`;
    return s.path ?? '';
  }

  /**
   * Sums up a sync in words, leaving out the counts that are zero.
   */
  protected summary(sum: SyncSummary | undefined): string {
    if (!sum) return '';
    const parts = [
      `${sum.seen} files`,
      sum.added ? `${sum.added} new` : '',
      sum.linked ? `${sum.linked} already known` : '',
      sum.updated ? `${sum.updated} changed` : '',
      sum.missing ? `${sum.missing} gone` : '',
      sum.skipped ? `${sum.skipped} too large` : '',
      sum.errors ? `${sum.errors} failed` : '',
    ];
    return parts.filter(Boolean).join(', ');
  }
}

import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, forkJoin, interval, merge, of, startWith, switchMap } from 'rxjs';
import { SourceFormComponent } from '../../../components/admin/source-form/source-form';
import { SourceListComponent } from '../../../components/admin/source-list/source-list';
import { apiErrorMessage } from '../../../lib/api-error';
import { Source, SourceInput, SourceTestResult, SourcesInfo } from '../../../models/source.model';
import { SourceService } from '../../../services/source.service';

/** How often the page refreshes the list, so a running sync shows when it ends. */
export const SOURCES_REFRESH_MS = 5_000;

/**
 * The Sources settings page: where the library's files come from. Lists the sources and passes
 * add, change, delete, test, sync and fingerprint actions to the API.
 */
@Component({
  selector: 'app-sources-page',
  imports: [SourceFormComponent, SourceListComponent],
  templateUrl: './sources.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourcesPage {
  private readonly api = inject(SourceService);
  private readonly refresh$ = new Subject<void>();

  protected readonly info = signal<SourcesInfo | null>(null);
  protected readonly sources = signal<Source[]>([]);
  protected readonly tests = signal<Readonly<Record<string, SourceTestResult>>>({});
  protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
  /** The source in the form: null for none, 'new' to add one, or the source being changed. */
  protected readonly editing = signal<Source | 'new' | null>(null);
  protected readonly saving = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  /**
   * Loads the setup and sources now, then every few seconds and after every action.
   */
  constructor() {
    merge(interval(SOURCES_REFRESH_MS), this.refresh$)
      .pipe(
        startWith(0),
        switchMap(() =>
          forkJoin({ info: this.api.info(), list: this.api.list() }).pipe(
            catchError((err: unknown) => {
              this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The sources could not be loaded.') });
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (!result) return;
        this.info.set(result.info);
        this.sources.set(result.list);
      });
  }

  /**
   * Opens the form to add a source.
   */
  protected onAdd(): void {
    this.editing.set('new');
  }

  /**
   * Opens the form to change a source.
   */
  protected onEdit(source: Source): void {
    this.editing.set(source);
  }

  /**
   * Saves the form: adds a source or changes the one being edited.
   */
  protected onSave(input: SourceInput): void {
    const current = this.editing();
    const request = current && current !== 'new' ? this.api.update(current.id, input) : this.api.create(input);
    this.saving.set(true);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.editing.set(null);
        this.message.set({ kind: 'ok', text: `Saved ${saved.name}. Use Test connection to check it.` });
        this.refresh$.next();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The source could not be saved.') });
      },
    });
  }

  /**
   * Deletes a source after the admin confirms. Its files stay in the library.
   */
  protected onRemove(source: Source): void {
    if (!window.confirm(`Delete the source "${source.name}"? Its files stay in the library.`)) return;
    this.runAction(source.id, this.api.remove(source.id), `Deleted ${source.name}.`);
  }

  /**
   * Tests a source and keeps the result to show under it.
   */
  protected onTest(id: string): void {
    this.markBusy(id, true);
    this.api.test(id).subscribe({
      next: (result) => {
        this.markBusy(id, false);
        this.tests.update((t) => ({ ...t, [id]: result }));
      },
      error: (err: unknown) => {
        this.markBusy(id, false);
        this.tests.update((t) => ({ ...t, [id]: { ok: false, error: apiErrorMessage(err, 'The test could not run.') } }));
      },
    });
  }

  /**
   * Starts a sync now.
   */
  protected onSync(id: string): void {
    this.runAction(id, this.api.sync(id), 'Sync started. The list updates when it ends.');
  }

  /**
   * Saves the SFTP fingerprint a test saw.
   */
  protected onAcceptFingerprint(event: { id: string; fingerprint: string }): void {
    this.runAction(event.id, this.api.saveFingerprint(event.id, event.fingerprint), 'Fingerprint saved. Syncs can run now.', () =>
      this.tests.update((t) => ({ ...t, [event.id]: { ...t[event.id]!, fingerprint_matches: true } })),
    );
  }

  /**
   * Marks a source busy or free.
   */
  private markBusy(id: string, busy: boolean): void {
    this.busyIds.update((ids) => {
      const next = new Set(ids);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /**
   * Runs one action for a source, then reports it and refreshes the list.
   */
  private runAction(id: string, request: Observable<unknown>, done: string, after?: () => void): void {
    this.markBusy(id, true);
    request.subscribe({
      next: () => {
        this.markBusy(id, false);
        this.message.set({ kind: 'ok', text: done });
        after?.();
        this.refresh$.next();
      },
      error: (err: unknown) => {
        this.markBusy(id, false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'That did not work.') });
      },
    });
  }
}

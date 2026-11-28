import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subject, catchError, map, merge, of, startWith, switchMap } from 'rxjs';
import { LibraryItemAdminComponent } from '../../components/admin/library-item-admin/library-item-admin';
import { LibraryItemViewComponent } from '../../components/library-item-view/library-item-view';
import { apiErrorMessage } from '../../lib/api-error';
import { LibraryItem, LibraryItemEdit } from '../../models/library.model';
import { Source } from '../../models/source.model';
import { AuthService } from '../../services/auth.service';
import { LibraryService } from '../../services/library.service';
import { SourceService } from '../../services/source.service';

/** What the page shows. */
type ItemState = { status: 'loading' } | { status: 'missing' } | { status: 'done'; item: LibraryItem };

/**
 * One library item. Visitors see its details; admins also get the edit form, Treat as module,
 * and Merge or Keep both for a possible duplicate.
 */
@Component({
  selector: 'app-library-item-page',
  imports: [LibraryItemViewComponent, LibraryItemAdminComponent, RouterLink],
  templateUrl: './library-item.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryItemPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(LibraryService);
  private readonly sourceApi = inject(SourceService);
  protected readonly isAdmin = inject(AuthService).isAdmin;
  private readonly reload$ = new Subject<void>();

  protected readonly state = signal<ItemState>({ status: 'loading' });
  protected readonly sources = signal<Source[]>([]);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  /**
   * Loads the item in the URL, again after each admin action, and the sources for admins.
   */
  constructor() {
    const id$ = this.route.paramMap.pipe(map((p) => p.get('id') ?? ''));
    id$
      .pipe(
        switchMap((id) =>
          merge(of(null), this.reload$).pipe(
            switchMap(() =>
              this.library.get(id).pipe(
                map((item): ItemState => ({ status: 'done', item })),
                catchError(() => of<ItemState>({ status: 'missing' })),
              ),
            ),
          ),
        ),
        startWith<ItemState>({ status: 'loading' }),
        takeUntilDestroyed(),
      )
      .subscribe((s) => this.state.set(s));
    if (this.isAdmin()) {
      this.sourceApi
        .list()
        .pipe(catchError(() => of<Source[]>([])), takeUntilDestroyed())
        .subscribe((list) => this.sources.set(list));
    }
  }

  /**
   * Saves edited fields.
   */
  protected onSave(changes: Partial<LibraryItemEdit>): void {
    this.run((id) => this.library.update(id, changes), 'Saved.');
  }

  /**
   * Makes the item a module, then opens the module editor.
   */
  protected onTreatAsModule(): void {
    this.run(
      (id) => this.library.treatAsModule(id),
      'It is a module now and is queued for extraction.',
      (r) => void this.router.navigate(['/admin/modules', (r as { module_id: string }).module_id]),
    );
  }

  /**
   * Merges the item into its twin, then opens the twin.
   */
  protected onMerge(into: string): void {
    this.run(
      (id) => this.library.merge(id, into),
      'Merged.',
      () => void this.router.navigate(['/library', into]),
    );
  }

  /**
   * Keeps a possible duplicate as its own item.
   */
  protected onKeepBoth(): void {
    this.run((id) => this.library.keepBoth(id), 'Kept as its own book.');
  }

  /**
   * Runs one admin action on the current item, then reloads it or follows up.
   */
  private run(action: (id: string) => Observable<unknown>, done: string, then?: (result: unknown) => void): void {
    const s = this.state();
    if (s.status !== 'done') return;
    this.busy.set(true);
    action(s.item.id).subscribe({
      next: (result) => {
        this.busy.set(false);
        this.message.set({ kind: 'ok', text: done });
        if (then) then(result);
        else this.reload$.next();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'That did not work.') });
      },
    });
  }
}

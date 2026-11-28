import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { Subject, catchError, map, merge, of, startWith, switchMap } from 'rxjs';
import { AdminSearch, AdminSearchComponent, PublishFilter } from '../../../components/admin/admin-search/admin-search';
import { ModuleTableComponent, PublishChange } from '../../../components/admin/module-table/module-table';
import { PagerComponent } from '../../../components/pager/pager';
import { apiErrorMessage } from '../../../lib/api-error';
import { pageFromParams } from '../../../lib/filter-params';
import { ModuleSearchResult } from '../../../models/module.model';
import { CatalogMetaService } from '../../../services/catalog-meta.service';
import { ModuleService, SearchOptions } from '../../../services/module.service';

/** Modules per page in the admin list. */
export const ADMIN_PAGE_SIZE = 50;

/**
 * Reads the admin search from URL query params.
 */
function searchFromParams(params: Params): AdminSearch {
  const status = params['status'];
  return {
    search: typeof params['search'] === 'string' ? params['search'] : '',
    status: status === 'published' || status === 'unpublished' ? status : 'all',
  };
}

/**
 * Turns the published filter into API search options.
 */
function statusOptions(status: PublishFilter): SearchOptions {
  if (status === 'published') return { active: true };
  if (status === 'unpublished') return { active: false };
  return { includeInactive: true };
}

/**
 * Admin module list: every module, published or not, with search and a publish switch per row.
 */
@Component({
  selector: 'app-admin-modules-page',
  imports: [RouterLink, AdminSearchComponent, ModuleTableComponent, PagerComponent],
  templateUrl: './admin-modules.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminModulesPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly modules = inject(ModuleService);
  private readonly meta = inject(CatalogMetaService);
  private readonly reload$ = new Subject<void>();

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly current = computed(() => searchFromParams(this.params()));
  protected readonly page = computed(() => pageFromParams(this.params()));
  protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
  protected readonly message = signal<string | null>(null);
  protected readonly pageSize = ADMIN_PAGE_SIZE;

  /** The current page of modules, null while loading. */
  protected readonly result = toSignal(
    merge(this.route.queryParams, this.reload$.pipe(map(() => this.route.snapshot.queryParams))).pipe(
      switchMap((params) => {
        const s = searchFromParams(params);
        return this.modules
          .search({ search: s.search || undefined }, { ...statusOptions(s.status), sort: 'newest', page: pageFromParams(params), pageSize: ADMIN_PAGE_SIZE })
          .pipe(
            catchError(() => of<ModuleSearchResult>({ items: [], total: 0, page: 1, pageSize: ADMIN_PAGE_SIZE })),
            startWith(null),
          );
      }),
    ),
    { initialValue: null },
  );

  /**
   * Writes a new search to the URL, back on page 1.
   */
  protected onSearch(s: AdminSearch): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: s.search || undefined, status: s.status === 'all' ? undefined : s.status },
    });
  }

  /**
   * Goes to another page of the list.
   */
  protected onPage(page: number): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page: page > 1 ? page : undefined }, queryParamsHandling: 'merge' });
  }

  /**
   * Publishes or unpublishes one module, then reloads the list.
   */
  protected onPublish(change: PublishChange): void {
    this.busyIds.update((ids) => new Set([...ids, change.id]));
    this.message.set(null);
    this.modules.setActive(change.id, change.active).subscribe({
      next: (mod) => {
        this.done(change.id);
        this.meta.invalidate();
        this.message.set(`${mod.module_name} is ${mod.active ? 'now published' : 'no longer published'}.`);
        this.reload$.next();
      },
      error: (err: unknown) => {
        this.done(change.id);
        this.message.set(apiErrorMessage(err, 'The change could not be saved.'));
        this.reload$.next();
      },
    });
  }

  /**
   * Marks a module as no longer saving.
   */
  private done(id: string): void {
    this.busyIds.update((ids) => new Set([...ids].filter((i) => i !== id)));
  }
}

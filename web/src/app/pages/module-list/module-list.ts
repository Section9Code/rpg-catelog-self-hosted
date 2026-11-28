import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { FilterBarComponent } from '../../components/filter-bar/filter-bar';
import { ModuleCardComponent } from '../../components/module-card/module-card';
import { PagerComponent } from '../../components/pager/pager';
import { filtersFromParams, filtersToParams, pageFromParams } from '../../lib/filter-params';
import { ModuleSearchResult } from '../../models/module.model';
import { CatalogMetaService } from '../../services/catalog-meta.service';
import { ModuleFilters, ModuleService } from '../../services/module.service';

/** Modules shown per page. */
export const LIST_PAGE_SIZE = 24;

/** What the list shows: still loading, failed, or a page of results. */
type ListState = { status: 'loading' } | { status: 'error' } | { status: 'done'; result: ModuleSearchResult };

/**
 * Module list page. The URL query params hold the filters and page, so searches can be bookmarked.
 */
@Component({
  selector: 'app-module-list-page',
  imports: [FilterBarComponent, ModuleCardComponent, PagerComponent],
  templateUrl: './module-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleListPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly modules = inject(ModuleService);
  private readonly meta = inject(CatalogMetaService);

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} });

  /** The filters in the URL. */
  protected readonly filters = computed(() => filtersFromParams(this.params()));
  /** The page in the URL. */
  protected readonly page = computed(() => pageFromParams(this.params()));
  /** Filter values for the filter bar, or null until loaded. */
  protected readonly siteFilters = toSignal(this.meta.filters().pipe(catchError(() => of(null))), { initialValue: null });

  /** The search results for the URL's filters and page. */
  protected readonly state = toSignal(
    this.route.queryParams.pipe(
      switchMap((params) =>
        this.modules.search(filtersFromParams(params), { page: pageFromParams(params), pageSize: LIST_PAGE_SIZE }).pipe(
          map((result): ListState => ({ status: 'done', result })),
          catchError(() => of<ListState>({ status: 'error' })),
          startWith<ListState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as ListState },
  );

  protected readonly pageSize = LIST_PAGE_SIZE;

  /**
   * Applies new filters by writing them to the URL, starting again at page 1.
   */
  protected onFilter(filters: ModuleFilters): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: filtersToParams(filters) });
  }

  /**
   * Goes to another page of the same search and scrolls back to the top.
   */
  protected onPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...filtersToParams(this.filters()), page: page > 1 ? page : undefined },
    });
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }
}

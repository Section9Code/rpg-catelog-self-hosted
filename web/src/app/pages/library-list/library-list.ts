import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { LibraryCardComponent } from '../../components/library-card/library-card';
import { LibraryFiltersComponent } from '../../components/library-filters/library-filters';
import { PagerComponent } from '../../components/pager/pager';
import { pageFromParams } from '../../lib/filter-params';
import { libraryQueryFromParams, libraryQueryToParams } from '../../lib/library-params';
import { LibraryList, LibraryQuery } from '../../models/library.model';
import { AuthService } from '../../services/auth.service';
import { LibraryService } from '../../services/library.service';

/** Items shown per page. */
export const LIBRARY_PAGE_SIZE = 48;

/** What the list shows. */
type ListState = { status: 'loading' } | { status: 'error' } | { status: 'done'; result: LibraryList };

/**
 * The whole library: every file, whatever its kind, with filters held in the URL.
 */
@Component({
  selector: 'app-library-list-page',
  imports: [LibraryCardComponent, LibraryFiltersComponent, PagerComponent],
  templateUrl: './library-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryListPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(LibraryService);
  protected readonly isAdmin = inject(AuthService).isAdmin;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} });

  /** The filters in the URL. */
  protected readonly query = computed(() => libraryQueryFromParams(this.params()));
  /** The page in the URL. */
  protected readonly page = computed(() => pageFromParams(this.params()));
  /** Systems and folders for the filters. */
  protected readonly facets = toSignal(this.library.facets().pipe(catchError(() => of({ systems: [], folders: [] }))), {
    initialValue: { systems: [], folders: [] },
  });

  /** The items for the URL's filters and page. */
  protected readonly state = toSignal(
    this.route.queryParams.pipe(
      switchMap((params) =>
        this.library
          .list({ ...libraryQueryFromParams(params), limit: LIBRARY_PAGE_SIZE, offset: (pageFromParams(params) - 1) * LIBRARY_PAGE_SIZE })
          .pipe(
            map((result): ListState => ({ status: 'done', result })),
            catchError(() => of<ListState>({ status: 'error' })),
            startWith<ListState>({ status: 'loading' }),
          ),
      ),
    ),
    { initialValue: { status: 'loading' } as ListState },
  );

  protected readonly pageSize = LIBRARY_PAGE_SIZE;

  /**
   * Applies new filters, starting again at page 1.
   */
  protected onFilter(query: LibraryQuery): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: libraryQueryToParams(query) });
  }

  /**
   * Goes to another page of the same filters.
   */
  protected onPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...libraryQueryToParams(this.query()), page: page > 1 ? page : undefined },
    });
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }
}

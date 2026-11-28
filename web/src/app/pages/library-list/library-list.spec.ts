import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { LibraryService } from '../../services/library.service';
import { makeLibraryItem } from '../../testing/fixtures';
import { LIBRARY_PAGE_SIZE, LibraryListPage } from './library-list';

/** The page's protected handlers. */
interface Handlers {
  onFilter(q: object): void;
  onPage(page: number): void;
}

describe('LibraryListPage', () => {
  /**
   * Builds the page with the given query params and a fake LibraryService.
   */
  function setup(params: Record<string, string> = {}, list = vi.fn(() => of({ items: [makeLibraryItem()], total: 1 }))) {
    const params$ = new BehaviorSubject(params);
    TestBed.configureTestingModule({
      imports: [LibraryListPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParams: params$ } },
        { provide: LibraryService, useValue: { list, facets: () => of({ systems: ['OSE'], folders: [] }) } },
        { provide: AuthService, useValue: { isAdmin: signal(false) } },
      ],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LibraryListPage);
    fixture.detectChanges();
    return { fixture, list, navigate, page: fixture.componentInstance as unknown as Handlers, el: fixture.nativeElement as HTMLElement };
  }

  it('lists the items for the filters and page in the URL', () => {
    const { el, list } = setup({ kind: 'rulebook', page: '3' });
    expect(list).toHaveBeenCalledWith({ kind: 'rulebook', limit: LIBRARY_PAGE_SIZE, offset: 2 * LIBRARY_PAGE_SIZE });
    expect(el.textContent).toContain('1 item found');
    expect(el.textContent).toContain('Core Rules');
  });

  it('writes filters and pages to the URL', () => {
    const { page, navigate } = setup({ search: 'x' });
    page.onFilter({ kind: 'map' });
    expect(navigate.mock.calls[0]![1]).toMatchObject({ queryParams: { kind: 'map' } });
    page.onPage(2);
    expect(navigate.mock.calls[1]![1]).toMatchObject({ queryParams: { search: 'x', page: 2 } });
  });

  it('says when the library cannot be loaded', () => {
    const { el } = setup({}, vi.fn(() => throwError(() => new Error('down'))));
    expect(el.textContent).toContain('The library could not be loaded');
  });
});

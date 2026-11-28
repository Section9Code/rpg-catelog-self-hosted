import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { CatalogMetaService } from '../../services/catalog-meta.service';
import { ModuleService } from '../../services/module.service';
import { SITE_FILTERS, makeModule } from '../../testing/fixtures';
import { LIST_PAGE_SIZE, ModuleListPage } from './module-list';

describe('ModuleListPage', () => {
  let params: BehaviorSubject<Record<string, string>>;
  let search: ReturnType<typeof vi.fn>;

  /**
   * Renders the page with the given query params and search behaviour.
   */
  async function render(initial: Record<string, string>, fails = false) {
    params = new BehaviorSubject(initial);
    search = vi.fn(() =>
      fails ? throwError(() => new Error('down')) : of({ items: [makeModule()], total: 1, page: 1, pageSize: LIST_PAGE_SIZE }),
    );
    TestBed.configureTestingModule({
      imports: [ModuleListPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParams: params } },
        { provide: ModuleService, useValue: { search } },
        { provide: CatalogMetaService, useValue: { filters: () => of(SITE_FILTERS) } },
      ],
    });
    const fixture = TestBed.createComponent(ModuleListPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('searches with the filters and page from the URL', async () => {
    const fixture = await render({ themes: 'undead', page: '2' });
    expect(search).toHaveBeenCalledWith({ themes: ['undead'] }, { page: 2, pageSize: LIST_PAGE_SIZE });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('1 module found');
    expect(el.querySelectorAll('app-module-card')).toHaveLength(1);
  });

  it('writes new filters to the URL', async () => {
    const fixture = await render({});
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const bar = (fixture.nativeElement as HTMLElement).querySelector('app-filter-bar');
    expect(bar).toBeTruthy();
    (fixture.componentInstance as unknown as { onFilter: (f: object) => void }).onFilter({ search: 'tomb' });
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { search: 'tomb' } }));
  });

  it('searches again when the URL changes', async () => {
    await render({});
    params.next({ search: 'slime' });
    expect(search).toHaveBeenLastCalledWith({ search: 'slime' }, { page: 1, pageSize: LIST_PAGE_SIZE });
  });

  it('says so when the API fails', async () => {
    const fixture = await render({}, true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('could not be loaded');
  });
});

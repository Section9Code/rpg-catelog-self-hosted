import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { CatalogMetaService } from '../../../services/catalog-meta.service';
import { ModuleService } from '../../../services/module.service';
import { makeModule } from '../../../testing/fixtures';
import { ADMIN_PAGE_SIZE, AdminModulesPage } from './admin-modules';

describe('AdminModulesPage', () => {
  /**
   * Renders the page for the given query params.
   */
  async function render(params: Record<string, string>) {
    const search = vi.fn(() => of({ items: [makeModule({ active: false })], total: 1, page: 1, pageSize: ADMIN_PAGE_SIZE }));
    const setActive = vi.fn(() => of(makeModule({ active: true })));
    const invalidate = vi.fn();
    const queryParams = new BehaviorSubject(params);
    TestBed.configureTestingModule({
      imports: [AdminModulesPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParams, snapshot: { queryParams: params } } },
        { provide: ModuleService, useValue: { search, setActive } },
        { provide: CatalogMetaService, useValue: { invalidate } },
      ],
    });
    const fixture = TestBed.createComponent(AdminModulesPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, search, setActive, invalidate, el: fixture.nativeElement as HTMLElement };
  }

  it('lists unpublished modules when asked', async () => {
    const { search, el } = await render({ status: 'unpublished', search: 'tomb' });
    expect(search).toHaveBeenCalledWith({ search: 'tomb' }, expect.objectContaining({ active: false, page: 1 }));
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('lists everything by default', async () => {
    const { search } = await render({});
    expect(search).toHaveBeenCalledWith({ search: undefined }, expect.objectContaining({ includeInactive: true }));
  });

  it('publishes a module, clears the cached totals and reloads', async () => {
    const { fixture, search, setActive, invalidate, el } = await render({});
    (el.querySelector('tbody input[type=checkbox]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(setActive).toHaveBeenCalledWith('tomb_of_horrors', true);
    expect(invalidate).toHaveBeenCalled();
    expect(search).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role=status]')?.textContent).toContain('now published');
  });

  it('writes searches to the URL', async () => {
    const { fixture } = await render({});
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    (fixture.componentInstance as unknown as { onSearch: (s: object) => void }).onSearch({ search: 'x', status: 'published' });
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { search: 'x', status: 'published' } }));
  });
});

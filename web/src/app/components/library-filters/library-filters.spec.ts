import { TestBed } from '@angular/core/testing';
import { LibraryQuery } from '../../models/library.model';
import { LibraryFiltersComponent } from './library-filters';

describe('LibraryFiltersComponent', () => {
  /**
   * Renders the filters and records what they emit.
   */
  function setup(current: LibraryQuery = {}, admin = false) {
    TestBed.configureTestingModule({ imports: [LibraryFiltersComponent] });
    const fixture = TestBed.createComponent(LibraryFiltersComponent);
    fixture.componentRef.setInput('facets', { systems: ['D&D 5e', 'OSE'], folders: [{ source_id: 's1', folder: 'Rules/Core' }] });
    fixture.componentRef.setInput('current', current);
    fixture.componentRef.setInput('admin', admin);
    const emitted: LibraryQuery[] = [];
    fixture.componentInstance.changed.subscribe((q) => emitted.push(q));
    fixture.detectChanges();
    return { fixture, emitted, el: fixture.nativeElement as HTMLElement };
  }

  it('fills in the current filters and emits the chosen ones', () => {
    const { el, emitted, fixture } = setup({ search: 'tomb', source: 's1', folder: 'Rules/Core' });
    expect((el.querySelector('#lib-search') as HTMLInputElement).value).toBe('tomb');
    expect((el.querySelector('#lib-folder') as HTMLSelectElement).value).toBe('s1:Rules/Core');
    const kind = el.querySelector('#lib-kind') as HTMLSelectElement;
    kind.value = 'map';
    kind.dispatchEvent(new Event('change'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(emitted[0]).toEqual({ search: 'tomb', kind: 'map', source: 's1', folder: 'Rules/Core' });
    expect(el.textContent).not.toContain('Possible duplicates only');
  });

  it('offers the admin filters to admins and resets', () => {
    const { el, emitted } = setup({ duplicates: true }, true);
    expect(el.textContent).toContain('Possible duplicates only');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(emitted[0]).toEqual({ duplicates: true });
    (el.querySelector('button[type="button"]') as HTMLButtonElement).click();
    expect(emitted[1]).toEqual({});
  });
});

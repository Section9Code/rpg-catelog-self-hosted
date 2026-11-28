import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModuleFilters } from '../../services/module.service';
import { SITE_FILTERS } from '../../testing/fixtures';
import { FilterBarComponent } from './filter-bar';

describe('FilterBarComponent', () => {
  let fixture: ComponentFixture<FilterBarComponent>;
  let el: HTMLElement;
  let emitted: ModuleFilters[];

  /**
   * Renders the filter bar with the given applied filters.
   */
  function render(current: ModuleFilters = {}): void {
    fixture = TestBed.createComponent(FilterBarComponent);
    fixture.componentRef.setInput('siteFilters', SITE_FILTERS);
    fixture.componentRef.setInput('currentFilters', current);
    emitted = [];
    fixture.componentInstance.filtersChanged.subscribe((f) => emitted.push(f));
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  /**
   * Picks a value in a select by id and fires its change event.
   */
  function choose(id: string, value: string): void {
    const select = el.querySelector(`#${id}`) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  /**
   * Submits the form.
   */
  function submit(): void {
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
  }

  it('gives every control a label', () => {
    render();
    for (const control of el.querySelectorAll('input, select')) {
      expect(el.querySelector(`label[for="${control.id}"]`)).toBeTruthy();
    }
  });

  it('emits the chosen filters without empty values', () => {
    render();
    const search = el.querySelector('#filter-search') as HTMLInputElement;
    search.value = '  tomb ';
    search.dispatchEvent(new Event('input'));
    choose('filter-system-family', 'D&D');
    choose('filter-level-min', '10');
    submit();
    expect(emitted).toEqual([{ search: 'tomb', systemFamily: 'D&D', levelMin: 10 }]);
  });

  it('narrows systems to the chosen family and clears a system that no longer fits', () => {
    render({ system: 'Shadowdark RPG' });
    choose('filter-system-family', 'D&D');
    const systems = [...(el.querySelectorAll('#filter-system option') as NodeListOf<HTMLOptionElement>)].map((o) => o.value);
    expect(systems).toEqual(['', 'AD&D 1e', 'D&D 5e']);
    submit();
    expect(emitted[0]?.system).toBeUndefined();
  });

  it('fills in the controls from the applied filters and opens advanced ones', () => {
    render({ search: 'x', author: 'Gary Gygax', themes: ['undead'] });
    expect((el.querySelector('#filter-search') as HTMLInputElement).value).toBe('x');
    expect((el.querySelector('#advanced-filters') as HTMLElement).hidden).toBe(false);
    expect(el.textContent).toContain('Undead');
  });

  it('picks themes with the keyboard and removes them', () => {
    render();
    const box = el.querySelector('#filter-theme-search') as HTMLInputElement;
    box.value = 't';
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(box.getAttribute('aria-expanded')).toBe('true');
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    expect(box.getAttribute('aria-activedescendant')).toBe('theme-option-1');
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    submit();
    expect(emitted[0]?.themes).toEqual(['traps']);
    (el.querySelector('button[aria-label="Remove theme Traps"]') as HTMLButtonElement).click();
    submit();
    expect(emitted[1]?.themes).toBeUndefined();
  });

  it('resets everything and emits empty filters', () => {
    render({ search: 'x', themes: ['undead'] });
    const reset = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Reset') as HTMLButtonElement;
    reset.click();
    expect(emitted).toEqual([{}]);
    expect((el.querySelector('#filter-search') as HTMLInputElement).value).toBe('');
  });

  it('toggles the advanced filters', () => {
    render();
    const toggle = el.querySelector('button[aria-controls="advanced-filters"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });
});

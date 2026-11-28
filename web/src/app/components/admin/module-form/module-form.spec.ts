import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StoredModule } from '../../../models/module.model';
import { ModuleInput } from '../../../services/module.service';
import { makeModule } from '../../../testing/fixtures';
import { ModuleFormComponent } from './module-form';

describe('ModuleFormComponent', () => {
  let fixture: ComponentFixture<ModuleFormComponent>;
  let el: HTMLElement;
  let saved: ModuleInput[];

  /**
   * Renders the form for a module, or blank.
   */
  function render(mod: StoredModule | null): void {
    fixture = TestBed.createComponent(ModuleFormComponent);
    fixture.componentRef.setInput('module', mod);
    saved = [];
    fixture.componentInstance.save.subscribe((v) => saved.push(v));
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  /**
   * Finds a button by its exact text.
   */
  function button(text: string): HTMLButtonElement {
    return [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
  }

  /**
   * Types into a field by id.
   */
  function type(id: string, value: string): void {
    const field = el.querySelector(`#${id}`) as HTMLInputElement | HTMLTextAreaElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  /**
   * Submits the form.
   */
  function submit(): void {
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('fills in the fields and saves the edited values', () => {
    render(makeModule());
    expect((el.querySelector('#f-name') as HTMLInputElement).value).toBe('Tomb of Horrors');
    type('f-summary', 'Changed');
    submit();
    expect(saved[0]?.summary).toBe('Changed');
    expect(saved[0]?.module_name).toBe('Tomb of Horrors');
  });

  it('refuses to save without a name and says why', () => {
    render(null);
    submit();
    expect(saved).toHaveLength(0);
    expect(el.textContent).toContain('needs a name');
  });

  it('labels every field', () => {
    render(makeModule({ characters: [{ name: 'A', description: '', role: 'boss', location: '', alignment: 'unknown' }] }));
    for (const field of el.querySelectorAll('input:not([type=checkbox]), select, textarea')) {
      expect(el.querySelector(`label[for="${field.id}"]`), field.id).toBeTruthy();
    }
  });

  it('adds and removes characters', () => {
    render(makeModule());
    (el.querySelector('#tab-characters') as HTMLButtonElement).click();
    fixture.detectChanges();
    button('Add character').click();
    fixture.detectChanges();
    TestBed.tick();
    expect(document.activeElement?.id).toBe('char-name-0');
    type('char-name-0', 'Acererak');
    submit();
    expect(saved[0]?.characters[0]).toMatchObject({ name: 'Acererak', role: 'neutral', alignment: 'unknown' });
    button('Remove Acererak').click();
    submit();
    expect(saved[1]?.characters).toEqual([]);
  });

  it('adds sub locations inside a location', () => {
    render(makeModule());
    button('Add location').click();
    fixture.detectChanges();
    type('loc-name-0', 'Crypt');
    button('Add sub location').click();
    fixture.detectChanges();
    type('sub-name-0-0', 'False door');
    submit();
    expect(saved[0]?.adventure_locations[0]?.sub_locations).toEqual([{ name: 'False door', description: '' }]);
  });

  it('adds and removes themes', () => {
    render(makeModule({ themes: ['undead'] }));
    const box = el.querySelector('#f-theme') as HTMLInputElement;
    box.value = 'traps';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    (el.querySelector('button[aria-label="Remove theme undead"]') as HTMLButtonElement).click();
    submit();
    expect(saved[0]?.themes).toEqual(['traps']);
  });

  it('edits through the JSON tab and stays there when the JSON is broken', () => {
    render(makeModule());
    const json = el.querySelector('#tab-json') as HTMLButtonElement;
    json.click();
    fixture.detectChanges();
    expect(json.getAttribute('aria-selected')).toBe('true');
    const text = el.querySelector('#f-json') as HTMLTextAreaElement;
    expect(JSON.parse(text.value).module_name).toBe('Tomb of Horrors');
    type('f-json', '{ broken');
    (el.querySelector('#tab-details') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(json.getAttribute('aria-selected')).toBe('true');
    expect(el.textContent).toContain('not valid');
    type('f-json', JSON.stringify({ ...JSON.parse(JSON.stringify(makeModule())), module_name: 'From JSON' }));
    (el.querySelector('#tab-details') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((el.querySelector('#f-name') as HTMLInputElement).value).toBe('From JSON');
  });

  it('moves between tabs with the arrow keys', () => {
    render(makeModule());
    const details = el.querySelector('#tab-details') as HTMLButtonElement;
    details.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(el.querySelector('#tab-characters')?.getAttribute('aria-selected')).toBe('true');
    expect(details.getAttribute('tabindex')).toBe('-1');
  });

  it('lists the fields changed by hand', () => {
    render(makeModule({ edited_fields: ['summary', 'module_name'] }));
    expect(el.textContent).toContain('Summary');
    expect(el.textContent).toContain('Module Name');
  });
});

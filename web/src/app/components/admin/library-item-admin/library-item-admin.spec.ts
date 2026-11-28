import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LibraryItem, LibraryItemEdit } from '../../../models/library.model';
import { makeLibraryItem } from '../../../testing/fixtures';
import { LibraryItemAdminComponent } from './library-item-admin';

describe('LibraryItemAdminComponent', () => {
  /**
   * Renders the panel for an item and records its outputs.
   */
  function setup(item: LibraryItem) {
    TestBed.configureTestingModule({ imports: [LibraryItemAdminComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(LibraryItemAdminComponent);
    fixture.componentRef.setInput('item', item);
    const saved: Partial<LibraryItemEdit>[] = [];
    const events: string[] = [];
    fixture.componentInstance.save.subscribe((c) => saved.push(c));
    fixture.componentInstance.treatAsModule.subscribe(() => events.push('treat'));
    fixture.componentInstance.merge.subscribe((id) => events.push(`merge ${id}`));
    fixture.componentInstance.keepBoth.subscribe(() => events.push('keep'));
    fixture.detectChanges();
    return { fixture, saved, events, el: fixture.nativeElement as HTMLElement };
  }

  /** Types a value into an input or select. */
  function setValue(el: HTMLElement, selector: string, value: string): void {
    const control = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input'));
  }

  it('emits only the changed fields, and needs a title', () => {
    const { el, saved, fixture } = setup(makeLibraryItem({ has_text: true, edited_fields: ['title'] }));
    expect(el.textContent).toContain('Kept as you set them: title');
    setValue(el, '#li-author', 'Someone');
    setValue(el, '#li-kind', 'supplement');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(saved).toEqual([{ kind: 'supplement', author: 'Someone' }]);
    setValue(el, '#li-title', '');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(saved).toHaveLength(1);
    expect(el.textContent).toContain('Enter a title.');
    expect((el.querySelector('#li-kind') as HTMLSelectElement).textContent).not.toContain('Adventure');
  });

  it('offers Treat as module for a text file without a module', () => {
    const { el, events } = setup(makeLibraryItem({ has_text: true }));
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Treat as module'))!;
    button.click();
    expect(events).toEqual(['treat']);
  });

  it('locks the kind of a module and links to its editor', () => {
    const { el } = setup(makeLibraryItem({ kind: 'adventure_module', module_id: 'tomb', has_text: true }));
    expect((el.querySelector('#li-kind') as HTMLSelectElement).disabled).toBe(true);
    expect(el.textContent).toContain('Edit the module');
    expect(el.textContent).not.toContain('Treat as module');
  });

  it('offers Merge and Keep both for a possible duplicate', () => {
    const twin = makeLibraryItem({ id: 'ffffffffffffffffffffffff', title: 'Tomb', file_name: 'tomb.pdf', page_count: 32 });
    const { el, events } = setup(makeLibraryItem({ possible_duplicate_of: twin.id, duplicate_of: twin }));
    expect(el.textContent).toContain('This looks like the same book as');
    const buttons = [...el.querySelectorAll('section button')] as HTMLButtonElement[];
    buttons[0]!.click();
    buttons[1]!.click();
    expect(events).toEqual(['merge ffffffffffffffffffffffff', 'keep']);
  });
});

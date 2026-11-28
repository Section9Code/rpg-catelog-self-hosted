import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeLibraryItem } from '../../testing/fixtures';
import { LibraryCardComponent } from './library-card';
import { LibraryItem } from '../../models/library.model';

describe('LibraryCardComponent', () => {
  /**
   * Renders a card for the item.
   */
  function render(item: LibraryItem): HTMLElement {
    TestBed.configureTestingModule({ imports: [LibraryCardComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(LibraryCardComponent);
    fixture.componentRef.setInput('item', item);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the kind, title, system and folder, linking to the library page', () => {
    const el = render(makeLibraryItem());
    expect(el.textContent).toContain('Rulebook');
    expect(el.textContent).toContain('Core Rules');
    expect(el.textContent).toContain('D&D 5e');
    expect(el.textContent).toContain('Rules');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/library/abcdefabcdefabcdefabcdef');
    expect(el.querySelector('img')!.getAttribute('src')).toContain('placeholder-cover');
  });

  it('links a module to its module page and flags a duplicate', () => {
    const el = render(makeLibraryItem({ kind: 'adventure_module', module_id: 'tomb', possible_duplicate_of: 'x', cover_image_thumb: 'images/items/a/cover_thumb.webp' }));
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/modules/tomb');
    expect(el.textContent).toContain('Possible duplicate');
    expect(el.querySelector('img')!.getAttribute('src')).toContain('/files/images/items/a/cover_thumb.webp');
  });
});

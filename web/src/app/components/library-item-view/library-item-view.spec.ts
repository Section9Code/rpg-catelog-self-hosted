import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LibraryItem } from '../../models/library.model';
import { Source } from '../../models/source.model';
import { makeLibraryItem, makeSource } from '../../testing/fixtures';
import { LibraryItemViewComponent } from './library-item-view';

describe('LibraryItemViewComponent', () => {
  /**
   * Renders the view for an item and optional sources.
   */
  function render(item: LibraryItem, sources: Source[] = []): HTMLElement {
    TestBed.configureTestingModule({ imports: [LibraryItemViewComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(LibraryItemViewComponent);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('sources', sources);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the fields and where the file is, without source names for visitors', () => {
    const el = render(makeLibraryItem());
    expect(el.querySelector('h1')!.textContent).toContain('Core Rules');
    expect(el.textContent).toContain('Rulebook');
    expect(el.textContent).toContain('core.pdf (25 MB)');
    expect(el.textContent).toContain('Rules/core.pdf');
    expect(el.textContent).toContain('No cover');
    expect(el.textContent).not.toContain('Open in Drive');
  });

  it('names sources, links Drive files and flags missing copies for admins', () => {
    const el = render(
      makeLibraryItem({
        module_id: 'core',
        cover_image: 'images/items/a/cover.png',
        locations: [
          { source_id: '111111111111111111111111', key: 'driveId123', folder: '', name: 'core.pdf' },
          { source_id: '222222222222222222222222', key: 'x/core.pdf', folder: 'x', name: 'core.pdf', missing: true },
        ],
      }),
      [makeSource(), makeSource({ id: '222222222222222222222222', type: 'sftp', name: 'NAS' })],
    );
    expect(el.textContent).toContain('My Drive:');
    expect(el.querySelector('a[target="_blank"]')!.getAttribute('href')).toBe('https://drive.google.com/file/d/driveId123/view');
    expect(el.textContent).toContain('NAS:');
    expect(el.textContent).toContain('(missing)');
    expect(el.querySelector('img')!.getAttribute('alt')).toBe('Cover of Core Rules');
    expect(el.textContent).toContain('Open the module page');
  });
});

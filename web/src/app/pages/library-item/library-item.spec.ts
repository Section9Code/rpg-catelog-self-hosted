import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { LibraryService } from '../../services/library.service';
import { SourceService } from '../../services/source.service';
import { makeLibraryItem, makeSource } from '../../testing/fixtures';
import { LibraryItemPage } from './library-item';

/** The page's protected handlers. */
interface Handlers {
  onSave(changes: object): void;
  onTreatAsModule(): void;
  onMerge(into: string): void;
  onKeepBoth(): void;
}

describe('LibraryItemPage', () => {
  /**
   * Builds the page for item "abc" over fake services.
   */
  function setup(admin: boolean, overrides: Partial<Record<keyof LibraryService, unknown>> = {}) {
    const library = {
      get: vi.fn(() => of(makeLibraryItem({ has_text: true }))),
      update: vi.fn(() => of(makeLibraryItem())),
      treatAsModule: vi.fn(() => of({ module_id: 'core_rules' })),
      merge: vi.fn(() => of(makeLibraryItem())),
      keepBoth: vi.fn(() => of(makeLibraryItem())),
      ...overrides,
    };
    const sources = { list: vi.fn(() => of([makeSource()])) };
    TestBed.configureTestingModule({
      imports: [LibraryItemPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'abc' })) } },
        { provide: LibraryService, useValue: library },
        { provide: SourceService, useValue: sources },
        { provide: AuthService, useValue: { isAdmin: signal(admin) } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LibraryItemPage);
    fixture.detectChanges();
    return { fixture, library, sources, navigate, page: fixture.componentInstance as unknown as Handlers, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the item to visitors without admin tools', () => {
    const { el, sources, library } = setup(false);
    expect(library.get).toHaveBeenCalledWith('abc');
    expect(el.querySelector('h1')!.textContent).toContain('Core Rules');
    expect(el.textContent).not.toContain('Catalog fields');
    expect(sources.list).not.toHaveBeenCalled();
  });

  it('gives admins the tools and reloads after a save', () => {
    const { el, page, library, fixture } = setup(true);
    expect(el.textContent).toContain('Catalog fields');
    expect(el.textContent).toContain('My Drive:');
    page.onSave({ title: 'X' });
    fixture.detectChanges();
    expect(library.update).toHaveBeenCalledWith('abcdefabcdefabcdefabcdef', { title: 'X' });
    expect(library.get).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('Saved.');
    page.onKeepBoth();
    expect(library.keepBoth).toHaveBeenCalled();
  });

  it('opens the module after Treat as module, and the twin after Merge', () => {
    const { page, navigate } = setup(true);
    page.onTreatAsModule();
    expect(navigate).toHaveBeenCalledWith(['/admin/modules', 'core_rules']);
    page.onMerge('ffffffffffffffffffffffff');
    expect(navigate).toHaveBeenCalledWith(['/library', 'ffffffffffffffffffffffff']);
  });

  it('shows API errors and a missing item', () => {
    const { page, el, fixture } = setup(true, {
      merge: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'Both items have a module' } }))),
    });
    page.onMerge('x');
    fixture.detectChanges();
    expect(el.textContent).toContain('Both items have a module');
    TestBed.resetTestingModule();
    const missing = setup(false, { get: vi.fn(() => throwError(() => new Error('404'))) });
    expect(missing.el.textContent).toContain('Item not found');
  });
});

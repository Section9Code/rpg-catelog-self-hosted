import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { FileLink } from '../../models/library.model';
import { LibraryService } from '../../services/library.service';
import { PdfLoaderService } from '../../services/pdf-loader.service';
import { makeLibraryItem } from '../../testing/fixtures';
import { LibraryReaderPage, TEXT_CHUNK } from './library-reader';

const LINK: FileLink = {
  file_url: '/api/library/abc/file?t=tok',
  download_url: '/api/library/abc/file?download=1&t=tok',
  text_download_url: '/api/library/abc/text?download=1&t=tok',
  text_token: 'tok',
  mime_type: 'application/pdf',
  file_name: 'core.pdf',
  has_text: true,
  text_length: 120_000,
};

/** The page's protected handlers. */
interface Handlers {
  selectTab(tab: 'file' | 'text'): void;
  onPage(page: number): void;
  loadMoreText(): void;
  onTabKey(e: KeyboardEvent): void;
}

describe('LibraryReaderPage', () => {
  /**
   * Builds the page for item abc with the given query params and fake services.
   */
  function setup(query: Record<string, string> = {}, overrides: Partial<Record<keyof LibraryService, unknown>> = {}) {
    const library = {
      get: vi.fn(() => of(makeLibraryItem({ id: 'abc' }))),
      link: vi.fn(() => of(LINK)),
      text: vi.fn(() => of({ id: 'abc', title: 'Core', offset: 0, length: TEXT_CHUNK, total: 120_000, text: 'Chapter one' })),
      ...overrides,
    };
    const query$ = new BehaviorSubject(convertToParamMap(query));
    TestBed.configureTestingModule({
      imports: [LibraryReaderPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'abc' })), queryParamMap: query$ } },
        { provide: LibraryService, useValue: library },
        { provide: PdfLoaderService, useValue: { open: () => new Promise(() => {}) } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LibraryReaderPage);
    fixture.detectChanges();
    return { fixture, library, navigate, query$, page: fixture.componentInstance as unknown as Handlers, el: fixture.nativeElement as HTMLElement };
  }

  it('opens a PDF in the viewer with download links', () => {
    const { el } = setup({ page: '42' });
    expect(el.querySelector('h1')!.textContent).toContain('Core Rules');
    expect(el.querySelector('app-pdf-viewer')).not.toBeNull();
    expect((el.querySelector('#pdf-page') as HTMLInputElement).value).toBe('42');
    expect(el.querySelector('a[download]')!.getAttribute('href')).toBe(LINK.download_url);
    expect(el.querySelector('#tab-file')!.getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the page and tab in the URL, and loads the text in parts', () => {
    const { page, navigate, library, fixture, el, query$ } = setup();
    page.onPage(7);
    expect(navigate.mock.calls[0]![1]).toMatchObject({ queryParams: { page: 7 }, queryParamsHandling: 'merge' });
    page.selectTab('text');
    query$.next(convertToParamMap({ tab: 'text' }));
    fixture.detectChanges();
    expect(library.text).toHaveBeenCalledWith('abc', 'tok', 0, TEXT_CHUNK);
    expect(el.querySelector('pre')!.textContent).toContain('Chapter one');
    page.loadMoreText();
    expect(library.text).toHaveBeenLastCalledWith('abc', 'tok', 'Chapter one'.length, TEXT_CHUNK);
    page.onTabKey(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(navigate.mock.calls.at(-1)![1]).toMatchObject({ queryParams: { tab: null } });
  });

  it('shows images full size and offers other files as downloads', () => {
    const image = setup({}, { link: vi.fn(() => of({ ...LINK, mime_type: 'image/png', has_text: false })) });
    expect(image.el.querySelector('img')!.getAttribute('src')).toBe(LINK.file_url);
    TestBed.resetTestingModule();
    const other = setup({ tab: 'text' }, { link: vi.fn(() => of({ ...LINK, mime_type: 'application/zip', has_text: false, text_download_url: null })) });
    expect(other.el.textContent).toContain('This file has no text.');
  });

  it('asks visitors to log in when files are private', () => {
    const { el } = setup({}, { link: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 401 }))) });
    expect(el.textContent).toContain('Log in to read this');
  });
});

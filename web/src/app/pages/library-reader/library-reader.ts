import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { PdfViewerComponent } from '../../components/pdf-viewer/pdf-viewer';
import { TextViewerComponent } from '../../components/text-viewer/text-viewer';
import { apiErrorMessage } from '../../lib/api-error';
import { FileLink, LibraryItem } from '../../models/library.model';
import { LibraryService } from '../../services/library.service';

/** Characters of text loaded per step. */
export const TEXT_CHUNK = 50_000;

/** What the page shows. */
type ReaderState =
  | { status: 'loading' }
  | { status: 'login' }
  | { status: 'error'; message: string }
  | { status: 'ready'; item: LibraryItem; link: FileLink };

/**
 * Reads one library item in the app: PDFs in a page viewer (the page is in the URL, so
 * /library/:id/read?page=42 opens page 42), images full size, and the book's text in a Text tab.
 */
@Component({
  selector: 'app-library-reader-page',
  imports: [PdfViewerComponent, TextViewerComponent, RouterLink],
  templateUrl: './library-reader.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryReaderPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(LibraryService);

  private readonly query = toSignal(this.route.queryParamMap, { initialValue: null });
  /** The page in the URL. */
  protected readonly page = computed(() => Math.max(Number(this.query()?.get('page')) || 1, 1));
  /** The tab in the URL: the file or its text. */
  protected readonly tab = computed<'file' | 'text'>(() => (this.query()?.get('tab') === 'text' ? 'text' : 'file'));

  protected readonly state = signal<ReaderState>({ status: 'loading' });
  protected readonly text = signal('');
  protected readonly textTotal = signal(0);
  protected readonly textLoading = signal(false);
  protected readonly textError = signal('');

  /** How the file is shown. */
  protected readonly view = computed(() => {
    const s = this.state();
    if (s.status !== 'ready') return 'none';
    if (s.link.mime_type === 'application/pdf') return 'pdf';
    if (s.link.mime_type.startsWith('image/')) return 'image';
    return 'other';
  });

  /**
   * Loads the item and its file links for the id in the URL.
   */
  constructor() {
    this.route.paramMap
      .pipe(
        map((p) => p.get('id') ?? ''),
        switchMap((id) =>
          forkJoin({ item: this.library.get(id), link: this.library.link(id) }).pipe(
            map(({ item, link }): ReaderState => ({ status: 'ready', item, link })),
            catchError((err: unknown) =>
              of<ReaderState>(
                err instanceof HttpErrorResponse && err.status === 401
                  ? { status: 'login' }
                  : { status: 'error', message: apiErrorMessage(err, 'This item could not be opened.') },
              ),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((s) => {
        this.state.set(s);
        this.text.set('');
        this.textTotal.set(s.status === 'ready' ? s.link.text_length : 0);
        if (s.status === 'ready' && this.tab() === 'text') this.loadMoreText();
      });
  }

  /**
   * Switches tab, keeping the page, and loads the first part of the text when needed.
   */
  protected selectTab(tab: 'file' | 'text'): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: tab === 'text' ? 'text' : null }, queryParamsHandling: 'merge', replaceUrl: true });
    if (tab === 'text' && !this.text()) this.loadMoreText();
  }

  /**
   * Moves arrow keys across the tabs, as the ARIA tabs pattern asks.
   */
  protected onTabKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = this.tab() === 'file' ? 'text' : 'file';
    this.selectTab(next);
    if (typeof document !== 'undefined') document.getElementById(`tab-${next}`)?.focus();
  }

  /**
   * Puts the PDF page in the URL, so it can be shared or bookmarked.
   */
  protected onPage(page: number): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page: page > 1 ? page : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /**
   * Loads the next part of the text.
   */
  protected loadMoreText(): void {
    const s = this.state();
    if (s.status !== 'ready' || !s.link.has_text || this.textLoading()) return;
    this.textLoading.set(true);
    this.library.text(s.item.id, s.link.text_token, this.text().length, TEXT_CHUNK).subscribe({
      next: (slice) => {
        this.text.update((t) => t + slice.text);
        this.textTotal.set(slice.total);
        this.textLoading.set(false);
      },
      error: (err: unknown) => {
        this.textLoading.set(false);
        this.textError.set(apiErrorMessage(err, 'The text could not be loaded.'));
      },
    });
  }
}

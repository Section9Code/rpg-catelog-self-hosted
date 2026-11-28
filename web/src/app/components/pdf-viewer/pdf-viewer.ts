import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { PdfDocument, PdfLoaderService } from '../../services/pdf-loader.service';

/**
 * Shows one page of a PDF at a time, fitted to the width, with previous and next buttons and a
 * page number box. The page comes from the parent (the URL), and changes are emitted back.
 */
@Component({
  selector: 'app-pdf-viewer',
  templateUrl: './pdf-viewer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class PdfViewerComponent {
  /** URL of the PDF. */
  readonly url = input.required<string>();
  /** Page to show, from 1. */
  readonly page = input(1);
  /** Title, for the page image's label. */
  readonly title = input('');
  /** Emitted with the page the reader moves to. */
  readonly pageChange = output<number>();

  private readonly loader = inject(PdfLoaderService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly pageCount = signal(0);
  protected readonly shown = signal(0);
  protected readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');

  private doc: PdfDocument | null = null;
  private renderTask: { cancel(): void } | null = null;

  /**
   * Opens the PDF when the URL changes and draws the page when the page changes.
   */
  constructor() {
    effect(() => {
      const url = this.url();
      untracked(() => void this.load(url));
    });
    effect(() => {
      const page = this.page();
      if (this.pageCount() > 0) untracked(() => void this.draw(page));
    });
    inject(DestroyRef).onDestroy(() => {
      this.renderTask?.cancel();
      void this.doc?.destroy();
    });
  }

  /**
   * Moves to a page, kept within the book.
   */
  protected go(page: number): void {
    const count = this.pageCount();
    if (!count || !Number.isFinite(page)) return;
    const target = Math.min(Math.max(Math.round(page), 1), count);
    if (target !== this.shown()) this.pageChange.emit(target);
  }

  /**
   * Reads the page number box when the reader presses Enter or leaves it.
   */
  protected onPageInput(event: Event): void {
    this.go(Number((event.target as HTMLInputElement).value));
  }

  /**
   * Loads the document; the page effect then draws the current page.
   */
  private async load(url: string): Promise<void> {
    this.status.set('loading');
    this.pageCount.set(0);
    try {
      await this.doc?.destroy();
      this.doc = await this.loader.open(url);
      // Setting the count runs the page effect, which draws the page.
      this.pageCount.set(this.doc.numPages);
    } catch (err) {
      this.status.set('error');
      this.error.set((err as Error).message || 'The PDF could not be opened.');
    }
  }

  /**
   * Draws one page, fitted to the width of the viewer and sharp on high density screens.
   */
  private async draw(requested: number): Promise<void> {
    if (!this.doc) return;
    const page = Math.min(Math.max(requested, 1), this.doc.numPages);
    this.renderTask?.cancel();
    try {
      const pdfPage = await this.doc.getPage(page);
      const width = Math.min((this.host.nativeElement as HTMLElement).clientWidth || 800, 1000);
      const base = pdfPage.getViewport({ scale: 1 });
      const ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const viewport = pdfPage.getViewport({ scale: (width / base.width) * ratio });
      const canvas = this.canvas().nativeElement;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(viewport.width / ratio)}px`;
      const task = pdfPage.render({ canvas, viewport });
      this.renderTask = task;
      await task.promise;
      this.shown.set(page);
      this.status.set('ready');
    } catch (err) {
      if ((err as Error).name === 'RenderingCancelledException') return;
      this.status.set('error');
      this.error.set((err as Error).message || 'The page could not be drawn.');
    }
  }
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Shows a book's text (markdown as plain text), with a button to load the next part of a long book.
 */
@Component({
  selector: 'app-text-viewer',
  templateUrl: './text-viewer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class TextViewerComponent {
  /** The text loaded so far. */
  readonly text = input.required<string>();
  /** How long the whole text is. */
  readonly total = input(0);
  /** True while the next part loads. */
  readonly loading = input(false);
  /** Emitted to load the next part. */
  readonly more = output<void>();

  /** Whether part of the text is still to load. */
  protected readonly hasMore = computed(() => this.text().length < this.total());
  /** How much is loaded, in percent. */
  protected readonly percent = computed(() => (this.total() ? Math.round((100 * this.text().length) / this.total()) : 100));
}

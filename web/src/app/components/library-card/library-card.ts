import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PLACEHOLDER_COVER, imageUrl } from '../../lib/image-url';
import { KIND_LABELS } from '../../lib/library-labels';
import { LibraryItem } from '../../models/library.model';

/**
 * A card for one library item: cover, kind badge, title, system and folder.
 * A module links to its full page; anything else to its library page.
 */
@Component({
  selector: 'app-library-card',
  imports: [RouterLink, NgOptimizedImage],
  templateUrl: './library-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
})
export class LibraryCardComponent {
  /** The item to show. */
  readonly item = input.required<LibraryItem>();
  /** Loads the cover eagerly, for cards at the top of the page. */
  readonly priority = input(false);

  /** True once the cover failed to load. */
  private readonly coverFailed = signal(false);

  /** URL of the cover thumbnail, or the placeholder. */
  protected readonly cover = computed(() => (this.coverFailed() ? PLACEHOLDER_COVER : imageUrl(this.item().cover_image_thumb)));
  /** The kind in words. */
  protected readonly kindLabel = computed(() => KIND_LABELS[this.item().kind] ?? 'Other');
  /** Where the card links. */
  protected readonly link = computed(() => {
    const item = this.item();
    return item.module_id ? ['/modules', item.module_id] : ['/library', item.id];
  });
  /** The folder of the first location, if any. */
  protected readonly folder = computed(() => this.item().locations.find((l) => l.folder)?.folder ?? '');

  /**
   * Swaps in the placeholder when the cover cannot be loaded.
   */
  protected onCoverError(): void {
    this.coverFailed.set(true);
  }
}

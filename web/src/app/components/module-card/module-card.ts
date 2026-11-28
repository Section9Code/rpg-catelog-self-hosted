import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PLACEHOLDER_COVER, imageUrl } from '../../lib/image-url';
import { formatLabel } from '../../lib/labels';
import { GameModule } from '../../models/module.model';

/**
 * A card linking to one module: cover, system, level, title, type, themes, summary and counts.
 */
@Component({
  selector: 'app-module-card',
  imports: [RouterLink, NgOptimizedImage],
  templateUrl: './module-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleCardComponent {
  /** The module to show. */
  readonly mod = input.required<GameModule>();
  /** Loads the cover eagerly, for cards at the top of the page. */
  readonly priority = input(false);

  /** True once the cover failed to load, so the placeholder is shown instead. */
  private readonly coverFailed = signal(false);

  /** URL of the cover thumbnail, or the placeholder. */
  protected readonly cover = computed(() =>
    this.coverFailed() ? PLACEHOLDER_COVER : imageUrl(this.mod().cover_image_thumb),
  );
  /** The adventure type in words. */
  protected readonly typeLabel = computed(() => formatLabel(this.mod().adventure_type));
  /** The first two themes. */
  protected readonly topThemes = computed(() => this.mod().themes.slice(0, 2));

  /**
   * Swaps in the placeholder when the cover image cannot be loaded.
   */
  protected onCoverError(): void {
    this.coverFailed.set(true);
  }
}

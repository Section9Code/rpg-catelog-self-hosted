import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PLACEHOLDER_COVER, imageUrl } from '../../lib/image-url';
import { formatLabel } from '../../lib/labels';
import { GameModule } from '../../models/module.model';

/**
 * The full write up of one module: header, purchase links, summaries, characters, locations,
 * rumours, hooks and GM notes. Spoiler sections start hidden.
 */
@Component({
  selector: 'app-module-detail-view',
  imports: [RouterLink, NgOptimizedImage],
  templateUrl: './module-detail-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleDetailViewComponent {
  /** The module to show. */
  readonly mod = input.required<GameModule>();
  /** Shows an Edit link to the admin editor. */
  readonly isAdmin = input(false);

  protected readonly showGmSummary = signal(false);
  protected readonly showGmNotes = signal(false);
  protected readonly showAdventureNotes = signal(false);
  protected readonly showRumourTruth = signal(false);
  protected readonly expandedLocations = signal<ReadonlySet<string>>(new Set());
  private readonly coverFailed = signal(false);

  /** URL of the full cover, falling back to the thumbnail and then the placeholder. */
  protected readonly cover = computed(() => {
    if (this.coverFailed()) return PLACEHOLDER_COVER;
    const m = this.mod();
    return imageUrl(m.cover_image || m.cover_image_thumb);
  });

  /** The library item the module came from, for the Read the book link. */
  protected readonly libraryItemId = computed(() => (this.mod() as GameModule & { library_item_id?: string }).library_item_id ?? null);

  protected readonly formatLabel = formatLabel;

  /**
   * Shows or hides the sub locations of one location.
   */
  protected toggleLocation(name: string): void {
    this.expandedLocations.update((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  /**
   * Swaps in the placeholder when the cover cannot be loaded.
   */
  protected onCoverError(): void {
    this.coverFailed.set(true);
  }

  /**
   * Returns the badge colours for a character role. All pairs pass WCAG AA contrast.
   */
  protected roleBadgeClass(role: string): string {
    switch (role) {
      case 'villain':
      case 'boss':
        return 'bg-red-50 text-red-800 border border-red-200';
      case 'ally':
      case 'quest_giver':
        return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
      case 'mysterious':
        return 'bg-violet-50 text-violet-800 border border-violet-200';
      default:
        return 'bg-[var(--color-parchment-dark)] text-[var(--color-ink-light)] border border-[var(--color-border-light)]';
    }
  }
}

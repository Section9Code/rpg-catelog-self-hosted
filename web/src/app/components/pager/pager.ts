import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Previous and next buttons for a paged list, with "Page x of y".
 */
@Component({
  selector: 'app-pager',
  templateUrl: './pager.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PagerComponent {
  /** The current page, from 1. */
  readonly page = input.required<number>();
  /** How many items one page holds. */
  readonly pageSize = input.required<number>();
  /** How many items there are in all. */
  readonly total = input.required<number>();
  /** Emitted with the page to go to. */
  readonly pageChange = output<number>();

  /** Number of pages, at least 1. */
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
}

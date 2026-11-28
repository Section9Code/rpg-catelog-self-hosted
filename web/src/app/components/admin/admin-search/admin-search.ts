import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';

/** Which modules the admin list shows. */
export type PublishFilter = 'all' | 'published' | 'unpublished';

/** A search on the admin module list. */
export interface AdminSearch {
  search: string;
  status: PublishFilter;
}

/**
 * Search box and published filter for the admin module list.
 */
@Component({
  selector: 'app-admin-search',
  imports: [ReactiveFormsModule],
  templateUrl: './admin-search.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSearchComponent {
  /** The search currently applied. */
  readonly current = input<AdminSearch>({ search: '', status: 'all' });
  /** Emitted with the new search. */
  readonly searchChange = output<AdminSearch>();

  protected readonly form = inject(NonNullableFormBuilder).group({ search: '', status: 'all' as PublishFilter });

  /**
   * Fills the controls from the applied search.
   */
  constructor() {
    effect(() => this.form.setValue({ ...this.current() }));
  }

  /**
   * Emits the search.
   */
  protected submit(): void {
    const v = this.form.getRawValue();
    this.searchChange.emit({ search: v.search.trim(), status: v.status });
  }
}

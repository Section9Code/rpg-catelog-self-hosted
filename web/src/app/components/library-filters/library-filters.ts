import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { KIND_LABELS } from '../../lib/library-labels';
import { LIBRARY_KINDS, LibraryFacets, LibraryKind, LibraryQuery } from '../../models/library.model';

/**
 * Search and filter controls for the library: words, kind, system and folder. Admins also get
 * full text search and a possible duplicates filter. Emits the chosen filters on submit or reset.
 */
@Component({
  selector: 'app-library-filters',
  imports: [ReactiveFormsModule],
  templateUrl: './library-filters.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LibraryFiltersComponent {
  /** Systems and folders in use. */
  readonly facets = input<LibraryFacets>({ systems: [], folders: [] });
  /** The filters in use, to fill in the controls. */
  readonly current = input<LibraryQuery>({});
  /** Shows the admin only filters. */
  readonly admin = input(false);
  /** Emitted with the chosen filters. */
  readonly changed = output<LibraryQuery>();

  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly form = this.fb.group({
    search: '',
    kind: '' as LibraryKind | '',
    system: '',
    folder: '',
    text: false,
    duplicates: false,
  });

  protected readonly kinds = LIBRARY_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }));

  /** Folder choices; the value is source id and folder joined by a colon. */
  protected readonly folders = computed(() =>
    this.facets().folders.map((f) => ({ value: `${f.source_id}:${f.folder}`, label: f.folder })),
  );

  /**
   * Keeps the controls in step with the filters passed in.
   */
  constructor() {
    effect(() => {
      const q = this.current();
      this.form.setValue(
        {
          search: q.search ?? '',
          kind: q.kind ?? '',
          system: q.system ?? '',
          folder: q.source && q.folder ? `${q.source}:${q.folder}` : '',
          text: q.text ?? false,
          duplicates: q.duplicates ?? false,
        },
        { emitEvent: false },
      );
    });
  }

  /**
   * Emits the filters in the form.
   */
  protected onSubmit(): void {
    const v = this.form.getRawValue();
    const query: LibraryQuery = {};
    if (v.search.trim()) query.search = v.search.trim();
    if (v.kind) query.kind = v.kind;
    if (v.system) query.system = v.system;
    if (v.folder) {
      const split = v.folder.indexOf(':');
      query.source = v.folder.slice(0, split);
      query.folder = v.folder.slice(split + 1);
    }
    if (this.admin() && v.text) query.text = true;
    if (this.admin() && v.duplicates) query.duplicates = true;
    this.changed.emit(query);
  }

  /**
   * Clears every filter.
   */
  protected onReset(): void {
    this.form.reset();
    this.changed.emit({});
  }
}

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { KIND_LABELS } from '../../../lib/library-labels';
import { LIBRARY_KINDS, LibraryItem, LibraryItemEdit, LibraryKind } from '../../../models/library.model';

/**
 * Admin tools for one library item: edit its catalog fields, make it a module, and settle a
 * possible duplicate with Merge or Keep both. Emits each action for the page to carry out.
 */
@Component({
  selector: 'app-library-item-admin',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './library-item-admin.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LibraryItemAdminComponent {
  /** The item, with its admin fields. */
  readonly item = input.required<LibraryItem>();
  /** True while an action is running. */
  readonly busy = input(false);
  /** Emitted with the changed fields. */
  readonly save = output<Partial<LibraryItemEdit>>();
  /** Emitted to make the item a module. */
  readonly treatAsModule = output<void>();
  /** Emitted with the id of the item to merge into. */
  readonly merge = output<string>();
  /** Emitted to keep a possible duplicate as its own item. */
  readonly keepBoth = output<void>();

  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly form = this.fb.group({
    title: ['', Validators.required],
    kind: 'other' as LibraryKind,
    system: '',
    publisher: '',
    author: '',
  });

  /** Kinds the select offers. A module's kind is fixed, and Treat as module makes one. */
  protected readonly kinds = computed(() =>
    LIBRARY_KINDS.filter((k) => k !== 'adventure_module' || this.item().kind === 'adventure_module').map((value) => ({
      value,
      label: KIND_LABELS[value],
    })),
  );
  /** Whether Treat as module is offered. */
  protected readonly canTreatAsModule = computed(() => !this.item().module_id && this.item().has_text === true);
  /** Fields locked by earlier edits, in words. */
  protected readonly locked = computed(() => (this.item().edited_fields ?? []).join(', '));

  /**
   * Fills the form from the item whenever a new one arrives.
   */
  constructor() {
    effect(() => {
      const item = this.item();
      this.form.reset({
        title: item.title,
        kind: item.kind,
        system: item.system ?? '',
        publisher: item.publisher ?? '',
        author: item.author ?? '',
      });
      if (item.module_id) this.form.controls.kind.disable();
      else this.form.controls.kind.enable();
    });
  }

  /**
   * Emits only the fields that changed.
   */
  protected onSave(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const item = this.item();
    const value = this.form.getRawValue();
    const changes: Partial<LibraryItemEdit> = {};
    if (value.title.trim() !== item.title) changes.title = value.title.trim();
    if (!item.module_id && value.kind !== item.kind) changes.kind = value.kind;
    for (const key of ['system', 'publisher', 'author'] as const) {
      if (value[key].trim() !== (item[key] ?? '')) changes[key] = value[key].trim();
    }
    if (Object.keys(changes).length > 0) this.save.emit(changes);
  }
}

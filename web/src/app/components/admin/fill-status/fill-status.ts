import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { sourceLabel } from '../../../lib/job-labels';
import { FieldSource, StoredModule } from '../../../models/module.model';

/** Fields the extraction fills, with the names the editor uses for them. */
export const FIELD_NAMES: Record<string, string> = {
  module_name: 'Name',
  publisher: 'Publisher',
  author: 'Author',
  system: 'System',
  system_family: 'System family',
  level: 'Level',
  summary: 'Summary',
  gm_summary: 'GM summary',
  adventure_type: 'Adventure type',
  themes: 'Themes',
  estimated_sessions: 'Sessions',
  page_count: 'Page count',
  gm_notes: 'GM notes',
  gm_adventure_notes: 'GM adventure notes',
  characters: 'Characters',
  adventure_locations: 'Locations',
  rumours: 'Rumours',
  hooks: 'Hooks',
};

/** One row of the field source list. */
export interface FieldRow {
  field: string;
  name: string;
  source: string;
  sourceKey: FieldSource | undefined;
  locked: boolean;
}

/**
 * Shows how far automatic filling of a module has got and where each field's value came from.
 * Fields you edited are locked against extraction; Unlock lets the next extraction fill them again.
 */
@Component({
  selector: 'app-fill-status',
  host: { class: 'block' },
  templateUrl: './fill-status.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FillStatusComponent {
  /** The module being edited. */
  readonly module = input.required<StoredModule>();
  /** True while a re-extract or unlock request runs. */
  readonly busy = input(false);
  /** Emitted when the admin asks to run the extraction again. */
  readonly reExtract = output<void>();
  /** Emitted with a field name when the admin unlocks it. */
  readonly unlock = output<string>();

  /** True when the module came from a PDF, so it can be extracted again. */
  protected readonly fromPdf = computed(() => !!this.module().library_item_id);

  /** One row per field that has a recorded source or a lock. */
  protected readonly rows = computed<FieldRow[]>(() => {
    const mod = this.module();
    const sources = mod.field_sources ?? {};
    const locked = new Set(mod.edited_fields ?? []);
    return Object.keys(FIELD_NAMES)
      .filter((field) => sources[field] !== undefined || locked.has(field))
      .map((field) => ({
        field,
        name: FIELD_NAMES[field] ?? field,
        source: sourceLabel(sources[field]),
        sourceKey: sources[field],
        locked: locked.has(field) && field !== 'page_count',
      }));
  });
}

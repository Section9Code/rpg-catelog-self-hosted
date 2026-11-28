import { FormArray, FormGroup, NonNullableFormBuilder, Validators } from '@angular/forms';
import {
  AdventureLocation, GameModule, GmNote, Hook, ModuleCharacter, PurchaseLink, Rumour, SubLocation,
} from '../../../models/module.model';
import { ModuleInput } from '../../../services/module.service';

/**
 * Builds the form controls for a title and description pair (hooks and GM notes).
 */
export function noteGroup(fb: NonNullableFormBuilder, v: Partial<GmNote | Hook> = {}) {
  return fb.group({ title: [v.title ?? ''], description: [v.description ?? ''] });
}

/**
 * Builds the form controls for one purchase link.
 */
export function linkGroup(fb: NonNullableFormBuilder, v: Partial<PurchaseLink> = {}) {
  return fb.group({
    retailer: [v.retailer ?? ''],
    url: [v.url ?? '', Validators.required],
    format: [(v.format ?? 'pdf') as PurchaseLink['format']],
  });
}

/**
 * Builds the form controls for one character.
 */
export function characterGroup(fb: NonNullableFormBuilder, v: Partial<ModuleCharacter> = {}) {
  return fb.group({
    name: [v.name ?? '', Validators.required],
    description: [v.description ?? ''],
    role: [(v.role ?? 'neutral') as ModuleCharacter['role']],
    location: [v.location ?? ''],
    alignment: [(v.alignment ?? 'unknown') as ModuleCharacter['alignment']],
  });
}

/**
 * Builds the form controls for one sub location.
 */
export function subLocationGroup(fb: NonNullableFormBuilder, v: Partial<SubLocation> = {}) {
  return fb.group({ name: [v.name ?? '', Validators.required], description: [v.description ?? ''] });
}

/**
 * Builds the form controls for one location and its sub locations.
 */
export function locationGroup(fb: NonNullableFormBuilder, v: Partial<AdventureLocation> = {}) {
  return fb.group({
    name: [v.name ?? '', Validators.required],
    description: [v.description ?? ''],
    type: [(v.type ?? 'other') as AdventureLocation['type']],
    sub_locations: fb.array((v.sub_locations ?? []).map((s) => subLocationGroup(fb, s))),
  });
}

/**
 * Builds the form controls for one rumour.
 */
export function rumourGroup(fb: NonNullableFormBuilder, v: Partial<Rumour> = {}) {
  return fb.group({ text: [v.text ?? '', Validators.required], is_true: [v.is_true ?? false], notes: [v.notes ?? ''] });
}

/**
 * Builds the whole editor form, filled with a module's values (or blank for a new module).
 */
export function buildModuleForm(fb: NonNullableFormBuilder, m: Partial<GameModule & { active: boolean }> = {}) {
  return fb.group({
    module_name: [m.module_name ?? '', Validators.required],
    publisher: [m.publisher ?? ''],
    author: [m.author ?? ''],
    system: [m.system ?? ''],
    system_family: [(m.system_family ?? 'Other') as GameModule['system_family']],
    adventure_type: [(m.adventure_type ?? 'other') as GameModule['adventure_type']],
    estimated_sessions: [m.estimated_sessions ?? ''],
    page_count: [m.page_count ?? 0, Validators.min(0)],
    active: [m.active ?? false],
    level: fb.group({
      min: [m.level?.min ?? 0, Validators.min(0)],
      max: [m.level?.max ?? 0, Validators.min(0)],
      display: [m.level?.display ?? ''],
    }),
    summary: [m.summary ?? ''],
    gm_summary: [m.gm_summary ?? ''],
    themes: [[...(m.themes ?? [])]],
    purchase_links: fb.array((m.purchase_links ?? []).map((l) => linkGroup(fb, l))),
    characters: fb.array((m.characters ?? []).map((c) => characterGroup(fb, c))),
    adventure_locations: fb.array((m.adventure_locations ?? []).map((l) => locationGroup(fb, l))),
    hooks: fb.array((m.hooks ?? []).map((h) => noteGroup(fb, h))),
    rumours: fb.array((m.rumours ?? []).map((r) => rumourGroup(fb, r))),
    gm_notes: fb.array((m.gm_notes ?? []).map((n) => noteGroup(fb, n))),
    gm_adventure_notes: fb.array((m.gm_adventure_notes ?? []).map((n) => noteGroup(fb, n))),
  });
}

/** The editor form's type. */
export type ModuleForm = ReturnType<typeof buildModuleForm>;

/**
 * Replaces every control in a form with values from a module, rebuilding the lists
 * so they have the right number of rows. Used when leaving the JSON tab.
 */
export function resetModuleForm(fb: NonNullableFormBuilder, form: ModuleForm, m: Partial<GameModule & { active: boolean }>): void {
  const fresh = buildModuleForm(fb, m);
  for (const key of Object.keys(fresh.controls) as (keyof ModuleForm['controls'])[]) {
    const control = fresh.controls[key];
    if (control instanceof FormArray) {
      (form as FormGroup).setControl(key, control);
    } else {
      form.controls[key].setValue(control.getRawValue() as never);
    }
  }
}

/**
 * Reads the form as the module input the API expects, with text trimmed.
 */
export function readModuleForm(form: ModuleForm): ModuleInput {
  const v = form.getRawValue();
  return { ...v, module_name: v.module_name.trim(), themes: [...v.themes] };
}

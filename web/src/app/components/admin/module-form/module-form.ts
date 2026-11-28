import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, viewChildren,
} from '@angular/core';
import { FormArray, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { formatLabel } from '../../../lib/labels';
import {
  ADVENTURE_TYPES, ALIGNMENTS, CHARACTER_ROLES, LOCATION_TYPES, PURCHASE_FORMATS, SYSTEM_FAMILIES,
} from '../../../models/module-options';
import { StoredModule } from '../../../models/module.model';
import { ModuleInput } from '../../../services/module.service';
import {
  buildModuleForm, characterGroup, linkGroup, locationGroup, noteGroup, readModuleForm, resetModuleForm, rumourGroup, subLocationGroup,
} from './module-form.builder';

/** The editor's tabs. */
export type EditorTab = 'details' | 'characters' | 'locations' | 'hooks' | 'rumours' | 'gm' | 'json';

/** Lists of title and description pairs in the form. */
type NoteList = 'hooks' | 'gm_notes' | 'gm_adventure_notes';

/** Fields a module can have that are not editable here. */
const SERVER_FIELDS = ['id', 'created_at', 'updated_at', 'cover_image', 'cover_image_thumb', 'library_item_id', 'fill_status', 'field_sources', 'edited_fields'];

/**
 * The seven tab module editor: details, characters, locations, hooks, rumours, GM notes and raw JSON.
 * It holds the form and emits the module input when saved; the page does the saving.
 */
@Component({
  selector: 'app-module-form',
  imports: [ReactiveFormsModule],
  templateUrl: './module-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleFormComponent {
  /** The module to edit, or null for a new one. */
  readonly module = input<StoredModule | null>(null);
  /** True while the page is saving, which disables the Save button. */
  readonly saving = input(false);
  /** Emitted with the form's values when the user saves. */
  readonly save = output<ModuleInput>();

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly form = buildModuleForm(this.fb);

  protected readonly tabs: { id: EditorTab; label: string }[] = [
    { id: 'details', label: 'Details' },
    { id: 'characters', label: 'Characters' },
    { id: 'locations', label: 'Locations' },
    { id: 'hooks', label: 'Hooks' },
    { id: 'rumours', label: 'Rumours' },
    { id: 'gm', label: 'GM' },
    { id: 'json', label: 'JSON' },
  ];
  protected readonly activeTab = signal<EditorTab>('details');
  /** The JSON tab's text. */
  protected readonly jsonText = signal('');
  /** Why the JSON or the form could not be used, shown to the user. */
  protected readonly formError = signal<string | null>(null);
  /** Fields the user has changed by hand on earlier saves. */
  protected readonly editedFields = computed(() => new Set(this.module()?.edited_fields ?? []));

  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  protected readonly systemFamilies = SYSTEM_FAMILIES;
  protected readonly adventureTypes = ADVENTURE_TYPES;
  protected readonly roles = CHARACTER_ROLES;
  protected readonly alignments = ALIGNMENTS;
  protected readonly locationTypes = LOCATION_TYPES;
  protected readonly purchaseFormats = PURCHASE_FORMATS;
  protected readonly formatLabel = formatLabel;

  /**
   * Fills the form whenever a different module arrives.
   */
  constructor() {
    effect(() => {
      const m = this.module();
      resetModuleForm(this.fb, this.form, m ?? {});
      this.form.markAsPristine();
      this.formError.set(null);
    });
  }

  /**
   * Switches tab. Entering JSON writes the form out as text; leaving it reads the text back,
   * and stays on JSON when the text is not valid.
   */
  protected selectTab(tab: EditorTab): void {
    const current = this.activeTab();
    if (tab === current) return;
    if (current === 'json' && !this.applyJson()) return;
    if (tab === 'json') this.jsonText.set(JSON.stringify(readModuleForm(this.form), null, 2));
    this.formError.set(null);
    this.activeTab.set(tab);
  }

  /**
   * Moves between tabs with the arrow, Home and End keys, as the ARIA tabs pattern expects.
   */
  protected onTabKeydown(event: KeyboardEvent, index: number): void {
    const last = this.tabs.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const tab = this.tabs[next];
    if (!tab) return;
    this.selectTab(tab.id);
    if (this.activeTab() === tab.id) this.tabButtons()[next]?.nativeElement.focus();
  }

  /**
   * Reads the JSON tab's text into the form. Returns false, with an error shown, when it cannot.
   */
  private applyJson(): boolean {
    let parsed: unknown;
    try {
      parsed = JSON.parse(this.jsonText());
    } catch (err) {
      this.formError.set(`The JSON is not valid: ${(err as Error).message}`);
      return false;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      this.formError.set('The JSON must be an object with the module fields.');
      return false;
    }
    const data = { ...(parsed as Record<string, unknown>) };
    for (const key of SERVER_FIELDS) delete data[key];
    resetModuleForm(this.fb, this.form, data);
    this.form.markAsDirty();
    return true;
  }

  /**
   * Updates the JSON text as the user types.
   */
  protected onJsonInput(event: Event): void {
    this.jsonText.set((event.target as HTMLTextAreaElement).value);
  }

  /**
   * Pretty prints the JSON text.
   */
  protected formatJson(): void {
    if (this.applyJson()) this.jsonText.set(JSON.stringify(readModuleForm(this.form), null, 2));
  }

  /**
   * Checks the form and emits it for saving. Points at the first problem when it is not valid.
   */
  protected submit(): void {
    if (this.activeTab() === 'json' && !this.applyJson()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set(this.describeFirstError());
      return;
    }
    this.formError.set(null);
    this.save.emit(readModuleForm(this.form));
  }

  /**
   * Describes the first invalid field in words, naming its tab.
   */
  private describeFirstError(): string {
    const c = this.form.controls;
    if (c.module_name.invalid) return 'Details: the module needs a name.';
    if (c.page_count.invalid || c.level.invalid) return 'Details: page count and levels cannot be negative.';
    if (c.purchase_links.invalid) return 'Details: every purchase link needs a URL.';
    if (c.characters.invalid) return 'Characters: every character needs a name.';
    if (c.adventure_locations.invalid) return 'Locations: every location and sub location needs a name.';
    if (c.rumours.invalid) return 'Rumours: every rumour needs its text.';
    return 'Some fields are not valid.';
  }

  // ── Themes ─────────────────────────────────────────────────────────

  /**
   * Adds the typed theme, ignoring blanks and repeats, and clears the box.
   */
  protected addTheme(box: HTMLInputElement): void {
    const theme = box.value.trim();
    const themes = this.form.controls.themes;
    if (theme && !themes.value.includes(theme)) {
      themes.setValue([...themes.value, theme]);
      themes.markAsDirty();
    }
    box.value = '';
  }

  /**
   * Adds the typed theme when Enter is pressed, instead of submitting the form.
   */
  protected onThemeKeydown(event: KeyboardEvent, box: HTMLInputElement): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.addTheme(box);
    }
  }

  /**
   * Removes a theme.
   */
  protected removeTheme(theme: string): void {
    const themes = this.form.controls.themes;
    themes.setValue(themes.value.filter((t) => t !== theme));
    themes.markAsDirty();
  }

  // ── Lists ──────────────────────────────────────────────────────────

  /**
   * Adds an empty purchase link.
   */
  protected addLink(): void {
    this.form.controls.purchase_links.push(linkGroup(this.fb));
    this.focusNew(`link-retailer-${this.form.controls.purchase_links.length - 1}`);
  }

  /**
   * Adds an empty character.
   */
  protected addCharacter(): void {
    this.form.controls.characters.push(characterGroup(this.fb));
    this.focusNew(`char-name-${this.form.controls.characters.length - 1}`);
  }

  /**
   * Adds an empty location.
   */
  protected addLocation(): void {
    this.form.controls.adventure_locations.push(locationGroup(this.fb));
    this.focusNew(`loc-name-${this.form.controls.adventure_locations.length - 1}`);
  }

  /**
   * Adds an empty sub location to a location.
   */
  protected addSubLocation(locationIndex: number): void {
    const subs = this.form.controls.adventure_locations.at(locationIndex).controls.sub_locations;
    subs.push(subLocationGroup(this.fb));
    this.focusNew(`sub-name-${locationIndex}-${subs.length - 1}`);
  }

  /**
   * Adds an empty rumour.
   */
  protected addRumour(): void {
    this.form.controls.rumours.push(rumourGroup(this.fb));
    this.focusNew(`rumour-text-${this.form.controls.rumours.length - 1}`);
  }

  /**
   * Adds an empty hook or GM note.
   */
  protected addNote(list: NoteList): void {
    this.form.controls[list].push(noteGroup(this.fb));
    this.focusNew(`${list === 'hooks' ? 'hook' : list}-title-${this.form.controls[list].length - 1}`);
  }

  /**
   * Moves focus to a newly added row's first field once it has rendered, so keyboard users land in it.
   */
  private focusNew(id: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus(), { injector: this.injector });
  }

  /**
   * Removes one row from any list in the form.
   */
  protected removeAt(list: FormArray, index: number): void {
    list.removeAt(index);
    list.markAsDirty();
  }
}

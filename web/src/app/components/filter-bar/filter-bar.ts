import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { formatLabel } from '../../lib/labels';
import { SiteFilters } from '../../models/module.model';
import { ModuleFilters } from '../../services/module.service';

/**
 * Search and filter controls for the module list. Emits the chosen filters when the form is submitted or reset.
 */
@Component({
  selector: 'app-filter-bar',
  imports: [ReactiveFormsModule],
  templateUrl: './filter-bar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterBarComponent {
  /** The filter values in use across the catalog. */
  readonly siteFilters = input.required<SiteFilters>();
  /** The filters currently applied, used to fill in the controls (for example from the URL). */
  readonly currentFilters = input<ModuleFilters>({});
  /** Emitted with the chosen filters. */
  readonly filtersChanged = output<ModuleFilters>();

  private readonly fb = inject(FormBuilder).nonNullable;

  /** The single value controls. Levels are kept as strings because they come from selects. */
  protected readonly form = this.fb.group({
    search: '',
    systemFamily: '',
    system: '',
    adventureType: '',
    author: '',
    publisher: '',
    estimatedSessions: '',
    levelMin: '',
    levelMax: '',
  });

  /** Themes picked so far. */
  protected readonly selectedThemes = signal<string[]>([]);
  /** Text typed into the theme search box. */
  protected readonly themeSearch = signal('');
  /** Whether the theme suggestions are open. */
  protected readonly themeListOpen = signal(false);
  /** Index of the highlighted theme suggestion. */
  protected readonly activeThemeIndex = signal(0);
  /** Whether the advanced filters are shown. */
  protected readonly showAdvanced = signal(false);

  private readonly themeInput = viewChild<ElementRef<HTMLInputElement>>('themeInput');
  private readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** System families in use. */
  protected readonly families = computed(() => Object.keys(this.siteFilters().system).sort());

  /** Systems for the chosen family, or every system when no family is chosen. */
  protected readonly systems = computed(() => {
    const tree = this.siteFilters().system;
    const family = this.formValue().systemFamily;
    const list = family && tree[family] ? tree[family] : Object.values(tree).flat();
    return [...new Set(list)].sort();
  });

  /** Theme suggestions matching the typed text, without the ones already picked. */
  protected readonly themeOptions = computed(() => {
    const term = this.themeSearch().toLowerCase();
    const picked = new Set(this.selectedThemes());
    return this.siteFilters().themes.filter((t) => !picked.has(t) && t.toLowerCase().includes(term));
  });

  /** Every level that appears as a minimum or maximum. */
  protected readonly levels = computed(() => {
    const f = this.siteFilters();
    return [...new Set([...f.level_min, ...f.level_max])].sort((a, b) => a - b);
  });

  /** Whether any advanced filter has a value. */
  protected readonly advancedActive = computed(() => {
    const v = this.formValue();
    return !!(v.author || v.publisher || v.estimatedSessions || v.levelMin || v.levelMax);
  });

  /** The id of the highlighted suggestion, for aria-activedescendant. */
  protected readonly activeThemeId = computed(() =>
    this.themeListOpen() && this.themeOptions().length > 0 ? `theme-option-${this.activeThemeIndex()}` : null,
  );

  protected readonly formatLabel = formatLabel;

  /**
   * Fills in the controls whenever the applied filters change.
   */
  constructor() {
    effect(() => {
      const f = this.currentFilters();
      this.form.setValue({
        search: f.search ?? '',
        systemFamily: f.systemFamily ?? '',
        system: f.system ?? '',
        adventureType: f.adventureType ?? '',
        author: f.author ?? '',
        publisher: f.publisher ?? '',
        estimatedSessions: f.estimatedSessions ?? '',
        levelMin: f.levelMin !== undefined ? String(f.levelMin) : '',
        levelMax: f.levelMax !== undefined ? String(f.levelMax) : '',
      });
      this.selectedThemes.set([...(f.themes ?? [])]);
      if (f.author || f.publisher || f.estimatedSessions || f.levelMin !== undefined || f.levelMax !== undefined) {
        this.showAdvanced.set(true);
      }
    });
  }

  /**
   * Clears the chosen system when it does not belong to the newly chosen family.
   */
  protected onFamilyChange(): void {
    const system = this.form.controls.system.value;
    if (system && !this.systems().includes(system)) this.form.controls.system.setValue('');
  }

  /**
   * Updates the theme search text and opens the suggestions.
   */
  protected onThemeInput(event: Event): void {
    this.themeSearch.set((event.target as HTMLInputElement).value);
    this.activeThemeIndex.set(0);
    this.themeListOpen.set(true);
  }

  /**
   * Picks a theme, clears the search text and keeps focus in the theme box.
   */
  protected addTheme(theme: string): void {
    this.selectedThemes.update((list) => (list.includes(theme) ? list : [...list, theme]));
    this.themeSearch.set('');
    this.activeThemeIndex.set(0);
    const box = this.themeInput()?.nativeElement;
    if (box) {
      box.value = '';
      box.focus();
    }
  }

  /**
   * Removes a picked theme and returns focus to the theme box.
   */
  protected removeTheme(theme: string): void {
    this.selectedThemes.update((list) => list.filter((t) => t !== theme));
    this.themeInput()?.nativeElement.focus();
  }

  /**
   * Keyboard support for the theme box: arrows move the highlight, Enter picks, Escape closes.
   */
  protected onThemeKeydown(event: KeyboardEvent): void {
    const count = this.themeOptions().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.themeListOpen.set(true);
        if (count) this.activeThemeIndex.update((i) => (i + 1) % count);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (count) this.activeThemeIndex.update((i) => (i - 1 + count) % count);
        break;
      case 'Enter': {
        const theme = this.themeOptions()[this.activeThemeIndex()];
        if (this.themeListOpen() && theme) {
          event.preventDefault();
          this.addTheme(theme);
        }
        break;
      }
      case 'Escape':
        this.themeListOpen.set(false);
        break;
    }
  }

  /**
   * Shows or hides the advanced filters.
   */
  protected toggleAdvanced(): void {
    this.showAdvanced.update((v) => !v);
  }

  /**
   * Clears every control and emits empty filters.
   */
  protected reset(): void {
    this.form.reset();
    this.selectedThemes.set([]);
    this.themeSearch.set('');
    this.submit();
  }

  /**
   * Emits the filters chosen in the form, leaving out empty values.
   */
  protected submit(): void {
    const v = this.form.getRawValue();
    const filters: ModuleFilters = {};
    if (v.search.trim()) filters.search = v.search.trim();
    if (v.systemFamily) filters.systemFamily = v.systemFamily as ModuleFilters['systemFamily'];
    if (v.system) filters.system = v.system;
    if (v.adventureType) filters.adventureType = v.adventureType as ModuleFilters['adventureType'];
    if (this.selectedThemes().length) filters.themes = this.selectedThemes();
    if (v.author) filters.author = v.author;
    if (v.publisher) filters.publisher = v.publisher;
    if (v.estimatedSessions) filters.estimatedSessions = v.estimatedSessions;
    if (v.levelMin) filters.levelMin = Number(v.levelMin);
    if (v.levelMax) filters.levelMax = Number(v.levelMax);
    this.filtersChanged.emit(filters);
  }
}

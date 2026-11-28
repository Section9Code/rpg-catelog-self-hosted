import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CoverUploadComponent } from '../../../components/admin/cover-upload/cover-upload';
import { FIELD_NAMES, FillStatusComponent } from '../../../components/admin/fill-status/fill-status';
import { ModuleFormComponent } from '../../../components/admin/module-form/module-form';
import { apiErrorMessage } from '../../../lib/api-error';
import { StoredModule } from '../../../models/module.model';
import { CatalogMetaService } from '../../../services/catalog-meta.service';
import { ModuleInput, ModuleService } from '../../../services/module.service';

/**
 * Module editor page. Loads the module (or starts a new one), and saves, deletes or replaces
 * the cover when the components ask it to.
 */
@Component({
  selector: 'app-module-editor-page',
  imports: [RouterLink, ModuleFormComponent, CoverUploadComponent, FillStatusComponent],
  templateUrl: './module-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleEditorPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly modules = inject(ModuleService);
  private readonly meta = inject(CatalogMetaService);

  /** The module being edited, or null for a new one. */
  protected readonly module = signal<StoredModule | null>(null);
  /** loading, ready, or missing when the id does not exist. */
  protected readonly status = signal<'loading' | 'ready' | 'missing'>('loading');
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  /** True while a re-extract or unlock request runs. */
  protected readonly filling = signal(false);
  /** The last save, delete or upload outcome. */
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  /**
   * Loads the module named in the URL whenever it changes.
   */
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((p) => {
      const id = p.get('id');
      this.message.set(null);
      if (!id || id === 'new') {
        this.module.set(null);
        this.status.set('ready');
        return;
      }
      this.status.set('loading');
      this.modules.get(id).subscribe({
        next: (mod) => {
          this.module.set(mod);
          this.status.set('ready');
        },
        error: () => this.status.set('missing'),
      });
    });
  }

  /**
   * Creates or updates the module. A new module then moves to its own editor URL.
   */
  protected onSave(input: ModuleInput): void {
    const existing = this.module();
    this.saving.set(true);
    this.message.set(null);
    const request = existing ? this.modules.update(existing.id, input) : this.modules.create(input);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.module.set(saved);
        this.meta.invalidate();
        this.message.set({ kind: 'ok', text: 'Saved.' });
        if (!existing) void this.router.navigate(['/admin/modules', saved.id], { replaceUrl: true });
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The module could not be saved.') });
      },
    });
  }

  /**
   * Uploads a new cover for the module.
   */
  protected onCover(file: File): void {
    const mod = this.module();
    if (!mod) return;
    this.uploading.set(true);
    this.modules.uploadCover(mod.id, file).subscribe({
      next: (saved) => {
        this.uploading.set(false);
        this.module.set(saved);
        this.message.set({ kind: 'ok', text: 'Cover replaced.' });
      },
      error: (err: unknown) => {
        this.uploading.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The cover could not be uploaded.') });
      },
    });
  }

  /**
   * Queues the module's book for extraction again. The record shows as still filling in until it returns.
   */
  protected onReExtract(): void {
    const mod = this.module();
    if (!mod) return;
    this.filling.set(true);
    this.modules.reExtract(mod.id).subscribe({
      next: () => {
        this.filling.set(false);
        this.module.set({ ...mod, fill_status: 'quick' });
        this.message.set({ kind: 'ok', text: 'Queued for extraction. Fields you edited keep your values.' });
      },
      error: (err: unknown) => {
        this.filling.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The extraction could not be queued.') });
      },
    });
  }

  /**
   * Lets the next extraction fill a field that was edited by hand.
   */
  protected onUnlock(field: string): void {
    const mod = this.module();
    if (!mod) return;
    this.filling.set(true);
    this.modules.unlock(mod.id, field).subscribe({
      next: (saved) => {
        this.filling.set(false);
        this.module.set(saved);
        this.message.set({ kind: 'ok', text: `${FIELD_NAMES[field] ?? field} unlocked. The next extraction may change it.` });
      },
      error: (err: unknown) => {
        this.filling.set(false);
        this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The field could not be unlocked.') });
      },
    });
  }

  /**
   * Deletes the module after the admin confirms, then returns to the list.
   */
  protected onDelete(): void {
    const mod = this.module();
    if (!mod || !window.confirm(`Delete "${mod.module_name}"? This cannot be undone.`)) return;
    this.modules.remove(mod.id).subscribe({
      next: () => {
        this.meta.invalidate();
        void this.router.navigate(['/admin/modules']);
      },
      error: (err: unknown) => this.message.set({ kind: 'error', text: apiErrorMessage(err, 'The module could not be deleted.') }),
    });
  }
}

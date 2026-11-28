import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SOURCE_TYPE_LABELS } from '../../../lib/library-labels';
import { DriveSettings, LocalSettings, SftpSettings, Source, SourceInput, SourceType, SourcesInfo } from '../../../models/source.model';

/**
 * The form to add or change a library source. The fields follow the chosen type. Keys are never
 * entered here: the form says which file on the server each type reads.
 */
@Component({
  selector: 'app-source-form',
  imports: [ReactiveFormsModule],
  templateUrl: './source-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class SourceFormComponent {
  /** The source to change, or null to add one. */
  readonly source = input<Source | null>(null);
  /** The server's setup, for the help text. */
  readonly info = input<SourcesInfo | null>(null);
  /** True while saving. */
  readonly busy = input(false);
  /** Emitted with the source to save. */
  readonly save = output<SourceInput>();
  /** Emitted when the admin cancels. */
  readonly cancelled = output<void>();

  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly form = this.fb.group({
    type: 'drive' as SourceType,
    name: ['', [Validators.required, Validators.maxLength(100)]],
    enabled: true,
    folder: '',
    host: '',
    port: 22,
    username: '',
    path: '',
    host_fingerprint: '',
  });

  protected readonly types = (Object.keys(SOURCE_TYPE_LABELS) as SourceType[]).map((value) => ({ value, label: SOURCE_TYPE_LABELS[value] }));
  private readonly typeValue = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });
  /** The chosen type. */
  protected readonly type = computed(() => this.typeValue());
  /** True when changing an existing source, whose type cannot change. */
  protected readonly editing = computed(() => this.source() !== null);
  /** Whether the last submit found an empty required field for the chosen type. */
  private readonly missing = signal<string[]>([]);

  /**
   * Fills the form from the source being changed, or clears it for a new one.
   */
  constructor() {
    effect(() => {
      const s = this.source();
      const settings = (s?.settings ?? {}) as Partial<DriveSettings & SftpSettings & LocalSettings>;
      this.form.reset({
        type: s?.type ?? 'drive',
        name: s?.name ?? '',
        enabled: s?.enabled ?? true,
        folder: settings.folder ?? '',
        host: settings.host ?? '',
        port: settings.port ?? 22,
        username: settings.username ?? '',
        path: settings.path ?? '',
        host_fingerprint: settings.host_fingerprint ?? '',
      });
      if (s) this.form.controls.type.disable();
      else this.form.controls.type.enable();
    });
  }

  /**
   * Says whether a field of the chosen type is empty after a submit, for its error text.
   */
  protected isMissing(field: string): boolean {
    return this.missing().includes(field);
  }

  /**
   * Checks the fields of the chosen type and emits the source.
   */
  protected onSubmit(): void {
    const v = this.form.getRawValue();
    const required: Record<SourceType, string[]> = { drive: ['folder'], sftp: ['host', 'username'], local: ['path'] };
    const missing = required[v.type].filter((f) => !String(v[f as keyof typeof v]).trim());
    this.missing.set(missing);
    this.form.markAllAsTouched();
    if (this.form.invalid || missing.length > 0) return;
    let settings: SourceInput['settings'];
    if (v.type === 'drive') settings = { folder: v.folder.trim() };
    else if (v.type === 'local') settings = { path: v.path.trim() };
    else {
      settings = {
        host: v.host.trim(),
        port: Number(v.port) || 22,
        username: v.username.trim(),
        path: v.path.trim() || '/',
        host_fingerprint: v.host_fingerprint.trim(),
      };
    }
    this.save.emit({ type: v.type, name: v.name.trim(), enabled: v.enabled, settings });
  }
}

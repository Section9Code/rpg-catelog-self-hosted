import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { imageUrl } from '../../../lib/image-url';

/**
 * Shows a module's cover and lets the admin pick a new image.
 */
@Component({
  selector: 'app-cover-upload',
  imports: [NgOptimizedImage],
  templateUrl: './cover-upload.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoverUploadComponent {
  /** Stored path of the current cover thumbnail. */
  readonly coverPath = input<string | undefined>();
  /** True while the new cover uploads. */
  readonly busy = input(false);
  /** Emitted with the image the admin picked. */
  readonly coverSelected = output<File>();

  protected readonly cover = computed(() => imageUrl(this.coverPath()));

  /**
   * Emits the picked file and clears the picker so the same file can be picked again.
   */
  protected onPick(event: Event): void {
    const picker = event.target as HTMLInputElement;
    const file = picker.files?.[0];
    if (file) this.coverSelected.emit(file);
    picker.value = '';
  }
}

import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { UploadResponse } from '../../../models/import-job.model';

/** File types the pipeline converts. */
const CONVERTIBLE = /\.(pdf|docx)$/i;

/**
 * Splits picked files into those the pipeline can convert and the names of the rest.
 */
export function splitConvertible(files: readonly File[]): { accepted: File[]; skipped: string[] } {
  const accepted = files.filter((f) => CONVERTIBLE.test(f.name));
  const skipped = files.filter((f) => !CONVERTIBLE.test(f.name)).map((f) => f.name);
  return { accepted, skipped };
}

/**
 * Lets the admin drop or pick PDFs (or DOCX files) for the import pipeline,
 * and shows the upload progress and what happened to each file.
 */
@Component({
  selector: 'app-pdf-drop',
  host: { class: 'block' },
  templateUrl: './pdf-drop.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfDropComponent {
  /** True while an upload runs. */
  readonly busy = input(false);
  /** Upload progress from 0 to 100, or null when unknown. */
  readonly progress = input<number | null>(null);
  /** Largest upload in MB, from the server's settings. */
  readonly maxMb = input(500);
  /** The reply to the last upload. */
  readonly outcome = input<UploadResponse | null>(null);
  /** Emitted with the files to upload. */
  readonly upload = output<File[]>();

  /** True while files are dragged over the drop area. */
  protected readonly dragging = signal(false);
  /** A note about files that were left out. */
  protected readonly note = signal<string | null>(null);

  /**
   * Handles files picked with the file dialog.
   */
  protected onPick(event: Event): void {
    const picker = event.target as HTMLInputElement;
    this.take([...(picker.files ?? [])]);
    picker.value = '';
  }

  /**
   * Allows dropping and highlights the drop area.
   */
  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  /**
   * Handles files dropped on the drop area.
   */
  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.take([...(event.dataTransfer?.files ?? [])]);
  }

  /**
   * Emits the convertible files, and notes any that were left out.
   */
  private take(files: File[]): void {
    const { accepted, skipped } = splitConvertible(files);
    const tooBig = accepted.filter((f) => f.size > this.maxMb() * 1024 * 1024).map((f) => f.name);
    const sendable = accepted.filter((f) => !tooBig.includes(f.name));
    const notes: string[] = [];
    if (skipped.length) notes.push(`Left out (not PDF or DOCX): ${skipped.join(', ')}.`);
    if (tooBig.length) notes.push(`Left out (over ${this.maxMb()} MB): ${tooBig.join(', ')}.`);
    if (sendable.length === 0 && notes.length === 0) notes.push('No files were picked.');
    this.note.set(notes.length ? notes.join(' ') : null);
    if (sendable.length) this.upload.emit(sendable);
  }
}

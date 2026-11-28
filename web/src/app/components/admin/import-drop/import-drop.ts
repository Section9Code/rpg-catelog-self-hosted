import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/** One module to import: its JSON file and, when found, the cover with the same name. */
export interface ImportItem {
  name: string;
  json: File;
  cover?: File;
}

/** What happened to one import. */
export interface ImportResult {
  name: string;
  status: 'imported' | 'skipped' | 'failed';
  message?: string;
  id?: string;
}

/**
 * Removes the extension from a file name.
 */
function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

/**
 * Pairs each .json file with the .png of the same name, as the extraction CLI writes them.
 * Images without a JSON file are ignored.
 */
export function pairImportFiles(files: readonly File[]): ImportItem[] {
  const covers = new Map<string, File>();
  for (const f of files) if (/\.(png|jpe?g|webp)$/i.test(f.name)) covers.set(baseName(f.name), f);
  return files
    .filter((f) => /\.json$/i.test(f.name))
    .map((json) => ({ name: baseName(json.name), json, cover: covers.get(baseName(json.name)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Lets the admin drop or pick module JSON files (with their cover images) and shows how each import went.
 */
@Component({
  selector: 'app-import-drop',
  templateUrl: './import-drop.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportDropComponent {
  /** Results of the imports so far. */
  readonly results = input<ImportResult[]>([]);
  /** True while imports run. */
  readonly busy = input(false);
  /** Emitted with the modules to import. */
  readonly importFiles = output<ImportItem[]>();

  /** True while files are dragged over the drop area. */
  protected readonly dragging = signal(false);
  /** A note shown when the picked files held no JSON. */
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
   * Pairs the files and emits them, or explains why nothing was sent.
   */
  private take(files: File[]): void {
    const items = pairImportFiles(files);
    if (items.length === 0) {
      this.note.set('No .json module files were found in what you picked.');
      return;
    }
    this.note.set(null);
    this.importFiles.emit(items);
  }
}

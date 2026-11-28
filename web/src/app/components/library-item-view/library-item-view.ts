import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { imageUrl } from '../../lib/image-url';
import { KIND_LABELS, driveFileUrl, formatBytes } from '../../lib/library-labels';
import { LibraryItem } from '../../models/library.model';
import { Source } from '../../models/source.model';

/** One location as the page lists it. */
interface LocationRow {
  id: string;
  sourceName: string;
  path: string;
  missing: boolean;
  driveUrl: string | null;
}

/**
 * The details of one library item: cover, kind, fields, file facts and where the file is.
 * With the sources passed in (admins), locations show the source name and an Open in Drive link.
 */
@Component({
  selector: 'app-library-item-view',
  imports: [NgOptimizedImage, RouterLink],
  templateUrl: './library-item-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LibraryItemViewComponent {
  /** The item to show. */
  readonly item = input.required<LibraryItem>();
  /** The sources, when the viewer is an admin. */
  readonly sources = input<Source[]>([]);

  /** URL of the full cover, or null when there is none. */
  protected readonly cover = computed(() => (this.item().cover_image ? imageUrl(this.item().cover_image) : null));
  /** The kind in words. */
  protected readonly kindLabel = computed(() => KIND_LABELS[this.item().kind] ?? 'Other');
  /** The file size in words. */
  protected readonly size = computed(() => formatBytes(this.item().size_bytes));
  /** The facts shown in the list, leaving out empty ones. */
  protected readonly facts = computed(() => {
    const item = this.item();
    return [
      { label: 'System', value: item.system },
      { label: 'Publisher', value: item.publisher },
      { label: 'Author', value: item.author },
      { label: 'Pages', value: item.page_count ? String(item.page_count) : '' },
      { label: 'File', value: `${item.file_name} (${this.size()})` },
    ].filter((f) => f.value);
  });
  /** Where the file was found. */
  protected readonly locations = computed((): LocationRow[] => {
    const byId = new Map(this.sources().map((s) => [s.id, s]));
    return this.item().locations.map((l, i) => {
      const source = byId.get(l.source_id);
      return {
        id: `${l.source_id}-${l.key ?? i}`,
        sourceName: source?.name ?? (l.source_id === 'upload' ? 'Upload' : ''),
        path: l.folder ? `${l.folder}/${l.name}` : l.name,
        missing: Boolean(l.missing),
        driveUrl: source?.type === 'drive' && l.key ? driveFileUrl(l.key) : null,
      };
    });
  });
}

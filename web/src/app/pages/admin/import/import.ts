import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { catchError, concatMap, from, map, of } from 'rxjs';
import { ImportDropComponent, ImportItem, ImportResult } from '../../../components/admin/import-drop/import-drop';
import { apiErrorMessage } from '../../../lib/api-error';
import { ModuleService } from '../../../services/module.service';

/**
 * Import page. Sends each picked module to the API one at a time and lists how each one went.
 */
@Component({
  selector: 'app-import-page',
  imports: [RouterLink, ImportDropComponent],
  templateUrl: './import.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportPage {
  private readonly modules = inject(ModuleService);

  protected readonly results = signal<ImportResult[]>([]);
  protected readonly busy = signal(false);

  /**
   * Imports the modules in order, adding a result line for each.
   */
  protected onImport(items: ImportItem[]): void {
    this.busy.set(true);
    this.results.set([]);
    from(items)
      .pipe(
        concatMap((item) =>
          this.modules.import(item.json, item.cover).pipe(
            map((mod): ImportResult => ({ name: item.name, status: 'imported', id: mod.id })),
            catchError((err: unknown) =>
              of<ImportResult>({
                name: item.name,
                status: err instanceof HttpErrorResponse && err.status === 409 ? 'skipped' : 'failed',
                message: apiErrorMessage(err),
              }),
            ),
          ),
        ),
      )
      .subscribe({
        next: (r) => this.results.update((list) => [...list, r]),
        complete: () => this.busy.set(false),
      });
  }
}

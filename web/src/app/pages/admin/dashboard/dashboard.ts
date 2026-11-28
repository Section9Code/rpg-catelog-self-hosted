import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { ModuleTableComponent } from '../../../components/admin/module-table/module-table';
import { StoredModule } from '../../../models/module.model';
import { ModuleService } from '../../../services/module.service';

/** The numbers and rows the dashboard shows. */
interface DashboardData {
  total: number;
  published: number;
  recent: StoredModule[];
}

/**
 * Admin dashboard: how many modules there are, how many are published, and the newest ones.
 */
@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, ModuleTableComponent],
  templateUrl: './dashboard.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage {
  private readonly modules = inject(ModuleService);

  /** The dashboard numbers, null while loading. */
  protected readonly data = toSignal(
    forkJoin({
      all: this.modules.search({}, { includeInactive: true, pageSize: 8 }),
      published: this.modules.search({}, { pageSize: 1 }),
    }).pipe(
      map(({ all, published }): DashboardData => ({ total: all.total, published: published.total, recent: all.items })),
      catchError(() => of<DashboardData>({ total: 0, published: 0, recent: [] })),
    ),
    { initialValue: null },
  );
}

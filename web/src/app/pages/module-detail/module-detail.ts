import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { ModuleDetailViewComponent } from '../../components/module-detail-view/module-detail-view';
import { StoredModule } from '../../models/module.model';
import { AuthService } from '../../services/auth.service';
import { ModuleService } from '../../services/module.service';

/** What the page shows: still loading, not found, or the module. */
type DetailState = { status: 'loading' } | { status: 'missing' } | { status: 'done'; mod: StoredModule };

/**
 * Module detail page. Loads the module named in the URL and hands it to the detail view.
 */
@Component({
  selector: 'app-module-detail-page',
  imports: [ModuleDetailViewComponent, RouterLink],
  templateUrl: './module-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly modules = inject(ModuleService);
  /** Whether the viewer is an admin, which shows the Edit link. */
  protected readonly isAdmin = inject(AuthService).isAdmin;

  /** The module for the id in the URL. */
  protected readonly state = toSignal(
    this.route.paramMap.pipe(
      map((p) => p.get('id') ?? ''),
      switchMap((id) =>
        this.modules.get(id).pipe(
          map((mod): DetailState => ({ status: 'done', mod })),
          catchError(() => of<DetailState>({ status: 'missing' })),
          startWith<DetailState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as DetailState },
  );
}

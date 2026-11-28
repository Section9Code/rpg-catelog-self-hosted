import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { HeroComponent } from '../../components/hero/hero';
import { ModuleGridComponent } from '../../components/module-grid/module-grid';
import { StatsStripComponent } from '../../components/stats-strip/stats-strip';
import { GameModule } from '../../models/module.model';
import { CatalogMetaService } from '../../services/catalog-meta.service';
import { ModuleService } from '../../services/module.service';

/**
 * Home page: hero, catalog totals and the newest modules.
 */
@Component({
  selector: 'app-home-page',
  imports: [HeroComponent, StatsStripComponent, ModuleGridComponent],
  templateUrl: './home.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly modules = inject(ModuleService);
  private readonly meta = inject(CatalogMetaService);

  /** The newest modules, or undefined while loading. */
  protected readonly recent = toSignal(this.modules.recent().pipe(catchError(() => of([] as GameModule[]))));
  /** Catalog totals, or null until loaded. */
  protected readonly summary = toSignal(this.meta.summary().pipe(catchError(() => of(null))), { initialValue: null });
}

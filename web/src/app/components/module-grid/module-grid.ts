import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameModule } from '../../models/module.model';
import { ModuleCardComponent } from '../module-card/module-card';

/**
 * A titled grid of module cards with a "View all" link.
 */
@Component({
  selector: 'app-module-grid',
  imports: [RouterLink, ModuleCardComponent],
  templateUrl: './module-grid.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleGridComponent {
  /** Section heading. */
  readonly heading = input.required<string>();
  /** Line under the heading. */
  readonly subtitle = input.required<string>();
  /** The modules to show. */
  readonly modules = input.required<GameModule[]>();
  /** Route of the "View all" link. */
  readonly viewAllRoute = input('/modules');
  /** Text of the "View all" link. */
  readonly viewAllLabel = input('View all');
}

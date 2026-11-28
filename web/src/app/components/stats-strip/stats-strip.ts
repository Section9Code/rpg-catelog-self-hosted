import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SiteSummary } from '../../models/module.model';

/**
 * A strip of catalog totals: modules, characters, rumours and hooks.
 */
@Component({
  selector: 'app-stats-strip',
  templateUrl: './stats-strip.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsStripComponent {
  /** The totals to show. Nothing is shown while null. */
  readonly summary = input<SiteSummary | null>(null);
}

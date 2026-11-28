import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatLabel } from '../../../lib/labels';
import { StoredModule } from '../../../models/module.model';

/** A request to publish or unpublish a module. */
export interface PublishChange {
  id: string;
  active: boolean;
}

/**
 * Table of modules for the admin, with a publish switch on each row.
 */
@Component({
  selector: 'app-module-table',
  imports: [RouterLink, DatePipe],
  templateUrl: './module-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleTableComponent {
  /** The modules to list. */
  readonly modules = input.required<StoredModule[]>();
  /** Ids of modules whose publish state is being saved. */
  readonly busyIds = input<ReadonlySet<string>>(new Set());
  /** Shows the published state as text instead of a switch. */
  readonly readonly = input(false);
  /** Emitted when a publish switch is flipped. */
  readonly publishChange = output<PublishChange>();

  protected readonly formatLabel = formatLabel;
}

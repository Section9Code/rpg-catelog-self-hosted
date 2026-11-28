import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/**
 * Navigation for the admin area, with a log out button.
 */
@Component({
  selector: 'app-admin-nav',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './admin-nav.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminNavComponent {
  /** Emitted when the admin asks to log out. */
  readonly logout = output<void>();

  protected readonly links = [
    { path: '/admin', label: 'Dashboard', exact: true },
    { path: '/admin/modules', label: 'Modules', exact: false },
    { path: '/admin/jobs', label: 'PDF import', exact: false },
    { path: '/admin/import', label: 'JSON import', exact: false },
    { path: '/admin/sources', label: 'Sources', exact: false },
  ];
}

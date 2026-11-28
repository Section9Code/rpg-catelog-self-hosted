import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AdminNavComponent } from '../../../components/admin/admin-nav/admin-nav';
import { AuthService } from '../../../services/auth.service';

/**
 * Frame for every logged in admin page: the admin navigation above the page.
 */
@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, AdminNavComponent],
  templateUrl: './admin-shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShellPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /**
   * Logs out and returns to the public home page.
   */
  protected onLogout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/');
  }
}

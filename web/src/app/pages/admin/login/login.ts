import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoginFormComponent } from '../../../components/admin/login-form/login-form';
import { AuthService } from '../../../services/auth.service';

/**
 * Admin login page. After logging in it goes back to where the admin was heading.
 */
@Component({
  selector: 'app-login-page',
  imports: [LoginFormComponent],
  templateUrl: './login.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  /**
   * Logs in with the password and follows the return URL, which must stay inside the app.
   */
  protected onLogin(password: string): void {
    this.busy.set(true);
    this.error.set(null);
    this.auth.login(password).subscribe({
      next: () => {
        const target = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/admin';
        void this.router.navigateByUrl(target.startsWith('/') && !target.startsWith('//') ? target : '/admin');
      },
      error: () => {
        this.busy.set(false);
        this.error.set('That password is not right.');
      },
    });
  }
}

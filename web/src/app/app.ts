import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FooterComponent } from './components/layout/footer/footer';
import { HeaderComponent } from './components/layout/header/header';
import { AuthService } from './services/auth.service';

/**
 * App shell: skip link, header, the routed page and the footer.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, HeaderComponent, FooterComponent],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  /** Whether the viewer is logged in as admin. */
  protected readonly isAdmin = inject(AuthService).isAdmin;
}

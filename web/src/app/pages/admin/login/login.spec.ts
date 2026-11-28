import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { LoginPage } from './login';

describe('LoginPage', () => {
  /**
   * Creates the page with a login that succeeds or fails, and a return URL.
   */
  function setup(ok: boolean, returnUrl: string | null) {
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { login: () => (ok ? of(true) : throwError(() => new Error('401'))) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}) } } },
      ],
    });
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    return { fixture, go, page: fixture.componentInstance as unknown as { onLogin: (p: string) => void } };
  }

  it('follows the return URL after logging in', () => {
    const { go, page } = setup(true, '/admin/modules');
    page.onLogin('pw');
    expect(go).toHaveBeenCalledWith('/admin/modules');
  });

  it('refuses return URLs that leave the app', () => {
    const { go, page } = setup(true, '//evil.example');
    page.onLogin('pw');
    expect(go).toHaveBeenCalledWith('/admin');
  });

  it('shows an error for a wrong password', () => {
    const { fixture, page } = setup(false, null);
    page.onLogin('pw');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('not right');
  });
});

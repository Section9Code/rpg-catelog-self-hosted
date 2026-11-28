import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { fakeToken } from '../testing/fixtures';
import { authGuard } from './auth.guard';
import { TOKEN_STORAGE_KEY } from './auth.service';

describe('authGuard', () => {
  /**
   * Runs the guard for a URL inside an injection context.
   */
  function run(url: string): boolean | UrlTree {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] });
    return TestBed.runInInjectionContext(
      () => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot) as boolean | UrlTree,
    );
  }

  beforeEach(() => localStorage.clear());

  it('lets an admin through', () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, fakeToken(Date.now() + 60_000));
    expect(run('/admin')).toBe(true);
  });

  it('sends a visitor to the login page with a return url', () => {
    const result = run('/admin/modules');
    expect(result instanceof UrlTree && result.toString()).toBe('/admin/login?returnUrl=%2Fadmin%2Fmodules');
  });
});

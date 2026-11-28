import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fakeToken } from '../testing/fixtures';
import { AuthService, TOKEN_STORAGE_KEY, tokenExpiry } from './auth.service';

describe('tokenExpiry', () => {
  it('reads exp from the payload', () => {
    expect(tokenExpiry(fakeToken(1234))).toBe(1234);
  });

  it('returns 0 for junk', () => {
    expect(tokenExpiry('not a token')).toBe(0);
  });
});

describe('AuthService', () => {
  let http: HttpTestingController;

  /**
   * Creates the service after the test has prepared localStorage.
   */
  function create(): AuthService {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('logs in, stores the token and logs out', () => {
    const auth = create();
    const token = fakeToken(Date.now() + 60_000);
    auth.login('pw').subscribe();
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ password: 'pw' });
    req.flush({ token });
    expect(auth.isAdmin()).toBe(true);
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe(token);
    auth.logout();
    expect(auth.isAdmin()).toBe(false);
    expect(auth.token()).toBeNull();
  });

  it('restores a stored token that has not expired', () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, fakeToken(Date.now() + 60_000));
    expect(create().isAdmin()).toBe(true);
  });

  it('ignores an expired stored token', () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, fakeToken(Date.now() - 1));
    const auth = create();
    expect(auth.isAdmin()).toBe(false);
    expect(auth.token()).toBeNull();
  });
});

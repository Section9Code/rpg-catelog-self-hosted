import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fakeToken } from '../testing/fixtures';
import { authInterceptor } from './auth.interceptor';
import { AuthService, TOKEN_STORAGE_KEY } from './auth.service';

describe('authInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(TOKEN_STORAGE_KEY, fakeToken(Date.now() + 60_000));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });

  afterEach(() => http.verify());

  it('adds the bearer token to API calls', () => {
    client.get('/api/modules').subscribe();
    expect(http.expectOne('/api/modules').request.headers.get('Authorization')).toMatch(/^Bearer /);
  });

  it('does not send the token anywhere else', () => {
    client.get('/files/x.png').subscribe();
    expect(http.expectOne('/files/x.png').request.headers.has('Authorization')).toBe(false);
  });

  it('logs out and goes to the login page on a 401', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    client.get('/api/modules').subscribe({ error: () => undefined });
    http.expectOne('/api/modules').flush({ error: 'x' }, { status: 401, statusText: 'Unauthorized' });
    expect(TestBed.inject(AuthService).isAdmin()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/admin/login'], expect.anything());
  });
});

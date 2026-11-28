import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';

/** Where the admin token is kept in the browser. */
export const TOKEN_STORAGE_KEY = 'rpg-catalog-admin-token';

/**
 * Reads the expiry time from a token's payload. Returns 0 when it cannot be read.
 */
export function tokenExpiry(token: string): number {
  try {
    const body = token.split('.')[0] ?? '';
    const json = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const exp: unknown = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp : 0;
  } catch {
    return 0;
  }
}

/**
 * Handles the single admin login. The token is kept in localStorage so a reload stays logged in.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenSignal = signal<string | null>(this.readStoredToken());

  /** True while a valid admin token is held. */
  readonly isAdmin = signal(this.tokenSignal() !== null);

  /**
   * Returns the current token, or null when logged out or expired.
   */
  token(): string | null {
    const token = this.tokenSignal();
    if (token && tokenExpiry(token) <= Date.now()) {
      this.clear();
      return null;
    }
    return token;
  }

  /**
   * Logs in with the admin password. Emits true on success; a wrong password errors with 401.
   */
  login(password: string): Observable<boolean> {
    return this.http.post<{ token: string }>('/api/auth/login', { password }).pipe(
      tap(({ token }) => this.store(token)),
      map(() => true),
    );
  }

  /**
   * Logs out by forgetting the token.
   */
  logout(): void {
    this.clear();
  }

  /**
   * Saves a token and marks the user as admin.
   */
  private store(token: string): void {
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      // Storage can be unavailable (private mode); the login still works until reload.
    }
    this.tokenSignal.set(token);
    this.isAdmin.set(true);
  }

  /**
   * Forgets the token and marks the user as logged out.
   */
  private clear(): void {
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Nothing stored.
    }
    this.tokenSignal.set(null);
    this.isAdmin.set(false);
  }

  /**
   * Reads a stored, unexpired token at start up.
   */
  private readStoredToken(): string | null {
    try {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      return token && tokenExpiry(token) > Date.now() ? token : null;
    } catch {
      return null;
    }
  }
}

import { HttpErrorResponse } from '@angular/common/http';

/**
 * Turns an API failure into a sentence to show the admin. Uses the API's own { error } message when there is one.
 */
export function apiErrorMessage(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (err instanceof HttpErrorResponse) {
    const body: unknown = err.error;
    if (typeof body === 'object' && body !== null && typeof (body as { error?: unknown }).error === 'string') {
      return (body as { error: string }).error;
    }
    if (err.status === 0) return 'The server could not be reached.';
  }
  return fallback;
}

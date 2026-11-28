import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from './api-error';

describe('apiErrorMessage', () => {
  it('uses the API message', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 400, error: { error: '"x" must be a string' } }))).toBe('"x" must be a string');
  });

  it('explains a network failure', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('could not be reached');
  });

  it('falls back otherwise', () => {
    expect(apiErrorMessage(new Error('x'), 'Nope')).toBe('Nope');
  });
});

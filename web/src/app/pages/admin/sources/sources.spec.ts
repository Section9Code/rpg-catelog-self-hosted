import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Source, SourceInput } from '../../../models/source.model';
import { SourceService } from '../../../services/source.service';
import { makeSource } from '../../../testing/fixtures';
import { SourcesPage } from './sources';

/** The page's protected handlers. */
interface Handlers {
  onAdd(): void;
  onEdit(s: Source): void;
  onSave(input: SourceInput): void;
  onRemove(s: Source): void;
  onTest(id: string): void;
  onSync(id: string): void;
  onAcceptFingerprint(e: { id: string; fingerprint: string }): void;
}

describe('SourcesPage', () => {
  const input: SourceInput = { type: 'local', name: 'Books', enabled: true, settings: { path: 'books' } };

  /**
   * Builds the page over a fake SourceService.
   */
  function setup(overrides: Partial<Record<keyof SourceService, unknown>> = {}) {
    const api = {
      info: vi.fn(() => of({ service_account_email: null, sftp_key_present: true, local_root: '/library-local', poll_minutes: 15 })),
      list: vi.fn(() => of([makeSource()])),
      create: vi.fn(() => of(makeSource({ name: 'Books' }))),
      update: vi.fn(() => of(makeSource({ name: 'Books' }))),
      remove: vi.fn(() => of(undefined)),
      test: vi.fn(() => of({ ok: true, file_count: 3, sample: ['a.pdf'] })),
      saveFingerprint: vi.fn(() => of(makeSource())),
      sync: vi.fn(() => of({ started: true })),
      ...overrides,
    };
    TestBed.configureTestingModule({ imports: [SourcesPage], providers: [{ provide: SourceService, useValue: api }] });
    const fixture = TestBed.createComponent(SourcesPage);
    fixture.detectChanges();
    return { fixture, api, page: fixture.componentInstance as unknown as Handlers, el: fixture.nativeElement as HTMLElement };
  }

  it('lists the sources and the poll interval', () => {
    const { el } = setup();
    expect(el.textContent).toContain('synced every 15 minutes');
    expect(el.textContent).toContain('My Drive');
  });

  it('adds and changes sources through the form', () => {
    const { page, api, fixture, el } = setup();
    page.onAdd();
    fixture.detectChanges();
    expect(el.textContent).toContain('Add a source');
    page.onSave(input);
    fixture.detectChanges();
    expect(api.create).toHaveBeenCalledWith(input);
    expect(el.textContent).toContain('Saved Books.');
    expect(el.querySelector('app-source-form')).toBeNull();
    page.onEdit(makeSource());
    page.onSave(input);
    expect(api.update).toHaveBeenCalledWith('111111111111111111111111', input);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it('tests, syncs, saves a fingerprint and deletes after confirming', () => {
    const { page, api, fixture, el } = setup();
    page.onTest('111111111111111111111111');
    fixture.detectChanges();
    expect(el.textContent).toContain('Connected. 3 files found.');
    page.onSync('111111111111111111111111');
    expect(api.sync).toHaveBeenCalled();
    page.onAcceptFingerprint({ id: '111111111111111111111111', fingerprint: 'SHA256:x' });
    expect(api.saveFingerprint).toHaveBeenCalledWith('111111111111111111111111', 'SHA256:x');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    page.onRemove(makeSource());
    expect(api.remove).not.toHaveBeenCalled();
    page.onRemove(makeSource());
    expect(api.remove).toHaveBeenCalledWith('111111111111111111111111');
    confirm.mockRestore();
  });

  it('shows API errors', () => {
    const { page, fixture, el } = setup({
      create: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'Host must be a host name' } }))),
      test: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 0 }))),
    });
    page.onSave(input);
    page.onTest('111111111111111111111111');
    fixture.detectChanges();
    expect(el.textContent).toContain('Host must be a host name');
    expect(el.textContent).toContain('The server could not be reached.');
  });
});

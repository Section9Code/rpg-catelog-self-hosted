import { TestBed } from '@angular/core/testing';
import { Source, SourceInput } from '../../../models/source.model';
import { makeSource } from '../../../testing/fixtures';
import { SourceFormComponent } from './source-form';

describe('SourceFormComponent', () => {
  /**
   * Renders the form and records what it emits.
   */
  function setup(source: Source | null = null) {
    TestBed.configureTestingModule({ imports: [SourceFormComponent] });
    const fixture = TestBed.createComponent(SourceFormComponent);
    fixture.componentRef.setInput('source', source);
    fixture.componentRef.setInput('info', { service_account_email: 'sa@x.iam.gserviceaccount.com', sftp_key_present: false, local_root: '/library-local', poll_minutes: 15 });
    const saved: SourceInput[] = [];
    let cancelled = 0;
    fixture.componentInstance.save.subscribe((s) => saved.push(s));
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    /** Types into a control. */
    const set = (selector: string, value: string): void => {
      const c = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
      c.value = value;
      c.dispatchEvent(new Event(c.tagName === 'SELECT' ? 'change' : 'input'));
      fixture.detectChanges();
    };
    const submit = (): void => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    return { fixture, el, saved, set, submit, cancelled: () => cancelled };
  }

  it('adds a Drive source, showing who to share the folder with', () => {
    const { el, saved, set, submit } = setup();
    expect(el.textContent).toContain('sa@x.iam.gserviceaccount.com');
    submit();
    expect(saved).toEqual([]);
    expect(el.textContent).toContain('Enter a name');
    expect(el.textContent).toContain("Paste the folder's link.");
    set('#sf-name', 'Drive');
    set('#sf-folder', ' https://drive.google.com/drive/folders/abc ');
    submit();
    expect(saved).toEqual([{ type: 'drive', name: 'Drive', enabled: true, settings: { folder: 'https://drive.google.com/drive/folders/abc' } }]);
  });

  it('switches fields with the type and builds SFTP settings', () => {
    const { el, saved, set, submit } = setup();
    set('#sf-type', 'sftp');
    expect(el.textContent).toContain('No private key found');
    set('#sf-name', 'NAS');
    submit();
    expect(el.textContent).toContain("Enter the server's host name");
    set('#sf-host', 'nas.local');
    set('#sf-username', 'reader');
    submit();
    expect(saved[0]).toEqual({
      type: 'sftp',
      name: 'NAS',
      enabled: true,
      settings: { host: 'nas.local', port: 22, username: 'reader', path: '/', host_fingerprint: '' },
    });
    set('#sf-type', 'local');
    expect(el.textContent).toContain('inside /library-local');
  });

  it('fills in a source being changed and keeps its type fixed', () => {
    const { el, saved, submit, cancelled } = setup(makeSource({ type: 'local', name: 'Books', enabled: false, settings: { path: 'books' } }));
    expect(el.querySelector('h2')!.textContent).toContain('Change source');
    expect((el.querySelector('#sf-type') as HTMLSelectElement).disabled).toBe(true);
    submit();
    expect(saved[0]).toEqual({ type: 'local', name: 'Books', enabled: false, settings: { path: 'books' } });
    (el.querySelector('button[type="button"]') as HTMLButtonElement).click();
    expect(cancelled()).toBe(1);
  });
});

import { TestBed } from '@angular/core/testing';
import { Source, SourceTestResult } from '../../../models/source.model';
import { makeSource } from '../../../testing/fixtures';
import { SourceListComponent } from './source-list';

describe('SourceListComponent', () => {
  /**
   * Renders the list and records its outputs.
   */
  function setup(sources: Source[], tests: Record<string, SourceTestResult> = {}) {
    TestBed.configureTestingModule({ imports: [SourceListComponent] });
    const fixture = TestBed.createComponent(SourceListComponent);
    fixture.componentRef.setInput('sources', sources);
    fixture.componentRef.setInput('tests', tests);
    const events: string[] = [];
    const c = fixture.componentInstance;
    c.test.subscribe((id) => events.push(`test ${id}`));
    c.sync.subscribe((id) => events.push(`sync ${id}`));
    c.edit.subscribe((s) => events.push(`edit ${s.id}`));
    c.remove.subscribe((s) => events.push(`remove ${s.id}`));
    c.acceptFingerprint.subscribe((e) => events.push(`fp ${e.fingerprint}`));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, events };
  }

  it('says when there are no sources', () => {
    expect(setup([]).el.textContent).toContain('No sources yet');
  });

  it('shows each source with its last sync and emits its actions', () => {
    const { el, events } = setup([
      makeSource(),
      makeSource({ id: 's2', name: 'NAS', type: 'sftp', enabled: false, last_sync_status: 'failed', last_error: 'Host denied', settings: { host: 'nas', port: 22, username: 'u', path: '/rpg', host_fingerprint: '' } }),
    ]);
    expect(el.textContent).toContain('Google Drive');
    expect(el.textContent).toContain('10 files, 2 new, 1 already known');
    expect(el.textContent).toContain('u@nas:22/rpg');
    expect(el.textContent).toContain('Off');
    expect(el.textContent).toContain('Host denied');
    for (const b of el.querySelectorAll('li:first-child button')) (b as HTMLButtonElement).click();
    expect(events).toEqual(['test 111111111111111111111111', 'sync 111111111111111111111111', 'edit 111111111111111111111111', 'remove 111111111111111111111111']);
  });

  it('shows a test result and offers to save a new SFTP fingerprint', () => {
    const fp = `SHA256:${'A'.repeat(43)}`;
    const { el, events } = setup([makeSource({ id: 's2', type: 'sftp', syncing: true })], {
      s2: { ok: true, file_count: 2, sample: ['a.pdf', 'b/c.pdf'], fingerprint: fp, fingerprint_matches: false },
    });
    expect(el.textContent).toContain('Syncing now...');
    expect(el.textContent).toContain('Connected. 2 files found.');
    expect(el.textContent).toContain('b/c.pdf');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Save this fingerprint'))!.click();
    expect(events).toEqual([`fp ${fp}`]);
  });

  it('shows a failed test', () => {
    const { el } = setup([makeSource()], { '111111111111111111111111': { ok: false, error: 'No Google service account key' } });
    expect(el.textContent).toContain('No Google service account key');
  });
});

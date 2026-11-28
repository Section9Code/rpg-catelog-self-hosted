import { TestBed } from '@angular/core/testing';
import { makeModule } from '../../../testing/fixtures';
import { FillStatusComponent } from './fill-status';

describe('FillStatusComponent', () => {
  it('shows the still filling banner and where fields came from', () => {
    const fixture = TestBed.createComponent(FillStatusComponent);
    fixture.componentRef.setInput(
      'module',
      makeModule({
        library_item_id: 'item1',
        fill_status: 'quick',
        field_sources: { module_name: 'extract', system: 'jev', page_count: 'pdf', author: 'manual' },
        edited_fields: ['author'],
      }),
    );
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Still filling in');
    const list = el.querySelector('[aria-label="Where each field came from"]')!.textContent!;
    expect(list).toContain('Name');
    expect(list).toContain('First pass');
    expect(list).toContain('From PDF');
    expect(list).toContain('You');
    const rerun = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Re-run'))!;
    expect(rerun.disabled).toBe(true);
  });

  it('unlocks an edited field and re-runs a complete extraction', () => {
    const fixture = TestBed.createComponent(FillStatusComponent);
    fixture.componentRef.setInput(
      'module',
      makeModule({ library_item_id: 'item1', fill_status: 'complete', field_sources: { author: 'manual' }, edited_fields: ['author'] }),
    );
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const unlocked: string[] = [];
    let reruns = 0;
    fixture.componentInstance.unlock.subscribe((f) => unlocked.push(f));
    fixture.componentInstance.reExtract.subscribe(() => reruns++);
    const buttons = [...el.querySelectorAll('button')];
    buttons.find((b) => b.textContent?.includes('Unlock'))!.click();
    buttons.find((b) => b.textContent?.includes('Re-run'))!.click();
    expect(unlocked).toEqual(['author']);
    expect(reruns).toBe(1);
  });

  it('explains that a hand made module has no text to extract from', () => {
    const fixture = TestBed.createComponent(FillStatusComponent);
    fixture.componentRef.setInput('module', makeModule({ edited_fields: ['author'], field_sources: { author: 'manual' } }));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('no book text');
    expect(el.querySelector('button')).toBeNull();
  });
});

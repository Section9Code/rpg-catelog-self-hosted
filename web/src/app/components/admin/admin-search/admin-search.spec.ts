import { TestBed } from '@angular/core/testing';
import { AdminSearch, AdminSearchComponent } from './admin-search';

describe('AdminSearchComponent', () => {
  it('emits on submit and when the status changes', () => {
    const fixture = TestBed.createComponent(AdminSearchComponent);
    fixture.componentRef.setInput('current', { search: 'x', status: 'all' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const out: AdminSearch[] = [];
    fixture.componentInstance.searchChange.subscribe((s) => out.push(s));
    expect((el.querySelector('#admin-search') as HTMLInputElement).value).toBe('x');
    const status = el.querySelector('#admin-status') as HTMLSelectElement;
    status.value = 'unpublished';
    status.dispatchEvent(new Event('change'));
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(out).toEqual([{ search: 'x', status: 'unpublished' }, { search: 'x', status: 'unpublished' }]);
  });
});

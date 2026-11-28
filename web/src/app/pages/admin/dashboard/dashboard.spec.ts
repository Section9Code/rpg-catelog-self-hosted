import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ModuleService, SearchOptions } from '../../../services/module.service';
import { makeModule } from '../../../testing/fixtures';
import { DashboardPage } from './dashboard';

describe('DashboardPage', () => {
  it('shows totals and the newest modules', async () => {
    const search = (_f: object, o: SearchOptions) =>
      of(o.includeInactive ? { items: [makeModule()], total: 5, page: 1, pageSize: 8 } : { items: [], total: 3, page: 1, pageSize: 1 });
    TestBed.configureTestingModule({ imports: [DashboardPage], providers: [provideRouter([]), { provide: ModuleService, useValue: { search } }] });
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('dd')].map((d) => d.textContent?.trim())).toEqual(['5', '3', '2']);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(el.querySelector('tbody input')).toBeNull();
  });
});

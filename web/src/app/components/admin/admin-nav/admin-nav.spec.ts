import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminNavComponent } from './admin-nav';

describe('AdminNavComponent', () => {
  it('links the admin pages and emits log out', () => {
    TestBed.configureTestingModule({ imports: [AdminNavComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AdminNavComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/admin', '/admin/modules', '/admin/jobs', '/admin/import', '/admin/sources']);
    let out = 0;
    fixture.componentInstance.logout.subscribe(() => out++);
    el.querySelector('button')?.click();
    expect(out).toBe(1);
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HeaderComponent } from './header';

describe('HeaderComponent', () => {
  /**
   * Renders the header with the given admin state.
   */
  function render(isAdmin: boolean): HTMLElement {
    TestBed.configureTestingModule({ imports: [HeaderComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('isAdmin', isAdmin);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('links home and to the module list', () => {
    const el = render(false);
    expect(el.querySelector('a[href="/"]')).toBeTruthy();
    expect(el.querySelector('a[href="/modules"]')?.textContent).toContain('Browse');
    expect(el.querySelector('a[href="/library"]')?.textContent).toContain('Library');
  });

  it('shows Log in to visitors and Admin to admins', () => {
    expect(render(false).querySelector('a[href="/admin/login"]')?.textContent).toContain('Log in');
    TestBed.resetTestingModule();
    expect(render(true).querySelector('a[href="/admin"]')?.textContent).toContain('Admin');
  });
});

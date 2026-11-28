import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeModule } from '../../testing/fixtures';
import { ModuleGridComponent } from './module-grid';

describe('ModuleGridComponent', () => {
  /**
   * Renders the grid with the given modules.
   */
  function render(count: number): HTMLElement {
    TestBed.configureTestingModule({ imports: [ModuleGridComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ModuleGridComponent);
    fixture.componentRef.setInput('heading', 'Recently Added');
    fixture.componentRef.setInput('subtitle', 'Latest');
    fixture.componentRef.setInput('modules', Array.from({ length: count }, (_, i) => makeModule({ id: `m${i}` })));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the heading, the view all link and a card per module', () => {
    const el = render(2);
    expect(el.querySelector('h2')?.textContent).toContain('Recently Added');
    expect(el.querySelector('a[href="/modules"]')?.textContent).toContain('View all');
    expect(el.querySelectorAll('app-module-card')).toHaveLength(2);
  });

  it('says so when there are no modules', () => {
    expect(render(0).textContent).toContain('No modules published yet');
  });
});

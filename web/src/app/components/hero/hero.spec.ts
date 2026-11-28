import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HeroComponent } from './hero';

describe('HeroComponent', () => {
  /**
   * Renders the hero with the given inputs.
   */
  function render(inputs: Record<string, string>): HTMLElement {
    TestBed.configureTestingModule({ imports: [HeroComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HeroComponent);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the text and the call to action', () => {
    const el = render({ subtitle: 'Sub', heading: 'Head<br />Line', description: 'Desc', ctaLabel: 'Go', ctaRoute: '/modules' });
    expect(el.querySelector('h1')?.innerHTML).toContain('<br>');
    expect(el.textContent).toContain('Desc');
    expect(el.querySelector('a[href="/modules"]')?.textContent).toContain('Go');
  });

  it('has no button without a call to action', () => {
    expect(render({ subtitle: 'a', heading: 'b', description: 'c' }).querySelector('a')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeModule } from '../../testing/fixtures';
import { ModuleCardComponent } from './module-card';

describe('ModuleCardComponent', () => {
  /**
   * Renders a card for a module with the given overrides.
   */
  function render(overrides = {}) {
    TestBed.configureTestingModule({ imports: [ModuleCardComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ModuleCardComponent);
    fixture.componentRef.setInput('mod', makeModule(overrides));
    fixture.detectChanges();
    return fixture;
  }

  it('links to the module detail page', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/modules/tomb_of_horrors');
    expect(el.querySelector('h3')?.textContent).toContain('Tomb of Horrors');
  });

  it('shows the type in words and only two themes', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dungeon Crawl');
    expect(el.textContent).toContain('undead');
    expect(el.textContent).not.toContain('traps');
  });

  it('uses the stored thumbnail, and the placeholder when it fails', () => {
    const fixture = render({ cover_image_thumb: 'images/t/t_thumb.webp' });
    const img = (fixture.nativeElement as HTMLElement).querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('/files/images/t/t_thumb.webp');
    img.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(img.getAttribute('src')).toContain('placeholder-cover.svg');
  });

  it('labels the counts for screen readers', () => {
    expect((render().nativeElement as HTMLElement).textContent).toContain('characters');
  });
});

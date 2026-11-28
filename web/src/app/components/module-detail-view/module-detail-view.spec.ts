import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeModule } from '../../testing/fixtures';
import { ModuleDetailViewComponent } from './module-detail-view';
import { GameModule } from '../../models/module.model';

describe('ModuleDetailViewComponent', () => {
  let fixture: ComponentFixture<ModuleDetailViewComponent>;
  let el: HTMLElement;

  /**
   * Renders the view for a module with the given overrides.
   */
  function render(overrides: Partial<GameModule> = {}, isAdmin = false): void {
    TestBed.configureTestingModule({ imports: [ModuleDetailViewComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ModuleDetailViewComponent);
    fixture.componentRef.setInput('mod', makeModule(overrides));
    fixture.componentRef.setInput('isAdmin', isAdmin);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  /**
   * Finds a button by its visible text.
   */
  function button(text: string): HTMLButtonElement {
    return [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
  }

  it('shows the name, system and level', () => {
    render();
    expect(el.querySelector('h1')?.textContent).toContain('Tomb of Horrors');
    expect(el.textContent).toContain('AD&D 1e');
    expect(el.textContent).toContain('Level 10-14');
    expect(el.textContent).toContain('Dungeon Crawl');
  });

  it('keeps the GM summary hidden until asked', () => {
    render();
    const toggle = button('GM Summary');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.textContent).not.toContain('Acererak waits');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('#gm-summary')?.textContent).toContain('Acererak waits');
  });

  it('reveals whether rumours are true', () => {
    render({ rumours: [{ text: 'A lich lives here', is_true: true, notes: 'It does' }] });
    expect(el.textContent).not.toContain('It does');
    button('Reveal truth').click();
    fixture.detectChanges();
    expect(el.textContent).toContain('True');
    expect(el.textContent).toContain('It does');
  });

  it('expands sub locations', () => {
    render({
      adventure_locations: [{ name: 'Tomb', description: 'Deadly', type: 'dungeon', sub_locations: [{ name: 'False crypt', description: 'Trap' }] }],
    });
    button('sub-locations').click();
    fixture.detectChanges();
    expect(el.textContent).toContain('False crypt');
  });

  it('lists characters with readable roles', () => {
    render({ characters: [{ name: 'Acererak', description: 'Demilich', role: 'quest_giver', location: 'Crypt', alignment: 'neutral_evil' }] });
    expect(el.textContent).toContain('Quest Giver');
    expect(el.textContent).toContain('Neutral Evil');
  });

  it('opens purchase links in a new tab and says so', () => {
    render({ purchase_links: [{ retailer: 'DriveThruRPG', url: 'https://example.com', format: 'pdf' }] });
    const link = el.querySelector('a[href="https://example.com"]');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.textContent).toContain('opens in a new tab');
  });

  it('shows the Edit link only for admins', () => {
    render();
    expect(el.querySelector('a[href="/admin/modules/tomb_of_horrors"]')).toBeNull();
    TestBed.resetTestingModule();
    render({}, true);
    expect(el.querySelector('a[href="/admin/modules/tomb_of_horrors"]')).toBeTruthy();
  });
});

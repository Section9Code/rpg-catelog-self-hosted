import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ModuleService } from '../../services/module.service';
import { makeModule } from '../../testing/fixtures';
import { ModuleDetailPage } from './module-detail';

describe('ModuleDetailPage', () => {
  /**
   * Renders the page for an id, with the service either finding the module or failing.
   */
  async function render(found: boolean): Promise<HTMLElement> {
    const get = vi.fn(() => (found ? of(makeModule()) : throwError(() => new Error('404'))));
    TestBed.configureTestingModule({
      imports: [ModuleDetailPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'tomb_of_horrors' })) } },
        { provide: ModuleService, useValue: { get } },
      ],
    });
    const fixture = TestBed.createComponent(ModuleDetailPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(get).toHaveBeenCalledWith('tomb_of_horrors');
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the module', async () => {
    expect((await render(true)).querySelector('app-module-detail-view h1')?.textContent).toContain('Tomb of Horrors');
  });

  it('shows not found when the API has no such module', async () => {
    expect((await render(false)).querySelector('h1')?.textContent).toContain('Module not found');
  });
});

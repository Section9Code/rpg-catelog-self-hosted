import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CatalogMetaService } from '../../services/catalog-meta.service';
import { ModuleService } from '../../services/module.service';
import { makeModule } from '../../testing/fixtures';
import { HomePage } from './home';

describe('HomePage', () => {
  it('passes recent modules and totals to its components', async () => {
    TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [
        provideRouter([]),
        { provide: ModuleService, useValue: { recent: () => of([makeModule(), makeModule({ id: 'b' })]) } },
        { provide: CatalogMetaService, useValue: { summary: () => of({ modules: 2, characters: 0, hooks: 0, rumours: 0 }) } },
      ],
    });
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('app-module-card')).toHaveLength(2);
    expect(el.querySelector('dd')?.textContent?.trim()).toBe('2');
  });
});

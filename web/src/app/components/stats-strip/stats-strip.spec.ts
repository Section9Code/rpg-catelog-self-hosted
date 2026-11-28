import { TestBed } from '@angular/core/testing';
import { StatsStripComponent } from './stats-strip';

describe('StatsStripComponent', () => {
  it('shows nothing until totals arrive, then shows them', () => {
    const fixture = TestBed.createComponent(StatsStripComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('section')).toBeNull();
    fixture.componentRef.setInput('summary', { modules: 3, characters: 12, rumours: 7, hooks: 4 });
    fixture.detectChanges();
    expect([...el.querySelectorAll('dd')].map((d) => d.textContent?.trim())).toEqual(['3', '12', '7', '4']);
  });
});

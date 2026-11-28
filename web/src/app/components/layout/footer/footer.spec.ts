import { TestBed } from '@angular/core/testing';
import { FooterComponent } from './footer';

describe('FooterComponent', () => {
  it('renders a footer landmark', () => {
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('footer')?.textContent).toContain('RPG Catalog');
  });
});

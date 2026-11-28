import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PagerComponent } from './pager';

describe('PagerComponent', () => {
  let fixture: ComponentFixture<PagerComponent>;

  /**
   * Renders the pager for the given position.
   */
  function render(page: number, total: number): HTMLElement {
    fixture = TestBed.createComponent(PagerComponent);
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('pageSize', 10);
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is hidden when everything fits on one page', () => {
    expect(render(1, 10).querySelector('nav')).toBeNull();
  });

  it('shows the position and disables Previous on the first page', () => {
    const el = render(1, 25);
    expect(el.textContent).toContain('Page 1 of 3');
    const [prev, next] = [...el.querySelectorAll('button')];
    expect(prev?.disabled).toBe(true);
    expect(next?.disabled).toBe(false);
  });

  it('emits the next page', () => {
    const el = render(2, 25);
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe((p) => pages.push(p));
    el.querySelectorAll('button')[1]?.dispatchEvent(new Event('click'));
    expect(pages).toEqual([3]);
  });
});

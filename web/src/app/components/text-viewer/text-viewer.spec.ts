import { TestBed } from '@angular/core/testing';
import { TextViewerComponent } from './text-viewer';

describe('TextViewerComponent', () => {
  it('shows the text and offers the rest of a long book', () => {
    TestBed.configureTestingModule({ imports: [TextViewerComponent] });
    const fixture = TestBed.createComponent(TextViewerComponent);
    fixture.componentRef.setInput('text', '# Title\n\nSome text');
    fixture.componentRef.setInput('total', 72);
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('pre')!.textContent).toContain('Some text');
    expect(el.textContent).toContain('25% shown');
    el.querySelector('button')!.click();
    expect(more).toBe(1);
    fixture.componentRef.setInput('total', 18);
    fixture.detectChanges();
    expect(el.querySelector('button')).toBeNull();
  });
});

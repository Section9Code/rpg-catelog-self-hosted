import { TestBed } from '@angular/core/testing';
import { PdfDocument, PdfLoaderService } from '../../services/pdf-loader.service';
import { PdfViewerComponent } from './pdf-viewer';

describe('PdfViewerComponent', () => {
  /**
   * Renders the viewer over a fake PDF of the given length.
   */
  async function setup(pages = 5, fail = false) {
    const rendered: number[] = [];
    const doc: PdfDocument = {
      numPages: pages,
      getPage: async (n) => ({
        getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale }),
        render: () => {
          rendered.push(n);
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      }),
      destroy: async () => {},
    };
    const loader = { open: vi.fn(async () => (fail ? Promise.reject(new Error('Bad PDF')) : doc)) };
    TestBed.configureTestingModule({ imports: [PdfViewerComponent], providers: [{ provide: PdfLoaderService, useValue: loader }] });
    const fixture = TestBed.createComponent(PdfViewerComponent);
    fixture.componentRef.setInput('url', '/api/library/x/file?t=1');
    fixture.componentRef.setInput('page', 2);
    fixture.componentRef.setInput('title', 'Tomb');
    const moves: number[] = [];
    fixture.componentInstance.pageChange.subscribe((p) => moves.push(p));
    fixture.detectChanges();
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    }
    return { fixture, loader, rendered, moves, el: fixture.nativeElement as HTMLElement };
  }

  it('opens the PDF at the page asked for and moves with the buttons and box', async () => {
    const { el, loader, rendered, moves, fixture } = await setup();
    expect(loader.open).toHaveBeenCalledWith('/api/library/x/file?t=1');
    expect(rendered).toEqual([2]);
    expect(el.textContent).toContain('of 5');
    expect(el.querySelector('canvas')!.getAttribute('aria-label')).toBe('Page 2 of Tomb. The Text tab has the words.');
    const [prev, next] = [...el.querySelectorAll('button')] as HTMLButtonElement[];
    next!.click();
    prev!.click();
    const box = el.querySelector('#pdf-page') as HTMLInputElement;
    box.value = '99';
    box.dispatchEvent(new Event('change'));
    expect(moves).toEqual([3, 1, 5]);
    fixture.componentRef.setInput('page', 5);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r));
    expect(rendered).toEqual([2, 5]);
  });

  it('says when the PDF cannot be opened', async () => {
    const { el } = await setup(1, true);
    expect(el.textContent).toContain('The PDF could not be shown: Bad PDF');
  });
});

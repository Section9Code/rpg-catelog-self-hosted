import { TestBed } from '@angular/core/testing';
import { PdfDropComponent, splitConvertible } from './pdf-drop';

describe('splitConvertible', () => {
  it('keeps PDFs and DOCX files and names the rest', () => {
    const { accepted, skipped } = splitConvertible([new File(['x'], 'a.PDF'), new File(['x'], 'b.docx'), new File(['x'], 'c.png')]);
    expect(accepted.map((f) => f.name)).toEqual(['a.PDF', 'b.docx']);
    expect(skipped).toEqual(['c.png']);
  });
});

describe('PdfDropComponent', () => {
  /**
   * Picks the given files in the component's file input.
   */
  function pick(el: HTMLElement, files: File[]): void {
    const picker = el.querySelector('#pdf-files') as HTMLInputElement;
    Object.defineProperty(picker, 'files', { value: files, configurable: true });
    picker.dispatchEvent(new Event('change'));
  }

  it('emits convertible files and notes the ones left out', () => {
    const fixture = TestBed.createComponent(PdfDropComponent);
    fixture.componentRef.setInput('maxMb', 0.00001);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const sent: File[][] = [];
    fixture.componentInstance.upload.subscribe((f) => sent.push(f));

    pick(el, [new File(['x'], 'small.pdf'), new File(['x'.repeat(100)], 'big.pdf'), new File(['x'], 'notes.txt')]);
    fixture.detectChanges();
    expect(sent[0]?.map((f) => f.name)).toEqual(['small.pdf']);
    expect(el.textContent).toContain('not PDF or DOCX): notes.txt');
    expect(el.textContent).toContain('big.pdf');
  });

  it('shows progress and the upload results', () => {
    const fixture = TestBed.createComponent(PdfDropComponent);
    fixture.componentRef.setInput('busy', true);
    fixture.componentRef.setInput('progress', 40);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Uploading 40%');
    expect((el.querySelector('#pdf-files') as HTMLInputElement).disabled).toBe(true);

    fixture.componentRef.setInput('busy', false);
    fixture.componentRef.setInput('outcome', {
      results: [
        { file_name: 'a.pdf', library_item_id: '1', duplicate: false },
        { file_name: 'b.pdf', library_item_id: '2', duplicate: true },
      ],
      errors: [{ file_name: 'c.pdf', error: 'bad file' }],
    });
    fixture.detectChanges();
    const list = el.querySelector('[aria-label="Upload results"]')!.textContent!;
    expect(list).toContain('Queued');
    expect(list).toContain('Already in the library');
    expect(list).toContain('bad file');
  });
});

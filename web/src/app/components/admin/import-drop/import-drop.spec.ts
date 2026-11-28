import { TestBed } from '@angular/core/testing';
import { ImportDropComponent, ImportItem, pairImportFiles } from './import-drop';

describe('pairImportFiles', () => {
  it('pairs JSON files with covers of the same name and drops lone images', () => {
    const files = [new File(['{}'], 'b.json'), new File(['x'], 'b.png'), new File(['{}'], 'a.json'), new File(['x'], 'z.png')];
    const items = pairImportFiles(files);
    expect(items.map((i) => [i.name, i.cover?.name])).toEqual([['a', undefined], ['b', 'b.png']]);
  });
});

describe('ImportDropComponent', () => {
  it('emits picked files and shows results', () => {
    const fixture = TestBed.createComponent(ImportDropComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const sent: ImportItem[][] = [];
    fixture.componentInstance.importFiles.subscribe((i) => sent.push(i));
    const picker = el.querySelector('#import-files') as HTMLInputElement;
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'only.png')], configurable: true });
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(sent).toHaveLength(0);
    expect(el.textContent).toContain('No .json module files');
    Object.defineProperty(picker, 'files', { value: [new File(['{}'], 'm.json')], configurable: true });
    picker.dispatchEvent(new Event('change'));
    expect(sent[0]?.[0]?.name).toBe('m');
    fixture.componentRef.setInput('results', [{ name: 'm', status: 'failed', message: 'bad' }]);
    fixture.detectChanges();
    expect(el.querySelector('[aria-label="Import results"]')?.textContent).toContain('bad');
  });
});

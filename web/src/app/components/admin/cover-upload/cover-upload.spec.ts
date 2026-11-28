import { TestBed } from '@angular/core/testing';
import { CoverUploadComponent } from './cover-upload';

describe('CoverUploadComponent', () => {
  it('shows the cover and emits a picked file', () => {
    const fixture = TestBed.createComponent(CoverUploadComponent);
    fixture.componentRef.setInput('coverPath', 'images/a/a_thumb.webp');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('img')?.getAttribute('src')).toContain('/files/images/a/a_thumb.webp');
    const files: File[] = [];
    fixture.componentInstance.coverSelected.subscribe((f) => files.push(f));
    const picker = el.querySelector('#cover-file') as HTMLInputElement;
    const file = new File(['x'], 'c.png', { type: 'image/png' });
    Object.defineProperty(picker, 'files', { value: [file] });
    picker.dispatchEvent(new Event('change'));
    expect(files).toEqual([file]);
  });
});

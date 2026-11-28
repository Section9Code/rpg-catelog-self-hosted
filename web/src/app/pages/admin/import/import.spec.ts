import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ModuleService } from '../../../services/module.service';
import { makeModule } from '../../../testing/fixtures';
import { ImportPage } from './import';

describe('ImportPage', () => {
  it('imports each module and reports imported, skipped and failed', () => {
    const replies = [
      of(makeModule({ id: 'a' })),
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'exists' } })),
      throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'bad field' } })),
    ];
    const importFn = vi.fn(() => replies.shift());
    TestBed.configureTestingModule({ imports: [ImportPage], providers: [provideRouter([]), { provide: ModuleService, useValue: { import: importFn } }] });
    const fixture = TestBed.createComponent(ImportPage);
    fixture.detectChanges();
    const items = ['a', 'b', 'c'].map((name) => ({ name, json: new File(['{}'], `${name}.json`) }));
    (fixture.componentInstance as unknown as { onImport: (i: typeof items) => void }).onImport(items);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(importFn).toHaveBeenCalledTimes(3);
    expect(text).toContain('imported');
    expect(text).toContain('skipped');
    expect(text).toContain('bad field');
    expect(text).toContain('Review unpublished modules');
  });
});

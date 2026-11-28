import { TestBed } from '@angular/core/testing';
import { PDF_WORKER_URL, PdfLoaderService } from './pdf-loader.service';

describe('PdfLoaderService', () => {
  it('is provided app wide and points PDF.js at the copied worker', () => {
    expect(TestBed.inject(PdfLoaderService)).toBeInstanceOf(PdfLoaderService);
    expect(PDF_WORKER_URL).toBe('/pdfjs/pdf.worker.min.mjs');
  });
});

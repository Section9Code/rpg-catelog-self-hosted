import { Injectable } from '@angular/core';

/** The parts of a loaded PDF the viewer uses. */
export interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}

/** The parts of one PDF page the viewer uses. */
export interface PdfPage {
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: { canvas: HTMLCanvasElement; viewport: { width: number; height: number } }): { promise: Promise<void>; cancel(): void };
}

/** Where the PDF.js worker is served, copied there from pdfjs-dist at build time. */
export const PDF_WORKER_URL = '/pdfjs/pdf.worker.min.mjs';

/**
 * Loads PDFs with PDF.js. PDF.js itself is only downloaded the first time a PDF is opened.
 * Large files load in ranges, so page 42 of a 300 page book opens without fetching the rest.
 */
@Injectable({ providedIn: 'root' })
export class PdfLoaderService {
  /**
   * Opens the PDF at the URL.
   */
  async open(url: string): Promise<PdfDocument> {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
    const task = pdfjs.getDocument({ url, disableAutoFetch: true, rangeChunkSize: 1 << 20 });
    const doc = await task.promise;
    return {
      numPages: doc.numPages,
      getPage: async (n) => (await doc.getPage(n)) as unknown as PdfPage,
      // Destroying the loading task also releases the document and its worker.
      destroy: () => task.destroy(),
    };
  }
}

import * as mupdf from 'mupdf';

/** Facts read straight from a PDF with mupdf, with no model call. */
export interface PdfFacts {
  pageCount: number;
  /** The title in the PDF metadata, or an empty string. */
  title: string;
}

/** Resolution page 1 is rendered at for the cover. */
const COVER_DPI = 150;

/**
 * Opens a PDF held in memory. Throws when the bytes are not a readable PDF.
 */
function openPdf(data: Buffer): mupdf.Document {
  return mupdf.Document.openDocument(data, 'application/pdf');
}

/**
 * Reads the page count and the metadata title of a PDF.
 */
export function readPdfFacts(data: Buffer): PdfFacts {
  const doc = openPdf(data);
  try {
    const title = (doc.getMetaData('info:Title') ?? '').trim();
    return { pageCount: doc.countPages(), title };
  } finally {
    doc.destroy();
  }
}

/**
 * Renders page 1 of a PDF as a PNG, the same way the extraction CLI does.
 */
export function renderCover(data: Buffer, dpi = COVER_DPI): Buffer {
  const doc = openPdf(data);
  try {
    const page = doc.loadPage(0);
    const scale = dpi / 72;
    const pixmap = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
    return Buffer.from(pixmap.asPNG());
  } finally {
    doc.destroy();
  }
}

/**
 * Extracts the plain text of every page, joined with a page break marker.
 * This is the fallback converter when Docling is not running.
 */
export function extractPdfText(data: Buffer): string {
  const doc = openPdf(data);
  try {
    const pages: string[] = [];
    for (let i = 0; i < doc.countPages(); i++) {
      pages.push(doc.loadPage(i).toStructuredText('preserve-whitespace').asText());
    }
    return pages.join('\n\n--- PAGE BREAK ---\n\n');
  } finally {
    doc.destroy();
  }
}

import { extractPdfText } from '../lib/pdf.js';

/** Turns a document into markdown. Runs locally: nothing leaves the machine. */
export interface Converter {
  /** Short name saved on the job, such as docling or mupdf. */
  readonly name: string;
  /** Converts the file and returns its markdown. */
  convert(data: Buffer, fileName: string, mimeType: string): Promise<string>;
}

/** The fetch function the converter uses. Tests pass a fake. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** A Docling Serve task, as the async endpoints report it. */
interface DoclingTask {
  task_id: string;
  task_status: string;
}

/** The parts of a Docling conversion result that the pipeline reads. */
interface DoclingResult {
  status?: string;
  errors?: { error_message?: string; message?: string }[];
  document?: { md_content?: string | null };
}

/** Settings for the Docling converter. */
export interface DoclingOptions {
  baseUrl: string;
  timeoutMs: number;
  /** How long one status poll may wait on the server, in seconds. */
  pollWaitSeconds?: number;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Converts files with a Docling Serve container, using its async endpoints so that
 * long books do not hit the sync endpoint's time limit.
 */
export class DoclingConverter implements Converter {
  readonly name = 'docling';
  private readonly fetch: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;

  /**
   * Creates a converter for the Docling Serve at options.baseUrl.
   */
  constructor(private readonly options: DoclingOptions) {
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /**
   * Uploads the file, waits for the task to finish and returns the markdown.
   * Throws with Docling's own message when the conversion fails or times out.
   */
  async convert(data: Buffer, fileName: string, mimeType: string): Promise<string> {
    const form = new FormData();
    form.append('files', new Blob([new Uint8Array(data)], { type: mimeType }), fileName);
    form.append('to_formats', 'md');
    form.append('image_export_mode', 'placeholder');
    form.append('do_ocr', 'true');
    form.append('abort_on_error', 'false');

    let task = await this.json<DoclingTask>(`${this.options.baseUrl}/v1/convert/file/async`, {
      method: 'POST',
      body: form,
    });
    const deadline = Date.now() + this.options.timeoutMs;
    const wait = this.options.pollWaitSeconds ?? 10;
    while (!isFinished(task.task_status)) {
      if (Date.now() > deadline) throw new Error('Docling did not finish the conversion in time');
      const before = Date.now();
      task = await this.json<DoclingTask>(
        `${this.options.baseUrl}/v1/status/poll/${encodeURIComponent(task.task_id)}?wait=${wait}`,
      );
      // The server holds the poll for up to `wait` seconds; sleep only if it answered at once.
      if (!isFinished(task.task_status) && Date.now() - before < 1000) await this.sleep(2000);
    }
    if (task.task_status !== 'success' && task.task_status !== 'partial_success') {
      throw new Error(`Docling conversion ${task.task_status}`);
    }
    const result = await this.json<DoclingResult>(
      `${this.options.baseUrl}/v1/result/${encodeURIComponent(task.task_id)}`,
    );
    const markdown = result.document?.md_content ?? '';
    if (!markdown.trim()) {
      const reason = result.errors?.map((e) => e.error_message ?? e.message).filter(Boolean).join('; ');
      throw new Error(`Docling returned no text${reason ? `: ${reason}` : ''}`);
    }
    return markdown;
  }

  /**
   * Sends a request to Docling and parses the JSON reply, throwing on any non 2xx status.
   */
  private async json<T>(url: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await this.fetch(url, init);
    } catch (err) {
      throw new Error(`Cannot reach Docling at ${this.options.baseUrl}: ${(err as Error).message}`);
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Docling answered ${response.status}${body ? `: ${body.slice(0, 300)}` : ''}`);
    }
    return (await response.json()) as T;
  }
}

/**
 * Returns true when a Docling task status is final.
 */
function isFinished(status: string): boolean {
  return status === 'success' || status === 'partial_success' || status === 'failure' || status === 'skipped';
}

/**
 * Converts PDFs to plain text with mupdf. Lighter than Docling but loses headings and tables,
 * and cannot read scanned pages. Used when CONVERTER=mupdf.
 */
export class MupdfConverter implements Converter {
  readonly name = 'mupdf';

  /**
   * Returns the PDF's text. Only PDFs are supported.
   */
  async convert(data: Buffer, _fileName: string, mimeType: string): Promise<string> {
    if (mimeType !== 'application/pdf') throw new Error('The mupdf converter only reads PDFs');
    const text = extractPdfText(data);
    if (!text.replace(/--- PAGE BREAK ---/g, '').trim()) {
      throw new Error('The PDF has no text layer. Use the Docling converter, which can OCR scanned pages');
    }
    return text;
  }
}

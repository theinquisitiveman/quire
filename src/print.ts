// Paged.js does not export its browser polyfill, so it is referenced by path and served as a static asset.
import pagedPolyfill from '../node_modules/pagedjs/dist/paged.polyfill.js?url';
import { imagePaths, type BookSession } from './bookfs';
import type { Book } from './model';
import { isDesktop } from './platform';
import { printDocument, printParts, type PrintOptions, type PrintParts } from './render';

/** Image sources in a desktop print job: the image's path in the book folder after this prefix. */
export const PRINT_IMAGE_SCHEME = 'quire-image:';

export interface PrintJob {
  parts: PrintParts;
  /** Library folder on disk and the book's folder in it, for loading images. */
  root: string;
  dir: string;
}

/** Absolute URL of the Paged.js polyfill, loadable from a sandboxed srcdoc iframe. */
export const pagedUrl = () => new URL(pagedPolyfill, location.href).href;

export interface PrintMessage {
  source: 'quire-print';
  type: 'ready' | 'done';
  jobId: string;
  pages: number;
}

export function isPrintMessage(e: MessageEvent, frame: HTMLIFrameElement | null, jobId: string): e is MessageEvent<PrintMessage> {
  return !!frame && e.source === frame.contentWindow && e.data?.source === 'quire-print' && e.data.jobId === jobId;
}

/**
 * Sandbox for print frames: scripts for Paged.js, modals for the print dialog, and our origin so
 * the book's images (object URLs) load. Section HTML has been through the editor schema, so the
 * only scripts in the frame are ours.
 */
export const PRINT_SANDBOX = 'allow-scripts allow-modals allow-same-origin';

export function printFrameDoc(book: Book, opts: Omit<PrintOptions, 'pagedUrl'>, images?: Map<string, string>): string {
  return printDocument(book, { ...opts, pagedUrl: pagedUrl() }, images);
}

/** Object URLs for every image in the book. */
export async function bookImages(book: Book, session: BookSession): Promise<Map<string, string>> {
  return session.imageUrls(book.chapters.map((c) => c.html).join(''));
}

/**
 * Paginate the book and open the print dialog, where "Save as PDF" produces the
 * print-ready file. On the web this runs in an off-screen frame and resolves when the
 * dialog closes; in the Mac app it opens a print window (see printWindow.ts).
 */
export async function printBook(book: Book, session: BookSession): Promise<void> {
  if (isDesktop()) {
    // The print window reads the images from disk itself; the page refers to them by path.
    const paths = new Map(book.chapters.flatMap((c) => imagePaths(c.html)).map((p) => [p, `${PRINT_IMAGE_SCHEME}${p}`]));
    const { invoke } = await import('@tauri-apps/api/core');
    const job: PrintJob = { parts: printParts(book, paths), root: session.folder.root ?? '', dir: session.dir };
    await invoke('open_print_window', { payload: JSON.stringify(job), title: book.title });
    return;
  }
  const images = await bookImages(book, session);
  return new Promise((resolve) => {
    const jobId = crypto.randomUUID();
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', PRINT_SANDBOX);
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0;';
    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      frame.remove();
      resolve();
    };
    const onMessage = (e: MessageEvent) => {
      if (isPrintMessage(e, frame, jobId) && e.data.type === 'done') cleanup();
    };
    window.addEventListener('message', onMessage);
    frame.srcdoc = printFrameDoc(book, { jobId, autoPrint: true }, images);
    document.body.appendChild(frame);
  });
}

import { invoke } from '@tauri-apps/api/core';
import { mimeOf } from './bookfs';
import { macFolder } from './macFolder';
import { pagedUrl, PRINT_IMAGE_SCHEME, type PrintJob } from './print';
import { pagedScreenCss } from './render';

/**
 * Desktop print window. The Mac web view ignores window.print(), so this window lays out
 * the pages with Paged.js and then asks the app to open the native print dialog
 * (which has "Save as PDF"). The window stays open as a preview afterwards.
 */
export async function runPrintWindow() {
  const { parts, root, dir } = JSON.parse(await invoke<string>('take_print_job')) as PrintJob;
  document.documentElement.lang = parts.lang;
  document.title = `${parts.title} — Print`;
  const style = document.createElement('style');
  style.textContent = parts.css;
  document.head.appendChild(style);
  document.body.innerHTML = parts.body; // normalised through the editor schema when loaded; metadata is escaped

  // Load the book's images from disk before laying out pages, so page breaks account for them.
  const folder = macFolder(root);
  await Promise.all(
    Array.from(document.querySelectorAll<HTMLImageElement>(`img[src^="${PRINT_IMAGE_SCHEME}"]`)).map(async (img) => {
      const path = img.getAttribute('src')!.slice(PRINT_IMAGE_SCHEME.length);
      const bytes = await folder.readBinary(`${dir}/${path}`).catch(() => null);
      if (!bytes) return img.remove();
      img.src = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeOf(path) }));
      await img.decode().catch(() => undefined);
    }),
  );

  (window as unknown as { PagedConfig: object }).PagedConfig = {
    auto: true,
    after: () => {
      const screen = document.createElement('style');
      screen.textContent = pagedScreenCss();
      document.head.appendChild(screen);
      invoke('print_this_window').catch((err) => alert(`Could not open the print dialog: ${err}`));
    },
  };
  const script = document.createElement('script');
  script.src = pagedUrl();
  document.head.appendChild(script);
}

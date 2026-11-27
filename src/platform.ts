import { browserFolder, canPickFolder, ensurePermission, handleFolder, pickFolderHandle, savedFolderHandle, type Folder } from './folders';
import { downloadBlob } from './util';

/** True inside the Tauri desktop app. */
export const isDesktop = () => '__TAURI_INTERNALS__' in window;

const MAC_LIBRARY_KEY = 'quire.libraryPath';
const BROWSER_STORAGE_KEY = 'quire.chooseBrowserStorage';

function getPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function setPref(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* remembered for this session only */
  }
}
const savedMacPath = () => getPref(MAC_LIBRARY_KEY);

/** Keep books in browser storage (the only option in Safari and Firefox). */
export function chooseBrowserStorage(): Folder {
  setPref(BROWSER_STORAGE_KEY, '1');
  return browserFolder;
}

/** The library folder to open at start-up without asking, if there is one. */
export async function restoreLibrary(): Promise<Folder | 'needs-permission' | null> {
  if (isDesktop()) {
    const path = savedMacPath();
    if (!path) return null;
    const { macFolder } = await import('./macFolder');
    return macFolder(path);
  }
  if (canPickFolder() && !getPref(BROWSER_STORAGE_KEY)) {
    const handle = await savedFolderHandle();
    if (!handle) return null;
    // Chrome asks again after a restart; the request needs a click, so the library screen offers it.
    return (await (handle as unknown as { queryPermission(o: object): Promise<string> }).queryPermission({ mode: 'readwrite' })) === 'granted'
      ? handleFolder(handle)
      : 'needs-permission';
  }
  return browserFolder;
}

/** Re-grant access to the remembered Chrome folder. Call from a click. */
export async function reopenLibrary(): Promise<Folder | null> {
  const handle = await savedFolderHandle();
  return handle && (await ensurePermission(handle)) ? handleFolder(handle) : null;
}

/** Ask the user for a library folder. Returns null if they cancel. */
export async function chooseLibrary(): Promise<Folder | null> {
  if (isDesktop()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const path = await open({ directory: true, title: 'Choose a folder for your books' });
    if (typeof path !== 'string') return null;
    setPref(MAC_LIBRARY_KEY, path);
    const { macFolder } = await import('./macFolder');
    return macFolder(path);
  }
  try {
    const folder = handleFolder(await pickFolderHandle());
    setPref(BROWSER_STORAGE_KEY, null);
    return folder;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}

/** Save a generated file (EPUB, zip): a Save dialog on the desktop, a download on the web. */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  if (!isDesktop()) return downloadBlob(blob, filename);
  const { save } = await import('@tauri-apps/plugin-dialog');
  const { writeFile } = await import('@tauri-apps/plugin-fs');
  const ext = filename.split('.').pop() ?? '';
  const path = await save({ defaultPath: filename, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  if (path) await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
}

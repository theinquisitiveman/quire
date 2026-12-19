import Dexie, { type EntityTable } from 'dexie';

/**
 * A library folder: one sub-folder per book, each holding Markdown files.
 * Paths are relative to the library root and use "/" ("Harbour Lights/The Storm.md").
 */
export interface Folder {
  kind: 'mac' | 'chrome' | 'browser';
  /** Shown to the user, e.g. the folder name or "This browser". */
  name: string;
  /** Absolute path on disk (Mac app only). */
  root?: string;
  listDirs(): Promise<string[]>;
  /** Every file under `dir`, at any depth, as paths relative to `dir`; hidden files and folders skipped. */
  listTree(dir: string): Promise<string[]>;
  /** File text, or null when the file does not exist. */
  read(path: string): Promise<string | null>;
  /** File bytes (images), or null when the file does not exist. */
  readBinary(path: string): Promise<Uint8Array | null>;
  /** Writes the file, creating its folder if needed. */
  write(path: string, text: string): Promise<void>;
  writeBinary(path: string, data: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  /** Only browser storage deletes whole books; on disk that is left to Finder or Obsidian. */
  removeDir?(dir: string): Promise<void>;
}

const split = (path: string) => {
  const i = path.lastIndexOf('/');
  return { dir: path.slice(0, i), name: path.slice(i + 1) };
};
const visible = (name: string) => !name.startsWith('.');

/* ---------- Browser storage (IndexedDB) ---------- */

interface StoredFile {
  path: string;
  /** The book folder: the first path segment. */
  book: string;
  text: string;
  /** Binary content (images), when the file is not text. */
  data?: Blob;
}
interface Meta {
  key: string;
  value: unknown;
}
/** Quire 0.1 kept whole books as JSON rows here; kept for one-time migration. */
export interface LegacyBook {
  id: string;
}

export const db = new Dexie('quire') as Dexie & {
  books: EntityTable<LegacyBook, 'id'>;
  files: EntityTable<StoredFile, 'path'>;
  meta: EntityTable<Meta, 'key'>;
};
db.version(1).stores({ books: 'id, updatedAt' });
db.version(2).stores({ books: 'id, updatedAt', files: 'path, dir', meta: 'key' });
db.version(3)
  .stores({ books: 'id, updatedAt', files: 'path, book', meta: 'key' })
  .upgrade((tx) => tx.table('files').toCollection().modify((f: StoredFile & { dir?: string }) => {
    f.book = f.path.split('/')[0];
    delete f.dir;
  }));

export const browserFolder: Folder = {
  kind: 'browser',
  name: 'This browser',
  async listDirs() {
    return [...new Set((await db.files.toArray()).map((f) => f.book))].filter(visible);
  },
  async listTree(dir) {
    // Files are indexed by book (the first folder); a deeper folder is listed by path prefix.
    const prefix = `${dir}/`;
    return (await db.files.where('book').equals(dir.split('/')[0]).toArray())
      .filter((f) => f.path.startsWith(prefix))
      .map((f) => f.path.slice(prefix.length))
      .filter((rel) => rel.split('/').every(visible));
  },
  async read(path) {
    const f = await db.files.get(path);
    return f && !f.data ? f.text : null;
  },
  async readBinary(path) {
    const f = await db.files.get(path);
    return f?.data ? new Uint8Array(await f.data.arrayBuffer()) : null;
  },
  async write(path, text) {
    await db.files.put({ path, book: path.split('/')[0], text });
  },
  async writeBinary(path, data) {
    await db.files.put({ path, book: path.split('/')[0], text: '', data: new Blob([data as Uint8Array<ArrayBuffer>]) });
  },
  async remove(path) {
    await db.files.delete(path);
  },
  async removeDir(dir) {
    await db.files.where('book').equals(dir).delete();
  },
};

/* ---------- A folder on disk through the File System Access API (Chrome, Edge) ---------- */

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  values(): AsyncIterable<FileSystemHandle>;
};

export const canPickFolder = () => 'showDirectoryPicker' in window;

async function entries(handle: FileSystemDirectoryHandle) {
  const out: FileSystemHandle[] = [];
  for await (const h of (handle as PermissionHandle).values()) out.push(h);
  return out;
}

function isNotFound(err: unknown) {
  return err instanceof DOMException && (err.name === 'NotFoundError' || err.name === 'TypeMismatchError');
}

export function handleFolder(root: FileSystemDirectoryHandle): Folder {
  const dirHandle = async (dir: string, create = false) => {
    let h = root;
    for (const part of dir.split('/').filter(Boolean)) h = await h.getDirectoryHandle(part, { create });
    return h;
  };
  const fileOf = async (path: string) => {
    const { dir, name } = split(path);
    return (await dirHandle(dir)).getFileHandle(name);
  };
  async function walk(h: FileSystemDirectoryHandle, prefix: string, out: string[]) {
    for (const e of await entries(h)) {
      if (!visible(e.name)) continue;
      if (e.kind === 'file') out.push(prefix + e.name);
      else await walk(e as FileSystemDirectoryHandle, `${prefix}${e.name}/`, out);
    }
    return out;
  }
  return {
    kind: 'chrome',
    name: root.name,
    async listDirs() {
      return (await entries(root)).filter((h) => h.kind === 'directory' && visible(h.name)).map((h) => h.name);
    },
    async listTree(dir) {
      try {
        return await walk(await dirHandle(dir), '', []);
      } catch (err) {
        if (isNotFound(err)) return [];
        throw err;
      }
    },
    async read(path) {
      try {
        return await (await fileOf(path)).getFile().then((f) => f.text());
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },
    async readBinary(path) {
      try {
        return new Uint8Array(await (await (await fileOf(path)).getFile()).arrayBuffer());
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },
    async write(path, text) {
      await this.writeBinary(path, new TextEncoder().encode(text));
    },
    async writeBinary(path, data) {
      const { dir, name } = split(path);
      const file = await (await dirHandle(dir, true)).getFileHandle(name, { create: true });
      const w = await file.createWritable();
      await w.write(data as Uint8Array<ArrayBuffer>);
      await w.close();
    },
    async remove(path) {
      const { dir, name } = split(path);
      try {
        await (await dirHandle(dir)).removeEntry(name);
      } catch (err) {
        if (!isNotFound(err)) throw err;
      }
    },
  };
}

export async function pickFolderHandle(): Promise<FileSystemDirectoryHandle> {
  const handle = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker({ id: 'quire-library', mode: 'readwrite' });
  await db.meta.put({ key: 'library-handle', value: handle });
  return handle;
}

export async function savedFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  return ((await db.meta.get('library-handle'))?.value as FileSystemDirectoryHandle | undefined) ?? null;
}

/** Re-grant access to a remembered folder. Must run from a click. */
export async function ensurePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as PermissionHandle;
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

export async function forgetFolderHandle() {
  await db.meta.delete('library-handle');
}

/** Ask the browser not to evict browser-stored books under storage pressure. */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => undefined);
}

import { exists, mkdir, readDir, readFile, readTextFile, remove, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { Folder } from './folders';

/** A library folder on disk, read and written by the Tauri desktop app. */
export function macFolder(root: string): Folder {
  const abs = (path: string) => `${root}/${path}`;
  const visible = (name: string) => !name.startsWith('.');
  async function walk(dir: string, prefix: string, out: string[]) {
    for (const e of await readDir(dir)) {
      if (!visible(e.name)) continue;
      if (e.isDirectory) await walk(`${dir}/${e.name}`, `${prefix}${e.name}/`, out);
      else if (e.isFile) out.push(prefix + e.name);
    }
    return out;
  }
  async function ensureDir(path: string) {
    const dir = abs(path).slice(0, abs(path).lastIndexOf('/'));
    if (!(await exists(dir))) await mkdir(dir, { recursive: true });
  }
  return {
    kind: 'mac',
    name: root.split('/').pop() || root,
    root,
    async listDirs() {
      return (await readDir(root)).filter((e) => e.isDirectory && visible(e.name)).map((e) => e.name);
    },
    async listTree(dir) {
      return (await exists(abs(dir))) ? walk(abs(dir), '', []) : [];
    },
    async read(path) {
      return (await exists(abs(path))) ? readTextFile(abs(path)) : null;
    },
    async readBinary(path) {
      return (await exists(abs(path))) ? readFile(abs(path)) : null;
    },
    async write(path, text) {
      await ensureDir(path);
      await writeTextFile(abs(path), text);
    },
    async writeBinary(path, data) {
      await ensureDir(path);
      await writeFile(abs(path), data);
    },
    async remove(path) {
      if (await exists(abs(path))) await remove(abs(path));
    },
  };
}

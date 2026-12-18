import type { Folder } from './folders';

/** An in-memory library folder. */
export function memFolder(): Folder & { files: Map<string, string | Uint8Array> } {
  const files = new Map<string, string | Uint8Array>();
  return {
    kind: 'browser',
    name: 'memory',
    files,
    async listDirs() {
      return [...new Set([...files.keys()].map((p) => p.split('/')[0]))];
    },
    async listTree(dir) {
      return [...files.keys()].filter((p) => p.startsWith(dir + '/')).map((p) => p.slice(dir.length + 1));
    },
    async read(p) {
      const v = files.get(p);
      return typeof v === 'string' ? v : null;
    },
    async readBinary(p) {
      const v = files.get(p);
      return v instanceof Uint8Array ? v : null;
    },
    async write(p, t) {
      files.set(p, t);
    },
    async writeBinary(p, d) {
      files.set(p, d);
    },
    async remove(p) {
      files.delete(p);
    },
  };
}

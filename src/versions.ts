import type { Folder } from './folders';
import { isGenerated, wordCount, type Book } from './model';
import { sectionText } from './mentions';

/*
 * Version history: snapshots of the manuscript, one JSON file each in the book's
 * Planning/Versions folder (Obsidian lists only notes, so they stay out of the way). A snapshot is taken when a book
 * is opened, at most once a day, and whenever you save one by name. Restoring copies a
 * section's text back through the normal save, so it is itself undoable by restoring again.
 */

export interface VersionSection {
  id: string;
  title: string;
  html: string;
}

export interface Version {
  /** File name stem: the time it was taken, sortable. */
  id: string;
  at: string;
  label: string;
  words: number;
  sections: VersionSection[];
}

const KEEP = 60;
const dirOf = (book: string) => `${book}/Planning/Versions`;
const stamp = (d: Date) => d.toISOString().replace(/[:.]/g, '-');

export async function listVersions(folder: Folder, book: string): Promise<{ id: string; at: Date }[]> {
  const names = await folder.listTree(dirOf(book)).catch(() => [] as string[]);
  return names
    .filter((n) => n.endsWith('.json') && !n.includes('/'))
    .map((n) => n.slice(0, -5))
    .sort()
    .reverse()
    .map((id) => ({ id, at: new Date(id.replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1:$2:$3.$4Z')) }));
}

export async function readVersion(folder: Folder, book: string, id: string): Promise<Version | null> {
  const text = await folder.read(`${dirOf(book)}/${id}.json`);
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Version;
    return Array.isArray(v.sections) ? { ...v, id } : null;
  } catch {
    return null;
  }
}

export async function saveVersion(folder: Folder, book: Book, label: string, now = new Date()): Promise<Version> {
  const sections = book.chapters.filter((c) => !isGenerated(c)).map((c) => ({ id: c.id, title: c.title, html: c.html }));
  const v: Version = { id: stamp(now), at: now.toISOString(), label, words: sections.reduce((n, s) => n + wordCount(s.html), 0), sections };
  await folder.write(`${dirOf(book.dir)}/${v.id}.json`, JSON.stringify(v));
  const all = await listVersions(folder, book.dir);
  for (const old of all.slice(KEEP)) await folder.remove(`${dirOf(book.dir)}/${old.id}.json`);
  return v;
}

/** A snapshot on opening, unless one was taken today or nothing changed since the last. */
export function dailyVersion(folder: Folder, book: Book, now = new Date()): Promise<boolean> {
  // Opening a book twice at once (as React does in development) makes one snapshot, not two.
  const key = `${folder.name}/${book.dir}`;
  const running = opening.get(key);
  if (running) return running;
  const task = takeDailyVersion(folder, book, now).finally(() => opening.delete(key));
  opening.set(key, task);
  return task;
}
const opening = new Map<string, Promise<boolean>>();

async function takeDailyVersion(folder: Folder, book: Book, now: Date): Promise<boolean> {
  const [last] = await listVersions(folder, book.dir);
  if (last && last.at.toDateString() === now.toDateString()) return false;
  if (last) {
    const prev = await readVersion(folder, book.dir, last.id);
    const same = prev && JSON.stringify(prev.sections) === JSON.stringify(book.chapters.filter((c) => !isGenerated(c)).map((c) => ({ id: c.id, title: c.title, html: c.html })));
    if (same) return false;
  }
  await saveVersion(folder, book, 'Opened', now);
  return true;
}

export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

/** Paragraph-level differences from an old text to a new one. */
export function diffParagraphs(oldHtml: string, newHtml: string): DiffLine[] {
  const split = (html: string) => sectionText({ html } as never).split('\n').map((l) => l.trim()).filter(Boolean);
  const a = split(oldHtml), b = split(newHtml);
  // Longest common subsequence over paragraphs: a few hundred per section at most.
  const n = a.length, m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ kind: 'removed', text: a[i++] });
    else out.push({ kind: 'added', text: b[j++] });
  }
  while (i < n) out.push({ kind: 'removed', text: a[i++] });
  while (j < m) out.push({ kind: 'added', text: b[j++] });
  return out;
}

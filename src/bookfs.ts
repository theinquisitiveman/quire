import JSZip from 'jszip';
import YAML from 'yaml';
import { isLanguage, restoreLegacyBackup, restoreTheme, type SectionDraft } from './content';
import type { Folder } from './folders';
import { htmlToMarkdown, markdownToHtml, parseFrontmatter, setField, stringifyFrontmatter } from './markdown';
import {
  CHAPTER_TYPES, chapterNumbers, displayTitle, isGenerated, placeGenerated, safeName, TYPE_ALIASES, uniqueName, wordCount,
  type Book, type Chapter, type ChapterType, type Matter,
} from './model';
import { THEME_PRESETS } from './themes';

/*
 * A book is a folder in the library, laid out the way an Obsidian vault holds it:
 *
 *   The Long Road/
 *     The Long Road.md      the index note: frontmatter `type: book`, title, subtitle, author…;
 *                                  its "## Front Matter", "## Contents" and "## Back Matter" lists link
 *                                  the sections in reading order
 *     Front Matter/01 Copyright.md
 *     Manuscript/01 Part name/00 Part name (part opener).md
 *     Manuscript/01 Part name/01 Chapter.md
 *     Back Matter/01 Notes.md
 *     images/…
 *
 * A section note has frontmatter (`type`, optional `subtitle`, `words`, …), then "# Title",
 * an optional italic subtitle line, and the text. Quire rewrites a note only when it changed
 * in Quire, edits frontmatter in place, and regenerates only the three lists in the index note.
 */

export const FRONT_DIR = 'Front Matter';
export const BODY_DIR = 'Manuscript';
export const BACK_DIR = 'Back Matter';
const LIST_HEADINGS: Record<Matter, string> = { front: 'Front Matter', body: 'Contents', back: 'Back Matter' };

const isStr = (v: unknown): v is string => typeof v === 'string';
const indexPath = (dir: string) => `${dir}/${dir}.md`;

/* ---------- Paths ---------- */

const dirname = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const stem = (p: string) => p.slice(p.lastIndexOf('/') + 1).replace(/\.md$/i, '');

/** Resolve `rel` against folder `base` ("Manuscript/01 Part" + "../../images/a.png" → "images/a.png"). Null if it leaves the book. */
export function resolvePath(base: string, rel: string): string | null {
  const parts = base ? base.split('/') : [];
  for (const seg of rel.split('/')) {
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** The relative path from folder `fromDir` to `to` (both relative to the book folder). */
export function relativePath(fromDir: string, to: string): string {
  const a = fromDir ? fromDir.split('/') : [];
  const b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}

const isExternal = (src: string) => /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/');

/** Rewrite <img src> in section HTML. */
function mapImageSources(html: string, fn: (src: string) => string): string {
  return html.replace(/(<img\b[^>]*?\bsrc=")([^"]*)(")/g, (_m, a: string, src: string, b: string) => {
    const decoded = src.replace(/&amp;/g, '&');
    return a + fn(decoded).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + b;
  });
}

/** Paths of the images a section uses, relative to the book folder. */
export function imagePaths(html: string): string[] {
  const out: string[] = [];
  mapImageSources(html, (src) => (out.push(src), src));
  return out.filter((s) => s && !isExternal(s));
}

/* ---------- Library ---------- */

/** Book statuses offered in the library, stored as `status:` in the index note. */
export const BOOK_STATUSES = ['Idea', 'Outlining', 'Drafting', 'Revising', 'Editing', 'Ready to publish', 'Published'];

export interface BookSummary {
  dir: string;
  title: string;
  author: string;
  /** The index note's `status`, or '' when unset. */
  status: string;
  /** The index note's `series`, or ''. */
  series: string;
  words: number;
  chapters: number;
}

/** Rough word count of Markdown text, for notes without a `words` value. */
const markdownWords = (md: string) =>
  md.replace(/^\[\^[^\]]+\]:.*$/gm, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').split(/\s+/).filter((w) => /\w/.test(w)).length;

export async function listLibrary(folder: Folder): Promise<BookSummary[]> {
  const out: BookSummary[] = [];
  for (const dir of await folder.listDirs()) {
    const text = await folder.read(indexPath(dir));
    if (text === null) continue;
    const { data, body } = parseFrontmatter(text);
    if (data.type !== 'book') continue;
    // Totals from the sections' own `words` values, which Quire keeps current as you edit.
    let words = 0;
    let chapters = 0;
    for (const path of (await indexSections(folder, dir, body)).paths) {
      const fm = parseFrontmatter((await folder.read(`${dir}/${path}`)) ?? '');
      words += typeof fm.data.words === 'number' ? fm.data.words : markdownWords(fm.body);
      if (readType(fm.data.type) === 'chapter') chapters++;
    }
    out.push({
      dir,
      title: isStr(data.title) && data.title ? data.title : dir,
      author: isStr(data.author) ? data.author : '',
      status: isStr(data.status) ? data.status : '',
      series: isStr(data.series) ? data.series.trim() : '',
      words,
      chapters,
    });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

/** Set a book's status in its index note, changing only that line. '' clears it. */
export async function setBookStatus(folder: Folder, dir: string, status: string): Promise<void> {
  const text = await folder.read(indexPath(dir));
  if (text === null) throw new Error(`“${dir}” has no index note.`);
  const { doc, body } = parseFrontmatter(text);
  if ((doc.get('status') ?? '') === status) return;
  doc.set('status', status || null);
  await folder.write(indexPath(dir), stringifyFrontmatter(doc, body));
}

/** The section notes an index note links to, in order, and the links that lead nowhere. */
async function indexSections(folder: Folder, dir: string, indexBody: string) {
  const files = await folder.listTree(dir);
  const resolve = linkResolver(dir, files);
  const paths: string[] = [];
  const missing: string[] = [];
  for (const line of indexBody.split(/\r?\n/)) {
    if (!/^\s*[-*+]\s/.test(line)) continue;
    const target = linkTarget(line);
    if (!target) continue;
    const path = resolve(target);
    if (!path || path === `${dir}.md`) missing.push(target.split('/').pop() ?? target);
    else if (!paths.includes(path)) paths.push(path);
  }
  return { files, paths, missing };
}

/* ---------- Section notes ---------- */

interface Source {
  doc: YAML.Document;
  /** The note's text after the title and subtitle lines, exactly as on disk. */
  bodyMd: string;
  /** The HTML that text loaded as; while the section still has it, `bodyMd` is written back unchanged. */
  html: string;
}

function readType(v: unknown): ChapterType {
  if (!isStr(v)) return 'chapter';
  const t = TYPE_ALIASES[v.toLowerCase()] ?? v.toLowerCase();
  return t in CHAPTER_TYPES && !CHAPTER_TYPES[t as ChapterType].generated ? (t as ChapterType) : 'chapter';
}

function matterOf(type: ChapterType, path: string): Matter {
  if (type !== 'none') return CHAPTER_TYPES[type].matter;
  const top = path.split('/')[0].toLowerCase();
  return top === FRONT_DIR.toLowerCase() ? 'front' : top === BACK_DIR.toLowerCase() ? 'back' : 'body';
}

/** A whole line in italics (`*…*` or `_…_`), but not bold (`**…**`). */
const ITALIC_LINE = /^(\*|_)(?!\1)(.+?)(?<!\1)\1$/;

export function parseSection(path: string, text: string): { chapter: Chapter; source: Source } {
  const { data, doc, body } = parseFrontmatter(text);
  const type = readType(data.type);
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  const skipBlank = () => {
    while (i < lines.length && !lines[i].trim()) i++;
  };
  skipBlank();
  let title = isStr(data.title) ? data.title : stem(path).replace(/^\d+\s+/, '');
  const h1 = /^#\s+(.*?)\s*#*\s*$/.exec(lines[i] ?? '');
  if (h1) {
    title = h1[1];
    i++;
    skipBlank();
  }
  let subtitle = isStr(data.subtitle) ? data.subtitle : '';
  const italic = ITALIC_LINE.exec((lines[i] ?? '').trim());
  if (h1 && italic && (lines[i + 1] ?? '').trim() === '' && (!subtitle || italic[2].trim() === subtitle.trim())) {
    subtitle ||= italic[2].trim();
    i++;
    skipBlank();
  }
  const bodyMd = lines.slice(i).join('\n');
  const html = mapImageSources(markdownToHtml(bodyMd), (src) =>
    isExternal(src) ? src : resolvePath(dirname(path), src) ?? src,
  );
  const goal = typeof data.goal === 'number' && data.goal > 0 ? data.goal : undefined;
  const notes = isStr(data.notes) && data.notes.trim() ? data.notes : undefined;
  return { chapter: { id: path, type, title, subtitle, matter: matterOf(type, path), html, ...(goal ? { goal } : {}), ...(notes ? { notes } : {}) }, source: { doc, bodyMd, html } };
}

function composeSection(book: Book, ch: Chapter, source: Source | undefined, number: number | undefined, words: number): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ book: `[[${book.dir}]]` });
  setField(doc, 'type', ch.type);
  if (source?.doc.has('chapter') || (!source && ch.type === 'chapter')) setField(doc, 'chapter', number);
  setField(doc, 'subtitle', ch.subtitle.trim() || undefined);
  setField(doc, 'words', words);
  // Only values Quire reads as its own are changed: a `goal` or `notes` of another shape is someone else's.
  if (ch.goal || typeof doc.get('goal') === 'number') setField(doc, 'goal', ch.goal || undefined);
  if (ch.notes?.trim() || typeof doc.get('notes') === 'string') setField(doc, 'notes', ch.notes?.trim() ? ch.notes : undefined);
  const body =
    source && ch.html === source.html
      ? source.bodyMd
      : htmlToMarkdown(mapImageSources(ch.html, (src) => (isExternal(src) ? src : encodeURI(relativePath(dirname(ch.id), src)))));
  const head = `${ch.title.trim() ? `# ${ch.title.trim()}\n\n` : ''}${ch.subtitle.trim() ? `*${ch.subtitle.trim()}*\n\n` : ''}`;
  return stringifyFrontmatter(doc, head + body.replace(/^\n+/, ''));
}

/* ---------- The index note ---------- */

/** "[[Book/Manuscript/01 X|X]]" → "Book/Manuscript/01 X". */
function linkTarget(line: string): string | null {
  const m = /\[\[([^\]]+)\]\]/.exec(line);
  return m ? m[1].split('|')[0].split('#')[0].trim().replace(/\.md$/i, '') : null;
}

/** Resolves a wikilink to a note in the book the way Obsidian does: full path, then shorter paths, then name. */
function linkResolver(dir: string, files: string[]) {
  // macOS may store "â" decomposed while a link has it composed, so compare in one Unicode form.
  const key = (s: string) => s.normalize('NFC').toLowerCase();
  const notes = files.filter((f) => f.toLowerCase().endsWith('.md')).map((path) => ({ path, k: key(path.slice(0, -3)) }));
  return (target: string): string | null => {
    const t = key(target);
    const d = key(dir) + '/';
    const withoutBook = t.startsWith(d) ? t.slice(d.length) : t;
    const name = withoutBook.split('/').pop();
    return (
      notes.find((n) => n.k === withoutBook) ??
      notes.find((n) => n.k.endsWith('/' + withoutBook)) ??
      notes.find((n) => n.k.split('/').pop() === name)
    )?.path ?? null;
  };
}

type WordsOf = (ch: Chapter) => number;

function sectionLists(book: Book, numbers: Map<string, number>, wordsOf: WordsOf | null): Record<Matter, string> {
  const lists: Record<Matter, string[]> = { front: [], body: [], back: [] };
  let inPart = false;
  for (const ch of book.chapters) {
    if (isGenerated(ch)) continue;
    const link = `[[${book.dir}/${ch.id.replace(/\.md$/i, '')}|${displayTitle(ch, numbers.get(ch.id)).replace(/[|\]]/g, ' ')}]]`;
    const count = wordsOf ? ` · ${wordsOf(ch).toLocaleString('en-US')} words` : '';
    if (ch.matter !== 'body') {
      lists[ch.matter].push(`- ${link}${count}`);
    } else if (ch.type === 'part') {
      inPart = true;
      lists.body.push(`- **${link}**`);
    } else {
      lists.body.push(`${inPart && ch.type === 'chapter' ? '    ' : ''}- ${link}${count}`);
      if (ch.type !== 'chapter') inPart = false;
    }
  }
  return { front: lists.front.join('\n'), body: lists.body.join('\n'), back: lists.back.join('\n') };
}

/** Replace the list under "## heading" (up to the next heading), adding the heading if the list is new. */
function replaceList(body: string, heading: string, list: string, before?: string): string {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading.toLowerCase()}`);
  if (start < 0) {
    if (!list) return body;
    const block = ['', `## ${heading}`, '', list, ''];
    const at = before ? lines.findIndex((l) => l.trim().toLowerCase() === `## ${before.toLowerCase()}`) : -1;
    if (at >= 0) lines.splice(at, 0, ...block.slice(1));
    else lines.push(...block);
    return lines.join('\n');
  }
  let end = start + 1;
  while (end < lines.length && !/^#{1,2}\s/.test(lines[end])) end++;
  return [...lines.slice(0, start + 1), '', ...(list ? [list, ''] : []), ...lines.slice(end)].join('\n');
}

interface IndexSource {
  doc: YAML.Document;
  body: string;
}

const DEFAULT_THEME = JSON.stringify(THEME_PRESETS.classic);

/** What the index note says about the book's structure and settings, for deciding whether to rewrite it. */
function indexShape(book: Book, numbers: Map<string, number>): string {
  return JSON.stringify([book.title, book.subtitle, book.author, book.publisher, book.language, book.series, book.goal ?? 0, book.deadline ?? '', book.theme, sectionLists(book, numbers, null)]);
}

function composeIndex(book: Book, numbers: Map<string, number>, source: IndexSource | undefined, wordsOf: WordsOf): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'book' });
  setField(doc, 'type', 'book');
  setField(doc, 'title', book.title);
  setField(doc, 'subtitle', book.subtitle || (source?.doc.has('subtitle') ? '' : undefined));
  setField(doc, 'author', book.author || (source?.doc.has('author') ? '' : undefined));
  if (book.publisher || doc.has('publisher')) setField(doc, 'publisher', book.publisher);
  if (book.language !== 'en' || doc.has('language')) setField(doc, 'language', book.language);
  if (book.series || doc.has('series')) setField(doc, 'series', book.series);
  if (book.goal || typeof doc.get('goal') === 'number') setField(doc, 'goal', book.goal || undefined);
  if (book.deadline || /^\d{4}-\d{2}-\d{2}$/.test(String(doc.get('deadline') ?? ''))) setField(doc, 'deadline', book.deadline || undefined);
  if (JSON.stringify(book.theme) !== DEFAULT_THEME || doc.has('quire')) setField(doc, 'quire', { theme: book.theme });
  const chapters = book.chapters.filter((c) => c.type === 'chapter').length;
  const words = book.chapters.reduce((n, c) => n + (isGenerated(c) ? 0 : wordsOf(c)), 0);
  if (doc.has('chapters')) setField(doc, 'chapters', chapters);
  if (doc.has('words')) setField(doc, 'words', words);
  if (!source) doc.set('tags', ['book']);

  const lists = sectionLists(book, numbers, wordsOf);
  let body = source?.body ?? `\n# ${book.title}\n`;
  body = replaceList(body, LIST_HEADINGS.front, lists.front, LIST_HEADINGS.body);
  body = replaceList(body, LIST_HEADINGS.body, lists.body, LIST_HEADINGS.back);
  body = replaceList(body, LIST_HEADINGS.back, lists.back);
  body = body
    .replace(/^(- \*\*Chapters:\*\*) [\d,]+/m, `$1 ${chapters.toLocaleString('en-US')}`)
    .replace(/^(- \*\*Words:\*\*) [\d,]+/m, `$1 ${words.toLocaleString('en-US')}`);
  return stringifyFrontmatter(doc, body.replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n'));
}

/* ---------- A book open for editing ---------- */

/** Matches the conflict copies Quire writes, so they are not read as notes of their own. */
export const CONFLICT_COPY = / \(conflict \d{4}-\d\d-\d\d \d\d\.\d\d\)( \d+)?\.md$/i;

/**
 * Before Quire writes `next` to `path` (relative to the library), keep the note on disk as
 * "<name> (conflict …).md" if it changed since Quire last read or wrote it (`known`).
 * Returns the copy's path, or null when there was nothing to keep.
 */
export async function keepOutsideChange(folder: Folder, path: string, known: string | undefined, next: string, taken: Iterable<string>): Promise<string | null> {
  const onDisk = await folder.read(path);
  if (onDisk === null || onDisk === next || onDisk === known) return null;
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.');
  const copy = uniqueName(`${path.replace(/\.md$/i, '')} (conflict ${stamp})`, taken, '.md');
  await folder.write(copy, onDisk);
  return copy;
}

export interface SaveResult {
  /** Conflict copies written because a note changed outside Quire while it had unsaved edits here. */
  conflicts: string[];
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
export const mimeOf = (path: string) => MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

/**
 * Keeps an open book in step with its folder.
 *
 * - A note is written only when what Quire would write for it changed since it was loaded,
 *   so notes not edited in Quire keep their exact text.
 * - Before writing, the note on disk is compared with what was last read or written. If it
 *   changed outside Quire, that version is kept as "<name> (conflict …).md" beside it.
 * - A removed section's note is deleted only if nobody changed it outside Quire.
 */
export class BookSession {
  private disk = new Map<string, string>();
  private composed = new Map<string, string>();
  private sources = new Map<string, Source>();
  private indexSource: IndexSource | undefined;
  private indexShapeAtLoad = '';
  private images = new Map<string, Promise<string | null>>();
  /** Every file path in the book folder (relative to it), for choosing new unique names. */
  readonly paths = new Set<string>();

  constructor(readonly folder: Folder, readonly dir: string) {}

  private abs = (path: string) => `${this.dir}/${path}`;
  private get indexFile() {
    return `${this.dir}.md`;
  }

  async load(): Promise<{ book: Book; missing: string[] }> {
    const indexText = await this.folder.read(indexPath(this.dir));
    if (indexText === null) throw new Error(`“${this.dir}” has no index note (${this.dir}.md), so it is not a book.`);
    const { data, doc, body } = parseFrontmatter(indexText);
    const { files, paths, missing } = await indexSections(this.folder, this.dir, body);
    this.paths.clear();
    files.forEach((f) => this.paths.add(f));
    this.disk = new Map([[this.indexFile, indexText]]);
    this.sources.clear();
    const chapters: Chapter[] = [];
    for (const path of paths) {
      const text = (await this.folder.read(this.abs(path))) ?? '';
      this.disk.set(path, text);
      const { chapter, source } = parseSection(path, text);
      chapters.push(chapter);
      this.sources.set(path, source);
    }
    const quire = data.quire && typeof data.quire === 'object' ? (data.quire as Record<string, unknown>) : {};
    const book: Book = {
      dir: this.dir,
      uid: isStr(data.uid) && data.uid ? data.uid : stableUid(`${this.dir}|${data.author ?? ''}`),
      title: isStr(data.title) && data.title ? data.title : this.dir,
      subtitle: isStr(data.subtitle) ? data.subtitle : '',
      author: isStr(data.author) ? data.author : '',
      publisher: isStr(data.publisher) ? data.publisher : '',
      language: isLanguage(data.language) ? data.language : 'en',
      series: isStr(data.series) ? data.series.trim() : '',
      ...(typeof data.goal === 'number' && data.goal > 0 ? { goal: data.goal } : {}),
      ...(isStr(data.deadline) && /^\d{4}-\d{2}-\d{2}$/.test(data.deadline) ? { deadline: data.deadline } : data.deadline instanceof Date ? { deadline: data.deadline.toISOString().slice(0, 10) } : {}),
      chapters: placeGenerated(chapters),
      theme: restoreTheme(quire.theme),
    };
    this.indexSource = { doc, body };
    this.composed = this.composeAll(book);
    this.indexShapeAtLoad = indexShape(book, chapterNumbers(book));
    return { book, missing };
  }

  /** A section's word count: the note's own `words` value until the section is edited in Quire. */
  private wordsOf = (ch: Chapter): number => {
    const source = this.sources.get(ch.id);
    const stored = source?.doc.get('words');
    return source && ch.html === source.html && typeof stored === 'number' ? stored : wordCount(ch.html);
  };

  private composeAll(book: Book): Map<string, string> {
    const numbers = chapterNumbers(book);
    const out = new Map<string, string>();
    for (const ch of book.chapters) {
      if (!isGenerated(ch)) out.set(ch.id, composeSection(book, ch, this.sources.get(ch.id), numbers.get(ch.id), this.wordsOf(ch)));
    }
    return out;
  }

  /** Write `text` to the note at `path`, keeping an outside change as a conflict copy. */
  private async put(path: string, text: string, conflicts: string[]) {
    const copy = await keepOutsideChange(this.folder, this.abs(path), this.disk.get(path), text, [...this.paths].map(this.abs));
    if (copy) {
      const rel = copy.slice(this.dir.length + 1);
      this.paths.add(rel);
      conflicts.push(rel);
    }
    await this.folder.write(this.abs(path), text);
    this.disk.set(path, text);
    this.paths.add(path);
  }

  async save(book: Book): Promise<SaveResult> {
    const conflicts: string[] = [];
    const next = this.composeAll(book);
    for (const [path, text] of next) {
      if (this.composed.get(path) === text && this.disk.has(path)) continue;
      await this.put(path, text, conflicts);
    }
    const numbers = chapterNumbers(book);
    const shape = indexShape(book, numbers);
    if (shape !== this.indexShapeAtLoad || !this.disk.has(this.indexFile)) {
      await this.put(this.indexFile, composeIndex(book, numbers, this.indexSource, this.wordsOf), conflicts);
      this.indexSource = parseFrontmatter(this.disk.get(this.indexFile)!);
      this.indexShapeAtLoad = shape;
    }
    for (const path of this.composed.keys()) {
      if (next.has(path)) continue;
      if ((await this.folder.read(this.abs(path))) === this.disk.get(path)) {
        await this.folder.remove(this.abs(path));
        this.paths.delete(path);
      }
      this.disk.delete(path);
      this.sources.delete(path);
    }
    this.composed = next;
    return { conflicts };
  }

  /** True when a note the book uses changed on disk since Quire last read or wrote it. */
  async changedOutside(): Promise<boolean> {
    for (const [path, text] of this.disk) {
      if ((await this.folder.read(this.abs(path))) !== text) return true;
    }
    return false;
  }

  /**
   * A new section with a note path in the usual folder: Front Matter, Back Matter, or the
   * Manuscript folder (inside the part the anchor section belongs to), numbered after the
   * notes already there.
   */
  newSection(book: Book, draft: SectionDraft, anchorId?: string): Chapter {
    const matter = CHAPTER_TYPES[draft.type].matter;
    const anchor = book.chapters.find((c) => c.id === anchorId && !isGenerated(c));
    let folder = matter === 'front' ? FRONT_DIR : matter === 'back' ? BACK_DIR : BODY_DIR;
    if (matter === 'body' && draft.type !== 'part' && anchor?.matter === 'body' && anchor.id.startsWith(BODY_DIR + '/')) folder = dirname(anchor.id);
    const label = draft.title.trim() || displayTitle({ ...draft, id: '', subtitle: '', matter }, undefined);
    // The next number among the notes and part folders directly inside `dir`.
    const numberIn = (dir: string) => {
      const taken = [...this.paths]
        .filter((p) => p.startsWith(dir + '/'))
        .map((p) => Number(/^(\d+)\s/.exec(p.slice(dir.length + 1).split('/')[0])?.[1] ?? 0));
      return String(Math.max(0, ...taken) + 1).padStart(2, '0');
    };
    let path: string;
    if (draft.type === 'part') {
      const partDir = uniqueName(`${BODY_DIR}/${numberIn(BODY_DIR)} ${safeName(label)}`, this.paths);
      path = `${partDir}/00 ${safeName(label)} (part opener).md`;
      this.paths.add(partDir);
    } else {
      path = uniqueName(`${folder}/${numberIn(folder)} ${safeName(label)}`, this.paths, '.md');
    }
    this.paths.add(path);
    return { id: path, type: draft.type, title: draft.title, subtitle: '', matter, html: draft.html };
  }

  /** An object URL for an image in the book (path relative to the book folder), or null if missing. */
  imageUrl(path: string): Promise<string | null> {
    let hit = this.images.get(path);
    if (!hit) {
      hit = this.folder.readBinary(this.abs(path)).then((bytes) =>
        bytes ? URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeOf(path) })) : null,
      );
      this.images.set(path, hit);
    }
    return hit;
  }

  /** Object URLs for every image the given HTML uses. */
  async imageUrls(html: string): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    await Promise.all(imagePaths(html).map(async (p) => {
      const url = await this.imageUrl(p);
      if (url) out.set(p, url);
    }));
    return out;
  }

  readImage(path: string) {
    return this.folder.readBinary(this.abs(path));
  }

  /** Release image memory. */
  close() {
    for (const p of this.images.values()) p.then((u) => u && URL.revokeObjectURL(u));
    this.images.clear();
  }
}

/** A UUID-shaped identifier derived from text, so books without a `uid` keep the same EPUB id. */
function stableUid(text: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x5bd1e995) >>> 0;
  }
  const hex = (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).repeat(2);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/* ---------- Creating, importing, exporting ---------- */

async function freeDir(folder: Folder, wanted: string) {
  return uniqueName(safeName(wanted), await folder.listDirs());
}

/** Write a new book folder from its sections. */
async function writeNewBook(folder: Folder, meta: Omit<Book, 'dir' | 'uid' | 'chapters' | 'series'>, drafts: SectionDraft[]): Promise<string> {
  const dir = await freeDir(folder, meta.title);
  const session = new BookSession(folder, dir);
  const book: Book = { ...meta, dir, uid: crypto.randomUUID(), series: '', chapters: [] };
  for (const d of drafts) book.chapters.push(session.newSection(book, d, book.chapters.at(-1)?.id));
  book.chapters = placeGenerated(book.chapters);
  await session.save(book);
  return dir;
}

export function createBook(folder: Folder, title: string, author: string): Promise<string> {
  const year = new Date().getFullYear();
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return writeNewBook(
    folder,
    { title, subtitle: '', author, publisher: '', language: 'en', theme: { ...THEME_PRESETS.classic } },
    [
      { type: 'copyright', title: 'Copyright', html: `<p>Copyright © ${year} ${esc(author)}</p><p>All rights reserved.</p>` },
      { type: 'chapter', title: '', html: '<p></p>' },
    ],
  );
}

/** A Quire 0.1 JSON backup becomes a book folder. */
export async function importLegacyBackup(folder: Folder, json: string): Promise<string> {
  const { sections, ...meta } = restoreLegacyBackup(json);
  return writeNewBook(folder, meta, sections);
}

/** The whole book folder (notes and images) as a zip. Call after saving. */
export async function exportBookZip(session: BookSession): Promise<Blob> {
  const zip = new JSZip();
  for (const path of await session.folder.listTree(session.dir)) {
    const full = `${session.dir}/${path}`;
    if (path.toLowerCase().endsWith('.md')) zip.file(full, (await session.folder.read(full)) ?? '');
    else {
      const bytes = await session.folder.readBinary(full);
      if (bytes) zip.file(full, bytes);
    }
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

const MAX_IMPORT_BYTES = 500 * 1024 * 1024;
const IMPORTABLE = /\.(md|png|jpe?g|gif|webp|avif|svg)$/i;

/** Import a zipped book folder (as exported, or zipped in Finder): its notes and images. */
export async function importBookZip(folder: Folder, data: Blob): Promise<string> {
  if (data.size > MAX_IMPORT_BYTES) throw new Error('That file is larger than 500 MB.');
  const zip = await JSZip.loadAsync(data);
  const files = Object.values(zip.files).filter((f) => !f.dir && !f.name.includes('__MACOSX'));
  const index = files.find((f) => {
    const parts = f.name.split('/');
    return parts.length >= 2 && parts.at(-1) === `${parts.at(-2)}.md`;
  });
  if (!index) throw new Error('The zip has no book folder with an index note (“Book/Book.md”).');
  const prefix = index.name.slice(0, index.name.lastIndexOf('/') + 1);
  const dir = await freeDir(folder, prefix.slice(0, -1).split('/').pop() ?? 'Imported book');
  let total = 0;
  for (const f of files) {
    if (!f.name.startsWith(prefix)) continue;
    const rel = f.name.slice(prefix.length);
    const segments = rel.split('/');
    // Only notes and images, nothing hidden, nothing that could leave the book folder.
    if (!IMPORTABLE.test(rel) || segments.some((s) => !s || s === '..' || s.startsWith('.') || safeName(s) !== s)) continue;
    const target = rel === index.name.slice(prefix.length) ? `${dir}.md` : rel;
    if (rel.toLowerCase().endsWith('.md')) {
      const text = await f.async('string');
      total += text.length;
      if (total > MAX_IMPORT_BYTES) throw new Error('The book is larger than 500 MB.');
      await folder.write(`${dir}/${target}`, text);
    } else {
      const bytes = await f.async('uint8array');
      total += bytes.length;
      if (total > MAX_IMPORT_BYTES) throw new Error('The book is larger than 500 MB.');
      await folder.writeBinary(`${dir}/${target}`, bytes);
    }
  }
  return dir;
}

/** One-time move of Quire 0.1 books (JSON rows in IndexedDB) into browser-stored book folders. */
export async function migrateLegacyBrowserBooks(folder: Folder): Promise<void> {
  const { db } = await import('./folders');
  if (await db.meta.get('legacy-migrated')) return;
  for (const row of await db.books.toArray()) {
    await importLegacyBackup(folder, JSON.stringify({ ...row, format: 'quire-book' }));
  }
  // The old rows are kept, untouched, in case anything needs recovering by hand.
  await db.meta.put({ key: 'legacy-migrated', value: Date.now() });
}

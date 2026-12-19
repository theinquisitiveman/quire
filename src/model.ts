import type { Theme } from './themes';

export type Matter = 'front' | 'body' | 'back';

/**
 * Section types, named as they appear in a note's `type:` frontmatter.
 * `matter` is the default placement; a `none` section takes its placement from its folder.
 * The title page and contents are generated: they have no file and a fixed place.
 */
export const CHAPTER_TYPES = {
  title: { label: 'Title page', matter: 'front', heading: false, inToc: false, generated: true },
  copyright: { label: 'Copyright', matter: 'front', heading: false, inToc: false, generated: false },
  dedication: { label: 'Dedication', matter: 'front', heading: false, inToc: false, generated: false },
  epigraph: { label: 'Epigraph', matter: 'front', heading: false, inToc: false, generated: false },
  toc: { label: 'Contents', matter: 'front', heading: true, inToc: false, generated: true },
  foreword: { label: 'Foreword', matter: 'front', heading: true, inToc: true, generated: false },
  preface: { label: 'Preface', matter: 'front', heading: true, inToc: true, generated: false },
  introduction: { label: 'Introduction', matter: 'front', heading: true, inToc: true, generated: false },
  prologue: { label: 'Prologue', matter: 'body', heading: true, inToc: true, generated: false },
  part: { label: 'Part', matter: 'body', heading: true, inToc: true, generated: false },
  chapter: { label: 'Chapter', matter: 'body', heading: true, inToc: true, generated: false },
  subchapter: { label: 'Subchapter', matter: 'body', heading: true, inToc: false, generated: false },
  scene: { label: 'Scene', matter: 'body', heading: false, inToc: false, generated: false },
  epilogue: { label: 'Epilogue', matter: 'body', heading: true, inToc: true, generated: false },
  afterword: { label: 'Afterword', matter: 'back', heading: true, inToc: true, generated: false },
  acknowledgments: { label: 'Acknowledgments', matter: 'back', heading: true, inToc: true, generated: false },
  'about-the-author': { label: 'About the author', matter: 'back', heading: true, inToc: true, generated: false },
  'also-by': { label: 'Also by', matter: 'back', heading: true, inToc: true, generated: false },
  bibliography: { label: 'Bibliography', matter: 'back', heading: true, inToc: true, generated: false },
  none: { label: 'Section', matter: 'body', heading: true, inToc: true, generated: false },
} as const satisfies Record<string, { label: string; matter: Matter; heading: boolean; inToc: boolean; generated: boolean }>;

export type ChapterType = keyof typeof CHAPTER_TYPES;

/** Sections that carry on the chapter before them, on the same page: a subchapter under its heading, a scene after a scene break. */
export const continuesChapter = (type: ChapterType) => type === 'subchapter' || type === 'scene';

/** Older type names still accepted when reading. */
export const TYPE_ALIASES: Record<string, ChapterType> = { 'about-author': 'about-the-author', 'about the author': 'about-the-author' };

export interface Chapter {
  /**
   * The section's note, relative to the book folder ("Manuscript/01 Part/02 Name.md"),
   * or "title page" / "contents" for the generated sections.
   */
  id: string;
  type: ChapterType;
  title: string;
  subtitle: string;
  matter: Matter;
  /**
   * Editor HTML, normalised through the editor schema. Image sources are relative to the
   * book folder ("images/x.png"); footnotes are <sup data-fn> references and <div data-fn-def> notes.
   */
  html: string;
  /** A word goal for the section (`goal:`), if set. */
  goal?: number;
  /** Notes about the section (`notes:`), not part of the book. */
  notes?: string;
}

export interface Book {
  /** Folder name of the book inside the library. */
  dir: string;
  /** Stable identifier, used as the EPUB package id. */
  uid: string;
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  language: string;
  /** The series the book belongs to (`series:` in the index note), or ''. Books in a series share a story bible. */
  series: string;
  /** The book's word goal and the date it is due (`goal:` and `deadline:` in the index note), if set. */
  goal?: number;
  deadline?: string;
  chapters: Chapter[];
  theme: Theme;
}

export const TITLE_PAGE_ID = 'title page';
export const CONTENTS_ID = 'contents';

export const isGenerated = (ch: Chapter) => CHAPTER_TYPES[ch.type].generated;

export function generatedSection(type: 'title' | 'toc'): Chapter {
  return { id: type === 'title' ? TITLE_PAGE_ID : CONTENTS_ID, type, title: CHAPTER_TYPES[type].label, subtitle: '', matter: 'front', html: '' };
}

/**
 * Put the generated sections where books have them: the title page first, the contents
 * after the opening pages (copyright, dedication, epigraph, also by), before any
 * foreword, preface, introduction or the main text.
 */
export function placeGenerated(chapters: Chapter[]): Chapter[] {
  const rest = chapters.filter((c) => !isGenerated(c));
  const opening = ['copyright', 'dedication', 'epigraph', 'also-by'];
  let at = 0;
  while (at < rest.length && rest[at].matter === 'front' && opening.includes(rest[at].type)) at++;
  return [generatedSection('title'), ...rest.slice(0, at), generatedSection('toc'), ...rest.slice(at)];
}

/** A file or folder name safe on macOS, Windows and in Obsidian links. */
export function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80) || 'Untitled';
}

/** A name not in `taken` (compared case-insensitively, as macOS does), adding " 2", " 3"… if needed. */
export function uniqueName(base: string, taken: Iterable<string>, ext = ''): string {
  const used = new Set([...taken].map((t) => t.toLowerCase()));
  let name = `${base}${ext}`;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}${ext}`;
  return name;
}

/** Chapter and part numbers, each counted in reading order. */
export function chapterNumbers(book: Book): Map<string, number> {
  const numbers = new Map<string, number>();
  let chapters = 0;
  let parts = 0;
  for (const ch of book.chapters) {
    if (ch.type === 'chapter') numbers.set(ch.id, ++chapters);
    if (ch.type === 'part') numbers.set(ch.id, ++parts);
  }
  return numbers;
}

/** The title readers see for a section, falling back to its number for untitled chapters. */
export function displayTitle(ch: Chapter, number?: number): string {
  if (ch.title.trim()) return ch.title.trim();
  return ch.type === 'chapter' || ch.type === 'part' ? `${CHAPTER_TYPES[ch.type].label} ${number ?? ''}`.trim() : CHAPTER_TYPES[ch.type].label;
}

/** A title as printed: leading status markers used while writing ("🟡 Andrew Jackson") are left out. */
export const printedTitle = (title: string) => title.replace(/^(?:[\p{Extended_Pictographic}\u{FE0F}\u{200D}]+\s*)+/u, '');

export function wordCount(html: string): number {
  const text = html.replace(/<div data-fn-def[\s\S]*?<\/div>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
  return text.split(/\s+/).filter((w) => /\w/.test(w)).length;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

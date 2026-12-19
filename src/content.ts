import { generateHTML, generateJSON, Mark, mergeAttributes, Node } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import StarterKit from '@tiptap/starter-kit';
import { CHAPTER_TYPES, type ChapterType } from './model';
import { FONTS, THEME_PRESETS, TRIMS, type Theme } from './themes';

/** A footnote marker in the text: Markdown `[^label]`. */
export const FootnoteRef = Node.create({
  name: 'footnoteRef',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { label: { default: '', parseHTML: (el) => el.getAttribute('data-fn') ?? '', renderHTML: () => ({}) } };
  },
  parseHTML: () => [{ tag: 'sup[data-fn]' }],
  renderHTML: ({ node }) => ['sup', { 'data-fn': node.attrs.label, class: 'fn-ref' }, String(node.attrs.label)],
});

/** A footnote's text: Markdown `[^label]: text`. Kept where it was written, usually at the end. */
export const FootnoteDef = Node.create({
  name: 'footnoteDef',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes() {
    return { label: { default: '', parseHTML: (el) => el.getAttribute('data-fn-def') ?? '', renderHTML: () => ({}) } };
  },
  parseHTML: () => [{ tag: 'div[data-fn-def]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-fn-def': node.attrs.label, class: 'fn-def' }), 0],
});

/** A comment on a passage: Obsidian's `==passage==%%comment%%`. Never printed. */
export const Comment = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return { note: { default: '', parseHTML: (el) => el.getAttribute('data-comment') ?? '', renderHTML: () => ({}) } };
  },
  parseHTML: () => [{ tag: 'mark[data-comment]' }],
  renderHTML: ({ mark }) => ['mark', { 'data-comment': mark.attrs.note, class: 'comment' }, 0],
});

/** The editor schema. Everything stored as section HTML must fit it. */
export const extensions = [
  StarterKit.configure({ heading: { levels: [2, 3, 4] }, code: false, codeBlock: false, link: false }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Image.configure({ inline: false }),
  FootnoteRef,
  FootnoteDef,
  Comment,
];

/** Pass HTML through the editor schema, dropping anything it cannot hold (scripts, styles, unknown tags). */
export function normalizeHtml(html: string): string {
  return generateHTML(generateJSON(html, extensions), extensions);
}

/** A section before it has a file. */
export interface SectionDraft {
  type: ChapterType;
  title: string;
  html: string;
}

const SCENE_BREAK = /^\s*([*#~•·]\s*){1,5}$/;
const TYPE_BY_TITLE: [RegExp, ChapterType][] = [
  [/^prologue$/i, 'prologue'],
  [/^epilogue$/i, 'epilogue'],
  [/^foreword$/i, 'foreword'],
  [/^preface$/i, 'preface'],
  [/^introduction$/i, 'introduction'],
  [/^afterword$/i, 'afterword'],
  [/^dedication$/i, 'dedication'],
  [/^acknowledge?ments?$/i, 'acknowledgments'],
  [/^about the author$/i, 'about-the-author'],
  [/^also by\b/i, 'also-by'],
  [/^bibliography$/i, 'bibliography'],
];

/**
 * Split imported HTML (from DOCX) into sections at each top-level <h1>.
 * "Chapter 3: The Storm" becomes a chapter titled "The Storm"; "Prologue" becomes a prologue.
 * Paragraphs that are only "***" or "#" become scene breaks.
 */
export function splitIntoChapters(html: string): SectionDraft[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const drafts: SectionDraft[] = [];
  let current: { title: string; type: ChapterType; parts: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    const body = current.parts.join('');
    if (current.title || body.replace(/<[^>]+>/g, '').trim()) {
      drafts.push({ type: current.type, title: current.title, html: normalizeHtml(body || '<p></p>') });
    }
  };

  for (const node of Array.from(doc.body.children)) {
    if (node.tagName === 'H1') {
      flush();
      const raw = (node.textContent ?? '').trim();
      const type = TYPE_BY_TITLE.find(([re]) => re.test(raw))?.[1] ?? 'chapter';
      const title = type === 'chapter' ? raw.replace(/^chapter\s+[\w-]+\s*[:.\-–—]?\s*/i, '') : CHAPTER_TYPES[type].label;
      current = { title, type, parts: [] };
      continue;
    }
    current ??= { title: '', type: 'chapter', parts: [] };
    if (node.tagName === 'P' && SCENE_BREAK.test(node.textContent ?? '')) current.parts.push('<hr>');
    else current.parts.push(node.outerHTML);
  }
  flush();
  return drafts;
}

export async function importDocx(file: File): Promise<SectionDraft[]> {
  const mammoth = await import('mammoth');
  // Embedded Word images are left out: sections reference images as files in the book folder.
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) });
  return splitIntoChapters(value.replace(/<img src=""[^>]*>/g, ''));
}

/* ---------- Data coming back in (book notes, old backups): the trust boundary ---------- */

const isStr = (v: unknown): v is string => typeof v === 'string';

export function restoreTheme(raw: unknown): Theme {
  const base = { ...THEME_PRESETS.classic };
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const pick = <K extends keyof Theme>(key: K, ok: (v: unknown) => boolean) => {
    if (ok(r[key])) (base[key] as unknown) = r[key];
  };
  const oneOf = (...vals: unknown[]) => (v: unknown) => vals.includes(v);
  pick('preset', isStr);
  pick('bodyFont', (v) => isStr(v) && v in FONTS);
  pick('headingFont', (v) => isStr(v) && v in FONTS);
  pick('fontSizePt', (v) => typeof v === 'number' && v >= 8 && v <= 16);
  pick('lineHeight', (v) => typeof v === 'number' && v >= 1 && v <= 2.5);
  pick('trim', (v) => isStr(v) && v in TRIMS);
  pick('headingAlign', oneOf('center', 'left'));
  pick('headingCase', oneOf('normal', 'upper', 'smallcaps'));
  pick('chapterLabel', oneOf('word', 'number', 'none'));
  pick('dropCap', (v) => typeof v === 'boolean');
  pick('sceneBreak', (v) => isStr(v) && v.length <= 20);
  pick('justify', (v) => typeof v === 'boolean');
  return base;
}

export const isLanguage = (v: unknown): v is string => isStr(v) && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(v);

export interface LegacyBook {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  language: string;
  theme: Theme;
  sections: SectionDraft[];
}

/** Read a JSON backup from Quire 0.1 (browser-only storage). */
export function restoreLegacyBackup(json: string): LegacyBook {
  const raw = JSON.parse(json) as Record<string, unknown>;
  if (!raw || typeof raw !== 'object' || raw.format !== 'quire-book' || !Array.isArray(raw.chapters)) {
    throw new Error('This is not a Quire backup file.');
  }
  const sections = raw.chapters.flatMap((c: Record<string, unknown>): SectionDraft[] => {
    const type = isStr(c?.type) ? (c.type === 'about-author' ? 'about-the-author' : c.type) : '';
    if (!(type in CHAPTER_TYPES) || CHAPTER_TYPES[type as ChapterType].generated) return [];
    return [{ type: type as ChapterType, title: isStr(c.title) ? c.title : '', html: normalizeHtml(isStr(c.html) ? c.html : '') }];
  });
  return {
    title: isStr(raw.title) ? raw.title : 'Restored book',
    subtitle: isStr(raw.subtitle) ? raw.subtitle : '',
    author: isStr(raw.author) ? raw.author : '',
    publisher: isStr(raw.publisher) ? raw.publisher : '',
    language: isLanguage(raw.language) ? raw.language : 'en',
    theme: restoreTheme(raw.theme),
    sections,
  };
}

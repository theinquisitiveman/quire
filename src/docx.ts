import {
  AlignmentType, Document, FootnoteReferenceRun, HeadingLevel, ImageRun, Packer, PageBreak, Paragraph, TextRun,
  type IRunOptions, type ParagraphChild,
} from 'docx';
import type { ReadImage } from './epub';
import { CHAPTER_TYPES, chapterNumbers, displayTitle, isGenerated, printedTitle, type Book } from './model';
import { acts, cellCards, ENTITY_KINDS, sceneDates, unplacedCards, type Card, type EntityKind, type Plan } from './plan';

/*
 * Word documents: the manuscript (for editors and agents who want .docx) and the plan
 * (outline and story bible). Built from section HTML, which only holds what the editor
 * schema allows, so a small set of elements covers it.
 */

type Marks = Pick<IRunOptions, 'bold' | 'italics' | 'underline' | 'strike'>;
const MAX_IMAGE_WIDTH = 450;

interface Ctx {
  footnotes: Record<number, { children: Paragraph[] }>;
  nextFootnote: number;
  images: Map<string, { data: Uint8Array; type: 'png' | 'jpg' | 'gif'; width: number; height: number } | null>;
}

const IMAGE_TYPES: Record<string, 'png' | 'jpg' | 'gif'> = { png: 'png', jpg: 'jpg', jpeg: 'jpg', gif: 'gif' };

async function imageSize(data: Uint8Array): Promise<{ width: number; height: number }> {
  try {
    const bmp = await createImageBitmap(new Blob([data as Uint8Array<ArrayBuffer>]));
    const scale = Math.min(1, MAX_IMAGE_WIDTH / bmp.width);
    return { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) };
  } catch {
    return { width: MAX_IMAGE_WIDTH, height: Math.round(MAX_IMAGE_WIDTH * 0.66) };
  }
}

/** Runs for the inline content of an element. */
function runs(node: Node, marks: Marks, ctx: Ctx, defs: Map<string, Element>): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      if (child.textContent) out.push(new TextRun({ text: child.textContent, ...marks }));
      return;
    }
    if (!(child instanceof Element)) return;
    const tag = child.tagName.toLowerCase();
    if (tag === 'br') out.push(new TextRun({ break: 1 }));
    else if (tag === 'strong' || tag === 'b') out.push(...runs(child, { ...marks, bold: true }, ctx, defs));
    else if (tag === 'em' || tag === 'i') out.push(...runs(child, { ...marks, italics: true }, ctx, defs));
    else if (tag === 'u') out.push(...runs(child, { ...marks, underline: {} }, ctx, defs));
    else if (tag === 's' || tag === 'del') out.push(...runs(child, { ...marks, strike: true }, ctx, defs));
    else if (tag === 'sup' && child.hasAttribute('data-fn')) {
      const def = defs.get(child.getAttribute('data-fn') ?? '');
      const n = ctx.nextFootnote++;
      ctx.footnotes[n] = { children: [new Paragraph({ children: def ? runs(def, {}, ctx, new Map()) : [] })] };
      out.push(new FootnoteReferenceRun(n));
    } else out.push(...runs(child, marks, ctx, defs));
  });
  return out;
}

const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
};
const alignOf = (el: Element) => ALIGN[/text-align:\s*(\w+)/.exec(el.getAttribute('style') ?? '')?.[1] ?? ''];

function blocks(html: string, ctx: Ctx): Paragraph[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const defs = new Map<string, Element>();
  doc.querySelectorAll('div[data-fn-def]').forEach((d) => {
    defs.set(d.getAttribute('data-fn-def') ?? '', d);
    d.remove();
  });
  const out: Paragraph[] = [];
  const walk = (elements: Element[], indent = 0, list?: { ordered: boolean; n: number }) => {
    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'p') out.push(new Paragraph({ children: runs(el, {}, ctx, defs), alignment: alignOf(el), indent: indent ? { left: indent } : undefined }));
      else if (/^h[2-4]$/.test(tag)) {
        const level = [HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4][Number(tag[1]) - 2];
        out.push(new Paragraph({ heading: level, children: runs(el, {}, ctx, defs), alignment: alignOf(el) }));
      } else if (tag === 'hr') out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun('*  *  *')] }));
      else if (tag === 'blockquote') walk(Array.from(el.children), indent + 720);
      else if (tag === 'ul' || tag === 'ol') walk(Array.from(el.children), indent + 360, { ordered: tag === 'ol', n: 0 });
      else if (tag === 'li' && list) {
        const marker = list.ordered ? `${++list.n}. ` : '• ';
        const [first, ...rest] = Array.from(el.children);
        const inline = first?.tagName.toLowerCase() === 'p' ? first : el;
        out.push(new Paragraph({ indent: { left: indent, hanging: 360 }, children: [new TextRun(marker), ...runs(inline, {}, ctx, defs)] }));
        if (inline === first) walk(rest, indent + 360);
      } else if (tag === 'img') {
        const img = ctx.images.get(el.getAttribute('src') ?? '');
        if (img) out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: img.type, data: img.data, transformation: { width: img.width, height: img.height } })] }));
      } else walk(Array.from(el.children), indent, list);
    }
  };
  walk(Array.from(doc.body.children));
  return out;
}

async function loadImages(book: Book, readImage: ReadImage): Promise<Ctx['images']> {
  const images: Ctx['images'] = new Map();
  for (const ch of book.chapters) {
    for (const m of ch.html.matchAll(/<img\b[^>]*?\bsrc="([^"]*)"/g)) {
      const src = m[1].replace(/&amp;/g, '&');
      if (images.has(src)) continue;
      const type = IMAGE_TYPES[src.split('.').pop()?.toLowerCase() ?? ''];
      const data = type ? await readImage(src) : null;
      images.set(src, data && type ? { data, type, ...(await imageSize(data)) } : null);
    }
  }
  return images;
}

/** The manuscript as a Word document: title page, then each section on a new page. */
export async function manuscriptDocx(book: Book, readImage: ReadImage): Promise<Blob> {
  const ctx: Ctx = { footnotes: {}, nextFootnote: 1, images: await loadImages(book, readImage) };
  const numbers = chapterNumbers(book);
  const children: Paragraph[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, children: [new TextRun(book.title)] }),
    ...(book.subtitle ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: book.subtitle, italics: true })] })] : []),
    ...(book.author ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 480 }, children: [new TextRun(book.author)] })] : []),
  ];
  for (const ch of book.chapters) {
    if (isGenerated(ch)) continue;
    if (ch.type === 'scene') children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, children: [new TextRun('*  *  *')] }));
    else if (ch.type !== 'subchapter') children.push(new Paragraph({ children: [new PageBreak()] }));
    if (ch.type === 'subchapter') {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(printedTitle(displayTitle(ch)))] }));
    } else if (CHAPTER_TYPES[ch.type].heading) {
      const n = numbers.get(ch.id);
      const label = ch.type === 'chapter' || ch.type === 'part' ? `${CHAPTER_TYPES[ch.type].label} ${n}` : '';
      const title = ch.title.trim() ? printedTitle(ch.title.trim()) : '';
      if (label && title) children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: label.toUpperCase(), size: 20 })] }));
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, children: [new TextRun(title || printedTitle(displayTitle(ch, n)))] }));
      if (ch.subtitle.trim()) children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: ch.subtitle.trim(), italics: true })] }));
    }
    children.push(...blocks(ch.html, ctx));
  }
  const doc = new Document({ creator: book.author, title: book.title, footnotes: ctx.footnotes, sections: [{ children }] });
  return Packer.toBlob(doc);
}

const textParagraphs = (text: string) =>
  text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => new Paragraph({ children: [new TextRun(p.replace(/\s*\n\s*/g, ' '))] }));

const labelled = (label: string, value: string) =>
  new Paragraph({ children: [new TextRun({ text: `${label}: `, bold: true }), new TextRun(value)] });

/** The plan as a Word document: the outline by act and beat, then the story bible. */
export async function planDocx(book: Book, plan: Plan): Promise<Blob> {
  const children: Paragraph[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(`${book.title}: plan`)] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Outline')] }),
  ];
  const sections = new Map(book.chapters.map((c) => [c.id, c]));
  const numbers = chapterNumbers(book);
  const cardParagraphs = (cards: Card[]) =>
    cards.flatMap((card) => {
      const section = sections.get(card.section);
      return [
        new Paragraph({ spacing: { before: 160 }, children: [new TextRun({ text: card.name, bold: true }), new TextRun({ text: card.plotline ? `  (${card.plotline})` : '', italics: true })] }),
        ...(sceneDates(card) ? [labelled('When', sceneDates(card))] : []),
        ...(card.characters.length ? [labelled('Characters', card.characters.join(', '))] : []),
        ...(card.places.length ? [labelled('Places', card.places.join(', '))] : []),
        ...(card.plants.length ? [labelled('Plants', card.plants.join(', '))] : []),
        ...(card.tags.length ? [labelled('Tags', card.tags.join(', '))] : []),
        ...(section ? [labelled('Written in', printedTitle(displayTitle(section, numbers.get(section.id))))] : []),
        ...textParagraphs(card.body),
      ];
    });
  for (const group of acts(plan.beats)) {
    if (group.act) children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(group.act)] }));
    for (const { beat, index } of group.beats) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(beat.name)] }));
      if (beat.note) children.push(new Paragraph({ children: [new TextRun({ text: beat.note, italics: true })] }));
      children.push(...cardParagraphs(plan.plotlines.flatMap((_p, pi) => cellCards(plan, index, pi))));
    }
  }
  const unplaced = cardParagraphs(unplacedCards(plan));
  if (unplaced.length) children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun('Not on the timeline')] }), ...unplaced);

  for (const kind of Object.keys(ENTITY_KINDS) as EntityKind[]) {
    const entries = plan.entities.filter((e) => e.kind === kind);
    if (!entries.length) continue;
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(ENTITY_KINDS[kind].plural)] }));
    for (const e of entries) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(e.name)] }));
      if (e.category) children.push(labelled('Category', e.category));
      for (const f of e.fields) if (f.value) children.push(labelled(f.key, f.value));
      if (e.tags.length) children.push(labelled('Tags', e.tags.join(', ')));
      children.push(...textParagraphs(e.body));
    }
  }
  return Packer.toBlob(new Document({ creator: book.author, title: `${book.title}: plan`, sections: [{ children }] }));
}

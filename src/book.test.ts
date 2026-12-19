import JSZip from 'jszip';
import { beforeEach, describe, expect, it } from 'vitest';
import { BookSession, createBook, parseSection, exportBookZip, importBookZip, importLegacyBackup, listLibrary, relativePath, resolvePath, setBookStatus } from './bookfs';
import { normalizeHtml, restoreLegacyBackup, splitIntoChapters } from './content';
import { buildEpub, toXhtml } from './epub';
import { memFolder } from './testFolder';
import { htmlToMarkdown, markdownToHtml } from './markdown';
import { printedTitle, type Book } from './model';
import { makeContext, numberToWords, printDocument, renderSection } from './render';

const B = 'The Long Road';
const PNG = new Uint8Array([137, 80, 78, 71]);

/** A book laid out like the author's vault (imported from Vellum into Obsidian). */
function seedBook(folder: ReturnType<typeof memFolder>) {
  const f = (path: string, text: string) => folder.files.set(`${B}/${path}`, text);
  f(`${B}.md`, `---
type: book
title: "The Long Road"
subtitle: "Stories From the Coast"
author: A. Writer
format:
chapters: 2
words: 30
tags:
  - book
---

# The Long Road

![cover](images/cover.png)

## Logline

- A book about the sea.

## At a glance

- **Chapters:** 2
- **Words:** 30

## Front Matter

- [[${B}/Front Matter/01 Copyright|Copyright]] · 5 words

## Contents

- **[[${B}/Manuscript/01 The Crossing/00 The Crossing (part opener)|The Crossing]]**
    - [[${B}/Manuscript/01 The Crossing/01 Old Harbour|Old Harbour]] · 12 words
    - [[${B}/Manuscript/01 The Crossing/02 Café Noir|🟡 Café Noir]] · 3 words
- [[${B}/Manuscript/01 The Crossing/99 Gone|Gone]]

## Back Matter

- [[${B}/Back Matter/01 Notes|Notes]] · 2 words
`);
  f('Front Matter/01 Copyright.md', `---\nbook: "[[${B}]]"\ntype: copyright\nwords: 5\n---\n\n# Copyright\n\nCopyright © 2026 by TBD\n`);
  f('Manuscript/01 The Crossing/00 The Crossing (part opener).md', `---\nbook: "[[${B}]]"\ntype: part\nsubtitle: "“Keep the light on.”"\nwords: 4\n---\n\n# The Crossing\n\n*“Keep the light on.”*\n\nThe tide turns.\n`);
  f('Manuscript/01 The Crossing/01 Old Harbour.md', `---
book: "[[${B}]]"
type: chapter
chapter: 1
subtitle: "A town learns to wait."
words: 12
---

# Old Harbour

*A town learns to wait.*

![The harbour at dawn](../../images/harbour.png)

*The harbour, 1901.*

## Arrival

The boats came in[^1] at dusk. See \\<aside\\> and https://youtu.be/a_b_c.

- Nets
- Rope

[^1]: Built by the *Hanseatic* League.
[^2]: Second note.
`);
  f('Manuscript/01 The Crossing/02 Café Noir.md', `---\nbook: "[[${B}]]"\ntype: chapter\nchapter: 2\nwords: 3\n---\n\n# 🟡 Café Noir\n\nCoffee by the water.\n`);
  f('Back Matter/01 Notes.md', `---\nbook: "[[${B}]]"\ntype: none\nwords: 2\n---\n\n# Notes\n\nSome notes.\n`);
  f('Manuscript/research.md', 'Not part of the book.');
  folder.files.set(`${B}/images/harbour.png`, PNG);
  folder.files.set(`${B}/images/cover.png`, PNG);
  folder.files.set('Loose notes/idea.md', '---\ntype: idea\n---\n');
}

describe('paths', () => {
  it('resolves and relativises within the book', () => {
    expect(resolvePath('Manuscript/01 Part', '../../images/a.png')).toBe('images/a.png');
    expect(resolvePath('Manuscript', '../../x.png')).toBeNull();
    expect(relativePath('Manuscript/01 Part', 'images/a.png')).toBe('../../images/a.png');
    expect(relativePath('', 'images/a.png')).toBe('images/a.png');
  });
});

describe('reading books from the vault', () => {
  let folder: ReturnType<typeof memFolder>;
  beforeEach(() => {
    folder = memFolder();
    seedBook(folder);
  });

  it('lists folders whose index note is type: book, with status, words and chapters', async () => {
    expect(await listLibrary(folder)).toEqual([{ dir: B, title: 'The Long Road', author: 'A. Writer', status: '', series: '', words: 26, chapters: 2 }]);
  });

  it('sets a book’s status by changing only that line of the index note', async () => {
    const before = folder.files.get(`${B}/${B}.md`) as string;
    await setBookStatus(folder, B, 'Drafting');
    const after = folder.files.get(`${B}/${B}.md`) as string;
    // The new key is added at the end; an empty value elsewhere loses only its trailing space.
    expect(after).toBe(before.replace('format: \n', 'format:\n').replace('\n---\n\n# The Long Road', '\nstatus: Drafting\n---\n\n# The Long Road'));
    expect((await listLibrary(folder))[0].status).toBe('Drafting');
    await setBookStatus(folder, B, '');
    expect(folder.files.get(`${B}/${B}.md`)).toContain('status:\n');
  });

  it('loads sections in index order with types, placement, titles, subtitles, images and footnotes', async () => {
    const { book, missing } = await new BookSession(folder, B).load();
    expect(missing).toEqual(['99 Gone']);
    expect(book.chapters.map((c) => [c.type, c.matter, c.title])).toEqual([
      ['title', 'front', 'Title page'],
      ['copyright', 'front', 'Copyright'],
      ['toc', 'front', 'Contents'],
      ['part', 'body', 'The Crossing'],
      ['chapter', 'body', 'Old Harbour'],
      ['chapter', 'body', '🟡 Café Noir'],
      ['none', 'back', 'Notes'],
    ]);
    const mishima = book.chapters[4];
    expect(mishima.subtitle).toBe('A town learns to wait.');
    expect(mishima.html).toMatch(/^<img src="images\/harbour.png" alt="The harbour at dawn">/);
    expect(mishima.html).toContain('<sup data-fn="1" class="fn-ref">1</sup>');
    expect(mishima.html).toContain('<div data-fn-def="1" class="fn-def">Built by the <em>Hanseatic</em> League.</div>');
    expect(mishima.html).toContain('&lt;aside&gt;');
    expect(book.chapters[5].id).toBe('Manuscript/01 The Crossing/02 Café Noir.md'); // found despite Unicode form
  });

  it('writes nothing when nothing changed', async () => {
    const before = new Map(folder.files);
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    await s.save(book);
    expect(folder.files).toEqual(before);
  });

  it('rewrites only an edited note, keeping its frontmatter style, images and footnotes', async () => {
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    const id = 'Manuscript/01 The Crossing/01 Old Harbour.md';
    await s.save({ ...book, chapters: book.chapters.map((c) => (c.id === id ? { ...c, html: c.html.replace('boats', 'ships') } : c)) });
    const text = folder.files.get(`${B}/${id}`) as string;
    expect(text).toBe(`---
book: "[[${B}]]"
type: chapter
chapter: 1
subtitle: "A town learns to wait."
words: 17
---

# Old Harbour

*A town learns to wait.*

![The harbour at dawn](../../images/harbour.png)

*The harbour, 1901.*

## Arrival

The ships came in[^1] at dusk. See \\<aside> and https://youtu.be/a_b_c.

- Nets
- Rope

[^1]: Built by the *Hanseatic* League.
[^2]: Second note.
`);
    expect(folder.files.get(`${B}/${B}.md`)).toContain('Old Harbour]] · 12 words'); // structure unchanged: index untouched
  });

  it('regenerates only the index lists when sections move, keeping everything else', async () => {
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    const ch = [...book.chapters];
    [ch[4], ch[5]] = [ch[5], ch[4]];
    await s.save({ ...book, chapters: ch });
    const index = folder.files.get(`${B}/${B}.md`) as string;
    expect(index).toContain('## Logline\n\n- A book about the sea.');
    expect(index).toContain('![cover](images/cover.png)');
    expect(index).toContain(`## Contents

- **[[${B}/Manuscript/01 The Crossing/00 The Crossing (part opener)|The Crossing]]**
    - [[${B}/Manuscript/01 The Crossing/02 Café Noir|🟡 Café Noir]] · 3 words
    - [[${B}/Manuscript/01 The Crossing/01 Old Harbour|Old Harbour]] · 12 words

## Back Matter`);
    expect(index).not.toContain('99 Gone'); // a dangling link is dropped once the list is rewritten
    expect(folder.files.get(`${B}/Manuscript/01 The Crossing/01 Old Harbour.md`)).toContain('chapter: 2\n');
    expect(folder.files.get(`${B}/Manuscript/research.md`)).toBe('Not part of the book.');
  });

  it('files new sections where they belong, numbered after their neighbours', async () => {
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    expect(s.newSection(book, { type: 'chapter', title: 'Lighthouse', html: '' }, 'Manuscript/01 The Crossing/01 Old Harbour.md').id)
      .toBe('Manuscript/01 The Crossing/03 Lighthouse.md');
    expect(s.newSection(book, { type: 'dedication', title: '', html: '' }).id).toBe('Front Matter/02 Dedication.md');
    expect(s.newSection(book, { type: 'part', title: 'The Return', html: '' }).id).toBe('Manuscript/02 The Return/00 The Return (part opener).md');
    expect(s.newSection(book, { type: 'acknowledgments', title: '', html: '' }).id).toBe('Back Matter/02 Acknowledgments.md');
  });

  it('notices outside edits and keeps both versions on a clash', async () => {
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    const id = 'Back Matter/01 Notes.md';
    folder.files.set(`${B}/${id}`, '---\ntype: none\n---\n\n# Notes\n\nEdited in Obsidian.\n');
    expect(await s.changedOutside()).toBe(true);
    const { conflicts } = await s.save({ ...book, chapters: book.chapters.map((c) => (c.id === id ? { ...c, html: '<p>Edited in Quire.</p>' } : c)) });
    expect(conflicts).toHaveLength(1);
    expect(folder.files.get(`${B}/${id}`)).toContain('Edited in Quire.');
    expect(folder.files.get(`${B}/${conflicts[0]}`)).toContain('Edited in Obsidian.');
  });

  it('deletes a removed section’s note only if nobody else changed it', async () => {
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    folder.files.set(`${B}/Back Matter/01 Notes.md`, 'changed elsewhere');
    await s.save({ ...book, chapters: book.chapters.filter((c) => c.matter !== 'back' && c.title !== 'Copyright') });
    expect(folder.files.has(`${B}/Front Matter/01 Copyright.md`)).toBe(false);
    expect(folder.files.get(`${B}/Back Matter/01 Notes.md`)).toBe('changed elsewhere');
    expect(folder.files.get(`${B}/${B}.md`)).not.toContain('Copyright|');
  });

  it('serves the book’s images', async () => {
    const s = new BookSession(folder, B);
    await s.load();
    expect(await s.readImage('images/harbour.png')).toEqual(PNG);
    expect(await s.readImage('images/none.png')).toBeNull();
  });
});

describe('new books', () => {
  it('are created in the same layout and load back', async () => {
    const folder = memFolder();
    const dir = await createBook(folder, 'Harbour: Lights', 'Jo');
    expect(dir).toBe('Harbour Lights');
    expect([...folder.files.keys()].sort()).toEqual([
      'Harbour Lights/Front Matter/01 Copyright.md',
      'Harbour Lights/Harbour Lights.md',
      'Harbour Lights/Manuscript/01 Chapter.md',
    ]);
    const index = folder.files.get('Harbour Lights/Harbour Lights.md') as string;
    expect(index).toMatch(/^---\ntype: book\ntitle: "Harbour: Lights"\nauthor: Jo\ntags:\n {2}- book\n---\n\n# Harbour: Lights\n/);
    expect(index).toContain('## Front Matter\n\n- [[Harbour Lights/Front Matter/01 Copyright|Copyright]] · 6 words');
    const { book } = await new BookSession(folder, dir).load();
    expect(book.chapters.map((c) => c.type)).toEqual(['title', 'copyright', 'toc', 'chapter']);
  });

  it('come from Quire 0.1 JSON backups', async () => {
    const folder = memFolder();
    const dir = await importLegacyBackup(folder, JSON.stringify({ format: 'quire-book', title: 'Old', chapters: [{ type: 'chapter', title: 'One', html: '<p>Hi</p>' }] }));
    expect(folder.files.get(`${dir}/Manuscript/01 One.md`)).toContain('Hi');
  });
});

describe('zip export and import', () => {
  it('carries notes and images, refusing anything that escapes the book folder', async () => {
    const folder = memFolder();
    seedBook(folder);
    const s = new BookSession(folder, B);
    await s.load();
    const zip = await JSZip.loadAsync(await exportBookZip(s));
    zip.file(`${B}/../../evil.md`, 'x');
    zip.file(`${B}/script.js`, 'x');
    zip.file(`${B}/.hidden/x.md`, 'x');
    const dir = await importBookZip(folder, await zip.generateAsync({ type: 'blob' }));
    expect(dir).toBe(`${B} 2`);
    expect(folder.files.get(`${dir}/${dir}.md`)).toContain('type: book');
    expect(folder.files.get(`${dir}/images/harbour.png`)).toEqual(PNG);
    expect([...folder.files.keys()].some((k) => k.includes('evil') || k.endsWith('.js') || k.includes('.hidden'))).toBe(false);
  });
});

describe('Markdown', () => {
  it('round-trips everything the editor can make', () => {
    const html = normalizeHtml(
      '<h2>Part</h2><p><strong>Bold</strong>, <em>italic</em>, <u>under</u>, <s>gone</s> and a<br>break.</p>' +
        '<blockquote><p>Quote</p></blockquote><ul><li><p>one</p></li><li><p>two</p></li></ul><ol><li><p>first</p></li></ol>' +
        '<hr><p style="text-align: center">Centred <em>words</em></p><p>Stars * and_under_scores # stay text, as does &lt;aside&gt;.</p>' +
        '<img src="images/a b.png" alt="A"><p>Note<sup data-fn="n1">n1</sup>.</p><div data-fn-def="n1">The <em>note</em>.</div>',
    );
    const md = htmlToMarkdown(html);
    expect(md).toContain('* * *');
    expect(md).toContain('- one\n- two');
    expect(md).toContain('![A](<images/a b.png>)');
    expect(md).toContain('Note[^n1].\n\n[^n1]: The *note*.');
    expect(markdownToHtml(md)).toBe(html);
  });

  it('reads Markdown written by hand in Obsidian', () => {
    expect(markdownToHtml('Some _italic_ text.\n\n***\n\n> quoted')).toBe('<p>Some <em>italic</em> text.</p><hr><blockquote><p>quoted</p></blockquote>');
    expect(markdownToHtml('![x](a.png) Text after.')).toBe('<img src="a.png" alt="x"><p>Text after.</p>');
  });
});

describe('rendering', () => {
  async function loaded(): Promise<Book> {
    const folder = memFolder();
    seedBook(folder);
    return (await new BookSession(folder, B).load()).book;
  }

  it('numbers parts and chapters, shows subtitles and leaves out status markers', async () => {
    const book = await loaded();
    const ctx = makeContext(book, (c) => `#${ctx.keys.get(c.id)}`);
    const part = renderSection(ctx, book.chapters[3]);
    expect(part).toContain('<p class="ch-label">Part One</p>');
    expect(part).toContain('<p class="ch-subtitle">“Keep the light on.”</p>');
    expect(renderSection(ctx, book.chapters[5])).toContain('<h1 class="ch-title">Café Noir</h1>');
    expect(renderSection(ctx, book.chapters[2])).toContain('>Café Noir</a>');
    expect(printedTitle('🟡 ⏳ Café Noir')).toBe('Café Noir');
  });

  it('turns footnotes into numbered notes and points images at their source', async () => {
    const book = await loaded();
    const ctx = makeContext(book, () => '#', (p) => (p === 'images/harbour.png' ? 'blob:x' : undefined));
    const html = renderSection(ctx, book.chapters[4]);
    expect(html).toContain('<img src="blob:x" alt="The harbour at dawn">');
    expect(html).toContain('<sup class="fn-ref"><a href="#s5-fn1" id="s5-ref1">1</a></sup>');
    expect(html).toContain('<li id="s5-fn1"><p>Built by the <em>Hanseatic</em> League.');
    expect(html).not.toContain('Second note'); // never referenced
    expect(renderSection(makeContext(book, () => '#'), book.chapters[4])).not.toContain('<img');
  });

  it('puts trim size and running heads in the print document', async () => {
    const book = await loaded();
    book.theme.trim = '6x9';
    const doc = printDocument(book, { pagedUrl: 'http://x/paged.js', jobId: 'j1' });
    expect(doc).toContain('size: 6in 9in');
    expect(doc).toContain('string(chaptertitle, first-except)');
  });

  it('keeps a bold first line in the text instead of taking it as an italic subtitle', () => {
    const bold = parseSection('Manuscript/04 Rise.md', '---\ntype: chapter\n---\n\n# Rise\n\n**Rise**\n\nText.\n').chapter;
    expect(bold.subtitle).toBe('');
    expect(bold.html).toContain('<strong>Rise</strong>');
    expect(parseSection('Manuscript/04 Rise.md', '# Rise\n\n*Up we go*\n\nText.\n').chapter.subtitle).toBe('Up we go');
  });

  it('marks all-bold paragraphs as subheadings', async () => {
    const book = await loaded();
    const ch = { ...book.chapters[5], html: '<p><strong><u>The plan</u></strong></p><p>Some <strong>bold</strong> text.</p>' };
    const html = renderSection(makeContext(book, () => '#'), ch);
    expect(html).toContain('<p class="subhead"><strong><u>The plan</u></strong></p><p>Some <strong>bold</strong> text.</p>');
  });

  it('spells numbers', () => {
    expect([1, 12, 20, 42].map(numberToWords)).toEqual(['one', 'twelve', 'twenty', 'forty-two']);
  });
});

describe('EPUB', () => {
  it('packs sections and images into a valid package', async () => {
    const folder = memFolder();
    seedBook(folder);
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    const zip = await JSZip.loadAsync(await (await buildEpub(book, (p) => s.readImage(p))).arrayBuffer());
    const names = Object.keys(zip.files);
    expect(names[0]).toBe('mimetype');
    expect(names).toContain('OEBPS/images/img1.png');
    const opf = await zip.file('OEBPS/content.opf')!.async('string');
    expect(opf).toContain('<item id="img1" href="images/img1.png" media-type="image/png"/>');
    expect(opf.match(/<itemref /g)).toHaveLength(book.chapters.length);
    for (const name of names.filter((n) => n.endsWith('.xhtml'))) {
      const xml = await zip.file(name)!.async('string');
      expect(new DOMParser().parseFromString(xml, 'application/xhtml+xml').getElementsByTagName('parsererror'), name).toHaveLength(0);
    }
    expect(await zip.file('OEBPS/s5.xhtml')!.async('string')).toContain('src="images/img1.png"');
  });

  it('keeps a scene and a subchapter in the file of the chapter they continue, and saves their type', async () => {
    const folder = memFolder();
    seedBook(folder);
    const s = new BookSession(folder, B);
    const { book } = await s.load();
    const chapter = book.chapters.find((c) => c.type === 'chapter')!;
    const sub = s.newSection(book, { type: 'subchapter', title: 'At the quay', html: '<p>Sub text.</p>' }, chapter.id);
    const scene = s.newSection(book, { type: 'scene', title: 'Night', html: '<p>Scene text.</p>' }, sub.id);
    const at = book.chapters.indexOf(chapter) + 1;
    const next = { ...book, chapters: [...book.chapters.slice(0, at), sub, scene, ...book.chapters.slice(at)] };
    await s.save(next);
    expect(folder.files.get(`${B}/${scene.id}`)).toContain('type: scene');
    const reloaded = (await new BookSession(folder, B).load()).book;
    expect(reloaded.chapters.slice(at - 1, at + 2).map((c) => c.type)).toEqual(['chapter', 'subchapter', 'scene']);

    const zip = await JSZip.loadAsync(await (await buildEpub(next, (p) => s.readImage(p))).arrayBuffer());
    const opf = await zip.file('OEBPS/content.opf')!.async('string');
    expect(opf.match(/<itemref /g)).toHaveLength(next.chapters.length - 2);
    const file = await zip.file(`OEBPS/s${at}.xhtml`)!.async('string');
    expect(file).toContain('Sub text.');
    expect(file).toContain('Scene text.');
    expect(file).toContain('ch-scene');
    expect(new DOMParser().parseFromString(file, 'application/xhtml+xml').getElementsByTagName('parsererror')).toHaveLength(0);
  });

  it('closes void elements when converting to XHTML', () => {
    expect(toXhtml('<p>a<br>b</p><hr>')).toBe('<p>a<br />b</p><hr />');
  });
});

describe('imports', () => {
  it('splits DOCX text at h1, recognising special sections and scene breaks', () => {
    const drafts = splitIntoChapters(
      '<p>Opening.</p><h1>Prologue</h1><p>Before.</p><h1>Chapter 1: The Storm</h1><p>Rain.</p><p>* * *</p><h1>About the Author</h1><p>Bio.</p>',
    );
    expect(drafts.map((d) => [d.type, d.title])).toEqual([
      ['chapter', ''],
      ['prologue', 'Prologue'],
      ['chapter', 'The Storm'],
      ['about-the-author', 'About the author'],
    ]);
    expect(drafts[2].html).toContain('<hr>');
  });

  it('sanitises Quire 0.1 backups', () => {
    const book = restoreLegacyBackup(JSON.stringify({
      format: 'quire-book',
      title: 'X',
      language: '"><script>',
      chapters: [
        { type: 'title' },
        { type: 'chapter', title: 'A', html: '<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>' },
        { type: 'not-a-type', title: 'B', html: '' },
      ],
      theme: { trim: '99x99', fontSizePt: 1000, dropCap: false },
    }));
    expect(book.sections.map((c) => c.title)).toEqual(['A']);
    expect(book.sections[0].html).toBe('<p>ok</p><img src="x">');
    expect(book.language).toBe('en');
    expect(book.theme).toMatchObject({ trim: '5x8', fontSizePt: 11, dropCap: false });
    expect(() => restoreLegacyBackup('{"title":"x"}')).toThrow(/not a Quire backup/);
  });
});

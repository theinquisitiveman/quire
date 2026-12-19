import JSZip from 'jszip';
import { continuesChapter, displayTitle, printedTitle, escapeHtml, type Book, type Chapter } from './model';
import { imagePaths, mimeOf } from './bookfs';
import { makeContext, renderSection, tocEntries } from './render';
import { themeCss } from './themes';


/** Serialise HTML markup as well-formed XHTML (closed void tags, escaped text). */
export function toXhtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const serializer = new XMLSerializer();
  return Array.from(doc.body.childNodes)
    .map((n) => serializer.serializeToString(n).replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, ''))
    .join('');
}

function xhtmlPage(book: Book, title: string, body: string, extraNs = ''): string {
  const lang = escapeHtml(book.language);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml"${extraNs} xml:lang="${lang}" lang="${lang}">
<head>
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${body}
</body>
</html>`;
}

export type ReadImage = (path: string) => Promise<Uint8Array | null>;

const EPUB_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']);

/**
 * Build an EPUB 3 package. The TOC section, when present, is the navigation document itself.
 * Images the sections use are read with `readImage` and packed in; missing ones are left out.
 */
export async function buildEpub(book: Book, readImage: ReadImage = async () => null, modified = new Date()): Promise<Blob> {
  const images = new Map<string, string>();
  const imageItems: string[] = [];
  const zipImages: [string, Uint8Array][] = [];
  for (const path of new Set(book.chapters.flatMap((c) => imagePaths(c.html)))) {
    const type = mimeOf(path);
    if (!EPUB_IMAGE_TYPES.has(type)) continue;
    const bytes = await readImage(path);
    if (!bytes) continue;
    const name = `images/img${images.size + 1}.${path.split('.').pop()!.toLowerCase()}`;
    images.set(path, name);
    zipImages.push([`OEBPS/${name}`, bytes]);
    imageItems.push(`<item id="img${images.size}" href="${name}" media-type="${type}"/>`);
  }
  const ctx = makeContext(book, (c) => fileName(c), (p) => images.get(p));
  // A subchapter or scene goes in the file of the section it continues, so readers don't start a new page.
  const leader = new Map<string, Chapter>();
  for (const c of book.chapters) {
    const prev = leader.get(book.chapters[book.chapters.indexOf(c) - 1]?.id ?? '');
    leader.set(c.id, continuesChapter(c.type) && prev && prev.type !== 'toc' && prev.type !== 'title' ? prev : c);
  }
  function fileName(c: Chapter) {
    return `${ctx.keys.get(leader.get(c.id)!.id)}.xhtml`;
  }
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  );
  zip.file('OEBPS/style.css', themeCss(book.theme, 'ebook'));
  for (const [name, bytes] of zipImages) zip.file(name, bytes, { compression: 'STORE' });

  const tocSection = book.chapters.find((c) => c.type === 'toc');
  const navLinks = tocEntries(book)
    .map((c) => `<li><a href="${fileName(c)}">${escapeHtml(printedTitle(displayTitle(c, ctx.numbers.get(c.id))))}</a></li>`)
    .join('\n');
  const navTitle = tocSection ? displayTitle(tocSection) : 'Contents';
  zip.file(
    'OEBPS/nav.xhtml',
    xhtmlPage(
      book,
      navTitle,
      `<section class="ch ch-toc matter-front"><header class="ch-head"><h1 class="ch-title">${escapeHtml(navTitle)}</h1></header>
<nav epub:type="toc" id="toc" class="toc"><ol>
${navLinks}
</ol></nav></section>`,
      ' xmlns:epub="http://www.idpf.org/2007/ops"',
    ),
  );

  const content = book.chapters.filter((c) => c.type !== 'toc' && leader.get(c.id) === c);
  for (const ch of content) {
    const parts = book.chapters.filter((c) => leader.get(c.id) === ch).map((c) => renderSection(ctx, c)).join('\n');
    zip.file(`OEBPS/${fileName(ch)}`, xhtmlPage(book, printedTitle(displayTitle(ch, ctx.numbers.get(ch.id))), toXhtml(parts)));
  }

  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
    ...imageItems,
    ...content.map((c) => `<item id="${ctx.keys.get(c.id)}" href="${fileName(c)}" media-type="application/xhtml+xml"/>`),
  ];
  const spine = book.chapters.filter((c) => leader.get(c.id) === c).map((c) =>
    c.type === 'toc' ? '<itemref idref="nav"/>' : `<itemref idref="${ctx.keys.get(c.id)}"/>`,
  );
  const stamp = modified.toISOString().replace(/\.\d{3}Z$/, 'Z');
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${escapeHtml(book.language)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">urn:uuid:${escapeHtml(book.uid)}</dc:identifier>
    <dc:title>${escapeHtml(book.title || 'Untitled')}</dc:title>
    <dc:creator>${escapeHtml(book.author || 'Unknown')}</dc:creator>
    <dc:language>${escapeHtml(book.language)}</dc:language>
    ${book.publisher ? `<dc:publisher>${escapeHtml(book.publisher)}</dc:publisher>` : ''}
    <meta property="dcterms:modified">${stamp}</meta>
  </metadata>
  <manifest>
    ${manifest.join('\n    ')}
  </manifest>
  <spine>
    ${spine.join('\n    ')}
  </spine>
</package>`,
  );
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
}

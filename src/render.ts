import { CHAPTER_TYPES, chapterNumbers, displayTitle, escapeHtml, printedTitle, type Book, type Chapter } from './model';
import { cssString, themeCss, TRIMS } from './themes';

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

export function numberToWords(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  return String(n);
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface RenderContext {
  book: Book;
  numbers: Map<string, number>;
  /** Safe anchor and file key per section ("s1", "s2"…); section ids are file names with spaces. */
  keys: Map<string, string>;
  /** Link target for a section, used by the table of contents. */
  href: (ch: Chapter) => string;
  /** Where an image (path relative to the book folder) is loaded from; images without a source are left out. */
  imageSrc: (path: string) => string | undefined;
}

export function makeContext(book: Book, href: (ch: Chapter) => string, imageSrc: (path: string) => string | undefined = () => undefined): RenderContext {
  return { book, numbers: chapterNumbers(book), keys: sectionKeys(book), href, imageSrc };
}

/**
 * Section HTML as readers get it: images pointed at their loaded source, all-bold paragraphs
 * marked as subheadings, and footnotes numbered in order of reference and collected as notes
 * at the end of the section.
 */
export function finishBody(ctx: RenderContext, ch: Chapter): string {
  const key = ctx.keys.get(ch.id) ?? '';
  const defs = new Map<string, string>();
  let html = ch.html.replace(/<mark\b[^>]*>|<\/mark>/g, '').replace(/<div[^>]*data-fn-def="([^"]*)"[^>]*>([\s\S]*?)<\/div>/g, (_m, label: string, text: string) => {
    defs.set(label, text);
    return '';
  });
  const order: string[] = [];
  html = html.replace(/<sup[^>]*data-fn="([^"]*)"[^>]*>[\s\S]*?<\/sup>/g, (_m, label: string) => {
    if (!order.includes(label)) order.push(label);
    const n = order.indexOf(label) + 1;
    return `<sup class="fn-ref"><a href="#${key}-fn${n}" id="${key}-ref${n}">${n}</a></sup>`;
  });
  html = html.replace(/<img\b([^>]*?)\bsrc="([^"]*)"([^>]*)>/g, (m, a: string, src: string, b: string) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return m;
    const url = ctx.imageSrc(src.replace(/&amp;/g, '&'));
    return url ? `<img${a}src="${escapeHtml(url)}"${b}>` : '';
  });
  // A paragraph that is all bold is a run-in subheading (common in imported manuscripts).
  html = html.replace(/<p(\s[^>]*)?>(<strong>(?:(?!<\/?(?:p|strong)\b)[\s\S])*<\/strong>)<\/p>/g, '<p class="subhead"$1>$2</p>');
  if (!order.length) return html;
  const notes = order
    .map((label, i) => `<li id="${key}-fn${i + 1}"><p>${defs.get(label) ?? ''} <a class="fn-back" href="#${key}-ref${i + 1}">↩</a></p></li>`)
    .join('');
  return `${html}<section class="notes"><ol>${notes}</ol></section>`;
}

export const sectionKeys = (book: Book) => new Map(book.chapters.map((c, i) => [c.id, `s${i + 1}`]));

export const tocEntries = (book: Book) => book.chapters.filter((c) => CHAPTER_TYPES[c.type].inToc);

/** One section of the book as HTML. The same markup feeds print, the ebook preview and the EPUB. */
export function renderSection(ctx: RenderContext, ch: Chapter): string {
  const { book, numbers } = ctx;
  const spec = CHAPTER_TYPES[ch.type];
  const cls = `ch ch-${ch.type} matter-${ch.matter}`;
  const id = ctx.keys.get(ch.id) ?? '';

  if (ch.type === 'title') {
    return `<section class="${cls} title-page" id="${id}">
<h1 class="tp-title">${escapeHtml(book.title)}</h1>
${book.subtitle ? `<p class="tp-subtitle">${escapeHtml(book.subtitle)}</p>` : ''}
<p class="tp-author">${escapeHtml(book.author)}</p>
${book.publisher ? `<p class="tp-publisher">${escapeHtml(book.publisher)}</p>` : ''}
</section>`;
  }

  const number = numbers.get(ch.id);
  const title = printedTitle(displayTitle(ch, number));
  let head = '';
  if (spec.heading) {
    const label = book.theme.chapterLabel;
    const numbered = ch.type === 'chapter' || ch.type === 'part';
    const hasLabel = numbered && label !== 'none' && number !== undefined;
    const labelText = hasLabel ? `${spec.label} ${label === 'word' ? capitalise(numberToWords(number)) : number}` : '';
    // With a label shown, an untitled chapter needs no repeated "Chapter N" title.
    const headingText = hasLabel && !printedTitle(ch.title).trim() ? '' : title;
    head = `<header class="ch-head">
${labelText ? `<p class="ch-label">${escapeHtml(labelText)}</p>` : ''}
${headingText ? `<h1 class="ch-title">${escapeHtml(headingText)}</h1>` : ''}
${ch.subtitle.trim() ? `<p class="ch-subtitle">${escapeHtml(ch.subtitle.trim())}</p>` : ''}
</header>`;
  }
  const running = `<span class="running">${escapeHtml(title)}</span>`;

  const body =
    ch.type === 'toc'
      ? `<nav class="toc"><ol>${tocEntries(book)
          .map((c) => `<li class="toc-${c.type}"><a href="${ctx.href(c)}">${escapeHtml(printedTitle(displayTitle(c, numbers.get(c.id))))}</a></li>`)
          .join('')}</ol></nav>`
      : finishBody(ctx, ch);

  return `<section class="${cls}" id="${id}">${running}${head}<div class="ch-body">${body}</div></section>`;
}

function printPageCss(book: Book): string {
  const { w, h } = TRIMS[book.theme.trim];
  const box = 'font-size: 8.5pt; letter-spacing: 0.12em; text-transform: uppercase;';
  return `
@page { size: ${w}in ${h}in; margin: 0.7in 0.55in 0.75in 0.75in; }
@page :left { margin-left: 0.55in; margin-right: 0.75in; }
@page :right { margin-left: 0.75in; margin-right: 0.55in; }
@page main:left {
  @top-center { content: ${cssString(book.author || book.title)}; ${box} }
  @bottom-center { content: counter(page); font-size: 9pt; }
}
@page main:right {
  @top-center { content: string(chaptertitle, first-except); ${box} }
  @bottom-center { content: counter(page); font-size: 9pt; }
}
/* Pages are numbered from the title page; front matter simply hides its numbers. */
.matter-front { page: front; }
.matter-body, .matter-back { page: main; }
section.ch { break-before: right; }
section.ch-copyright { break-before: left; }
section.ch-subchapter, section.ch-scene { break-before: auto; }
.running { string-set: chaptertitle content(text); }
`;
}

export interface PrintOptions {
  /** URL of the Paged.js polyfill script. */
  pagedUrl: string;
  /** Screen-only zoom for the in-app preview; omitted when printing. */
  previewZoom?: number;
  /** Open the print dialog once pagination finishes. */
  autoPrint?: boolean;
  /** Echoed back in the message posted to the parent window. */
  jobId: string;
  /** Section to scroll into view once pages are laid out. */
  focusId?: string;
}

/** The pieces of the paginated print book: shared by the web print frame and the desktop print window. */
export interface PrintParts {
  lang: string;
  title: string;
  css: string;
  body: string;
}

export function printParts(book: Book, images: Map<string, string> = new Map()): PrintParts {
  const ctx = makeContext(book, (c) => `#${ctx.keys.get(c.id)}`, (p) => images.get(p));
  return {
    lang: book.language,
    title: book.title,
    css: themeCss(book.theme, 'print') + printPageCss(book),
    body: book.chapters.map((c) => renderSection(ctx, c)).join('\n'),
  };
}

/**
 * Screen-only styling for laid-out pages. Paged.js rewrites every stylesheet it finds, so add this after layout.
 * With `html.flip`, only the page marked `.current` shows and the view does not scroll. Other pages are
 * hidden, not removed from layout, so page counters and table-of-contents numbers stay right.
 */
export const pagedScreenCss = (zoom = 1) => `body { background: #d9d6cf; margin: 0; }
.pagedjs_pages { zoom: ${zoom}; padding: 24px 0; }
.pagedjs_page { background: #fff; margin: 0 auto 24px; box-shadow: 0 1px 6px rgba(0,0,0,0.25); }
html.flip { overflow: hidden; }
html.flip .pagedjs_page:not(.current) { visibility: hidden; }
@media print { body { background: none; } .pagedjs_pages { zoom: 1; padding: 0; } .pagedjs_page { margin: 0; box-shadow: none; visibility: visible !important; } }`;

/**
 * A standalone document that Paged.js paginates into print pages. It runs in a
 * sandboxed iframe and reports back with `postMessage({ source: 'quire-print' })`.
 */
export function printDocument(book: Book, opts: PrintOptions, images?: Map<string, string>): string {
  const parts = printParts(book, images);
  const key = opts.focusId ? sectionKeys(book).get(opts.focusId) ?? '' : '';
  const screen = opts.previewZoom
    ? `var st = document.createElement('style'); st.textContent = ${JSON.stringify(pagedScreenCss(opts.previewZoom))}; document.head.appendChild(st);`
    : '';
  const message = (type: string) =>
    `parent.postMessage({ source: 'quire-print', type: '${type}', jobId: ${JSON.stringify(opts.jobId)}, pages: n }, '*')`;
  return `<!doctype html>
<html lang="${escapeHtml(parts.lang)}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(parts.title)}</title>
<style>${parts.css}</style>
<script>
window.PagedConfig = {
  auto: true,
  after: function (flow) {
    var n = flow.total;
    ${screen}
    ${key ? `var el = document.getElementById(${JSON.stringify(key)}); if (el) el.scrollIntoView();` : ''}
    ${message('ready')};
    ${opts.autoPrint ? `window.addEventListener('afterprint', function () { ${message('done')}; });
    setTimeout(function () { window.print(); }, 50);` : ''}
  }
};
</script>
<script src="${escapeHtml(opts.pagedUrl)}"></script>
</head>
<body>
${parts.body}
</body>
</html>`;
}

/** A single section as an e-reader would show it. */
export function ebookPreviewDocument(book: Book, ch: Chapter, images: Map<string, string> = new Map()): string {
  const ctx = makeContext(book, () => '#', (p) => images.get(p));
  return `<!doctype html>
<html lang="${escapeHtml(book.language)}">
<head><meta charset="utf-8"><style>${themeCss(book.theme, 'ebook')}
html { background: #fff; color: #222; } body { padding: 8px 0 48px; font-size: 17px; }</style></head>
<body>${renderSection(ctx, ch)}</body>
</html>`;
}

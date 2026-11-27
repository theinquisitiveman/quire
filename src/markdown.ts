import { marked } from 'marked';
import TurndownService from 'turndown';
import YAML from 'yaml';
import { normalizeHtml } from './content';
import { escapeHtml } from './model';

/*
 * Section text is Markdown, as Obsidian writes it. The editor schema maps onto CommonMark
 * plus footnotes ([^1] and "[^1]: text"), with two inline-HTML exceptions Obsidian renders:
 * <u> for underline and <p style="text-align: …"> for aligned paragraphs.
 */

const turndown = new TurndownService({
  headingStyle: 'atx',
  hr: '* * *',
  bulletListMarker: '-',
  emDelimiter: '*',
  strongDelimiter: '**',
  br: '\\',
});
turndown.addRule('underline', { filter: ['u'], replacement: (content) => `<u>${content}</u>` });
turndown.addRule('strike', { filter: ['s', 'del'], replacement: (content) => `~~${content}~~` });
turndown.addRule('aligned', {
  filter: (node) => node.nodeName === 'P' && /text-align:\s*(center|right|justify)/.test(node.getAttribute('style') ?? ''),
  replacement: (_content, node) => `\n\n${(node as HTMLElement).outerHTML}\n\n`,
});
turndown.addRule('footnoteRef', {
  filter: (node) => node.nodeName === 'SUP' && node.hasAttribute('data-fn'),
  replacement: (_content, node) => `[^${(node as HTMLElement).getAttribute('data-fn')}]`,
});
turndown.addRule('footnoteDef', {
  filter: (node) => node.nodeName === 'DIV' && node.hasAttribute('data-fn-def'),
  replacement: (content, node) => `\n\n[^${(node as HTMLElement).getAttribute('data-fn-def')}]: ${content.trim()}\n\n`,
});
turndown.addRule('listItem', {
  filter: 'li',
  // Tight lists with "- " or "1. ", as Obsidian writes them; continuation lines indented 4 spaces.
  replacement: (content, node) => {
    const parent = node.parentNode as HTMLElement;
    const index = Array.prototype.indexOf.call(parent.children, node);
    const start = Number(parent.getAttribute('start') ?? 1);
    const prefix = parent.nodeName === 'OL' ? `${start + index}. ` : '- ';
    const body = content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/g, '\n    ');
    return prefix + body + (node.nextSibling ? '\n' : '');
  },
});
turndown.addRule('image', {
  filter: 'img',
  replacement: (_content, node) => {
    const el = node as HTMLImageElement;
    const src = el.getAttribute('src') ?? '';
    const alt = (el.getAttribute('alt') ?? '').replace(/[[\]]/g, '');
    const title = el.getAttribute('title');
    const dest = /[\s()<>]/.test(src) ? `<${src}>` : src;
    return `![${alt}](${dest}${title ? ` "${title.replace(/"/g, '\\"')}"` : ''})`;
  },
});

// Text that looks like an HTML tag ("<aside>") must stay text, so escape "<" too.
const escapeMarkdown = turndown.escape.bind(turndown);
// Bare URLs are left as written: Markdown does not undo escapes inside them.
turndown.escape = (text: string) =>
  escapeMarkdown(text)
    .replace(/</g, '\\<')
    .replace(/https?:\/\/\S+/g, (url) => url.replace(/\\([_*~])/g, '$1'));

export function htmlToMarkdown(html: string): string {
  // A line break at the very end of a block shows nothing, and Markdown cannot express it.
  const trimmed = html.replace(/(<br\s*\/?>)+(?=<\/(p|li|h[1-6]|div)>)/g, '');
  return (
    turndown
      .turndown(trimmed)
      .replace(/\n{3,}/g, '\n\n')
      // Footnote definitions sit on consecutive lines, as Obsidian writes them.
      .replace(/^(\[\^[^\]\s]+\]: .*)\n\n(?=\[\^[^\]\s]+\]: )/gm, '$1\n')
      .replace(/^(\[\^[^\]\s]+\]: .*)\n\n(?=\[\^[^\]\s]+\]: )/gm, '$1\n')
      .trim() + '\n'
  );
}

const FN_DEF = /^\[\^([^\]\s]+)\]:[ \t]?(.*)$/;
const fnRefs = (text: string) =>
  text.replace(/\[\^([^\]\s]+)\](?!:)/g, (_m, label: string) => `<sup data-fn="${escapeHtml(label)}">${escapeHtml(label)}</sup>`);

/** Footnote definitions become HTML blocks and references become <sup> before Markdown parsing. */
function footnotesToHtml(md: string): string {
  const lines = md.split(/\r?\n/);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const def = FN_DEF.exec(lines[i]);
    if (!def) {
      out.push(fnRefs(lines[i]));
      continue;
    }
    let text = def[2];
    while (i + 1 < lines.length && /^( {4}|\t)\S/.test(lines[i + 1])) text += ' ' + lines[++i].trim();
    const inner = marked.parseInline(fnRefs(text), { async: false, gfm: true });
    out.push('', `<div data-fn-def="${escapeHtml(def[1])}">${inner}</div>`, '');
  }
  return out.join('\n');
}

export function markdownToHtml(md: string): string {
  const html = marked.parse(footnotesToHtml(md), { async: false, gfm: true });
  // An image on its own line is a block in the editor, not an image inside a paragraph.
  const lifted = html
    .replace(/<p>\s*((?:<img\b[^>]*>\s*)+)<\/p>/g, '$1')
    .replace(/<p>\s*((?:<img\b[^>]*>\s*)+)/g, '$1<p>')
    .replace(/((?:\s*<img\b[^>]*>)+)\s*<\/p>/g, '</p>$1')
    // Image paths as written ("a b.png"), not URL-encoded.
    .replace(/(<img\b[^>]*?\bsrc=")([^"]*)/g, (_m, a: string, src: string) => {
      try {
        return a + (/^[a-z][a-z0-9+.-]*:/i.test(src) ? src : decodeURI(src));
      } catch {
        return a + src;
      }
    });
  return normalizeHtml(lifted);
}

/* ---------- Frontmatter ---------- */

export interface MdFile {
  /** Parsed frontmatter values. */
  data: Record<string, unknown>;
  /** The frontmatter as an editable YAML document, which keeps the author's formatting. */
  doc: YAML.Document;
  body: string;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n?---[ \t]*(\r?\n|$)/;

export function parseFrontmatter(text: string): MdFile {
  const m = FRONTMATTER.exec(text);
  const doc = YAML.parseDocument(m ? m[1] : '');
  const data = doc.errors.length ? {} : doc.toJS();
  return {
    data: data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
    doc: doc.errors.length ? new YAML.Document({}) : doc,
    body: m ? text.slice(m[0].length) : text,
  };
}

/** Set a frontmatter value only if it changed, so untouched keys keep their quoting and order. */
export function setField(doc: YAML.Document, key: string, value: unknown) {
  const current = doc.get(key, false);
  const plain = current && typeof current === 'object' && 'toJSON' in current ? (current as { toJSON(): unknown }).toJSON() : current;
  if (JSON.stringify(plain) === JSON.stringify(value)) return;
  if (value === undefined || value === '') {
    if (doc.has(key) && (value === undefined || plain !== '' && plain !== null)) doc.delete(key);
  } else doc.set(key, value);
}

export function stringifyFrontmatter(doc: YAML.Document, body: string): string {
  const text = doc.toString({ lineWidth: 0, nullStr: '' }); // never fold long values; empty values stay `key:`
  const yaml = doc.contents && text.trim() !== '{}' ? text.trimEnd() : '';
  return `---\n${yaml}${yaml ? '\n' : ''}---\n\n${body.replace(/^\n+/, '')}`;
}

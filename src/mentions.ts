import type { Book, Chapter } from './model';
import type { Entity } from './plan';

/*
 * Story elements named in the manuscript, found by name or alias as written: nothing is
 * added to the text, so print and ebook stay clean and the notes stay plain Markdown.
 */

export interface Mention {
  from: number;
  to: number;
  path: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LETTER = '\\p{L}\\p{N}';

/** Finds element names in text. Longer names win ("Ada Hale" over "Ada"). */
export class Matcher {
  private readonly re: RegExp | null;
  private readonly byName = new Map<string, string>();

  constructor(readonly entities: Entity[]) {
    for (const e of entities) {
      for (const n of [e.name, ...e.aliases]) {
        const name = n.trim();
        if (name.length >= 2 && !this.byName.has(name)) this.byName.set(name, e.path);
      }
    }
    const names = [...this.byName.keys()].sort((a, b) => b.length - a.length).map(escape);
    this.re = names.length ? new RegExp(`(?<![${LETTER}])(?:${names.join('|')})(?![${LETTER}])`, 'gu') : null;
  }

  /** Mentions in `text`, with offsets into it. */
  find(text: string): Mention[] {
    if (!this.re) return [];
    return [...text.matchAll(this.re)].map((m) => ({ from: m.index!, to: m.index! + m[0].length, path: this.byName.get(m[0])! }));
  }

  /** Names and aliases starting with `prefix` (any case), for autocomplete: [what to type, the entry]. */
  complete(prefix: string, limit = 6): { text: string; entity: Entity }[] {
    const p = prefix.toLowerCase();
    if (p.length < 2) return [];
    const out: { text: string; entity: Entity }[] = [];
    for (const [text, path] of this.byName) {
      if (text.toLowerCase().startsWith(p) && text.toLowerCase() !== p) out.push({ text, entity: this.entities.find((e) => e.path === path)! });
    }
    return out.sort((a, b) => a.text.length - b.text.length || a.text.localeCompare(b.text)).slice(0, limit);
  }
}

/** The plain text of a section, as the editor shows it (footnote text included). */
export const sectionText = (ch: Chapter) =>
  ch.html.replace(/<\/(p|h[1-6]|li|blockquote|div)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Sections that mention an entry, with how often. */
export function appearances(book: Book, entity: Entity): { chapter: Chapter; count: number }[] {
  const m = new Matcher([entity]);
  return book.chapters.flatMap((chapter) => {
    const count = m.find(sectionText(chapter)).length;
    return count ? [{ chapter, count }] : [];
  });
}

/** Entries mentioned in one section, most mentioned first. */
export function mentionedIn(chapter: Chapter, matcher: Matcher): { entity: Entity; count: number }[] {
  const counts = new Map<string, number>();
  for (const m of matcher.find(sectionText(chapter))) counts.set(m.path, (counts.get(m.path) ?? 0) + 1);
  return [...counts].map(([path, count]) => ({ entity: matcher.entities.find((e) => e.path === path)!, count })).sort((a, b) => b.count - a.count || a.entity.name.localeCompare(b.entity.name));
}

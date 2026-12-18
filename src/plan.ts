import { displayTitle, chapterNumbers, printedTitle, safeName, uniqueName, type Book } from './model';

/*
 * A book's plan: plotlines (timeline rows), beats (timeline columns, grouped into acts),
 * scene cards placed in a beat and a plotline, and the story bible: characters, places and
 * notes. Every card and bible entry is its own note, named after it, so Obsidian links
 * ([[Ada]]) reach them. Cards refer to beats, plotlines, characters and places by name.
 */

export type EntityKind = 'character' | 'place' | 'note';
export type Scope = 'book' | 'series';

export const ENTITY_KINDS: Record<EntityKind, { label: string; plural: string; folder: string }> = {
  character: { label: 'Character', plural: 'Characters', folder: 'Characters' },
  place: { label: 'Place', plural: 'Places', folder: 'Places' },
  note: { label: 'Note', plural: 'Notes', folder: 'Notes' },
};

export interface Field {
  key: string;
  value: string;
}

/** A character, place or note in the story bible. */
export interface Entity {
  kind: EntityKind;
  scope: Scope;
  /** The note, relative to the library folder. A renamed entry gets a new path. */
  path: string;
  /** The note's file name without ".md". */
  name: string;
  category: string;
  /** Image path relative to the library folder, or ''. */
  image: string;
  tags: string[];
  /** Custom fields: the note's other frontmatter keys with plain values, in order. */
  fields: Field[];
  /** Markdown text after the frontmatter. */
  body: string;
}

export interface Plotline {
  name: string;
  color: string;
}

export interface Beat {
  name: string;
  /** The act the beat belongs to; consecutive beats with the same act are grouped. */
  act: string;
  /** What should happen here, often from a structure template. */
  note: string;
}

/** A scene card on the timeline. */
export interface Card {
  /** The note, relative to the library folder. */
  path: string;
  name: string;
  beat: string;
  plotline: string;
  /** Position within its timeline cell. */
  order: number;
  characters: string[];
  places: string[];
  tags: string[];
  /** The manuscript section the scene is written in (a chapter id), or ''. */
  section: string;
  body: string;
}

export interface Plan {
  plotlines: Plotline[];
  beats: Beat[];
  cards: Card[];
  entities: Entity[];
}

export const emptyPlan = (): Plan => ({ plotlines: [], beats: [], cards: [], entities: [] });

/** Plotline colours, readable as card edges on light and dark backgrounds. */
export const PLOTLINE_COLORS = ['#c0573a', '#3f7fbf', '#3f8f5f', '#b08a1e', '#8a55b5', '#c04f86', '#2f9a9a', '#7a7468'];

export const PLANNING_DIR = 'Planning';
export const TIMELINE_FILE = `${PLANNING_DIR}/Timeline.md`;
export const SCENES_DIR = `${PLANNING_DIR}/Scenes`;
export const seriesDir = (series: string) => `${safeName(series)} Series Bible`;

/** Names compare the way macOS and Obsidian compare file names. */
export const sameName = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

/** A unique note path for `name` beside the notes in `dir`, given every path already used. */
export function notePath(dir: string, name: string, taken: Iterable<string>, self?: string): string {
  const others = [...taken].filter((p) => p !== self);
  return `${dir}/${uniqueName(safeName(name), others.filter((p) => dirOf(p) === dir).map((p) => p.slice(dir.length + 1)), '.md')}`;
}

export const allPaths = (plan: Plan) => [...plan.cards.map((c) => c.path), ...plan.entities.map((e) => e.path)];

/** Give a card or entry a new name: a new note path, and, for bible entries, updated card references. */
export function renameItem(plan: Plan, path: string, wanted: string): Plan {
  const name = safeName(wanted);
  const card = plan.cards.find((c) => c.path === path);
  if (card) {
    if (name === card.name) return plan;
    const next = notePath(dirOf(path), name, allPaths(plan), path);
    return { ...plan, cards: plan.cards.map((c) => (c === card ? { ...c, path: next, name: nameOf(next) } : c)) };
  }
  const entity = plan.entities.find((e) => e.path === path);
  if (!entity || name === entity.name) return plan;
  const next = notePath(dirOf(path), name, allPaths(plan), path);
  const newName = nameOf(next);
  const key = entity.kind === 'character' ? 'characters' : entity.kind === 'place' ? 'places' : null;
  return {
    ...plan,
    entities: plan.entities.map((e) => (e === entity ? { ...e, path: next, name: newName } : e)),
    cards: key
      ? plan.cards.map((c) => (c[key].some((n) => sameName(n, entity.name)) ? { ...c, [key]: c[key].map((n) => (sameName(n, entity.name) ? newName : n)) } : c))
      : plan.cards,
  };
}

/** Rename a beat or plotline, moving its cards with it. Names stay unique. */
export function renameLane(plan: Plan, lane: 'beat' | 'plotline', from: string, wanted: string): Plan {
  const list = lane === 'beat' ? plan.beats : plan.plotlines;
  const to = uniqueName(wanted.trim() || 'Untitled', list.filter((x) => x.name !== from).map((x) => x.name));
  if (to === from) return plan;
  const cards = plan.cards.map((c) => (sameName(c[lane], from) ? { ...c, [lane]: to } : c));
  return lane === 'beat'
    ? { ...plan, cards, beats: plan.beats.map((b) => (b.name === from ? { ...b, name: to } : b)) }
    : { ...plan, cards, plotlines: plan.plotlines.map((p) => (p.name === from ? { ...p, name: to } : p)) };
}

/** Where a card is shown: its beat and plotline, or null for one that no longer exists. */
export function placeOf(plan: Plan, card: Card) {
  return {
    beat: plan.beats.findIndex((b) => sameName(b.name, card.beat)),
    plotline: plan.plotlines.findIndex((p) => sameName(p.name, card.plotline)),
  };
}

/** The cards in one timeline cell, in order. */
export function cellCards(plan: Plan, beat: number, plotline: number): Card[] {
  return plan.cards
    .filter((c) => {
      const at = placeOf(plan, c);
      return at.beat === beat && at.plotline === plotline;
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** Cards whose beat or plotline does not exist (any more): shown apart from the timeline grid. */
export function unplacedCards(plan: Plan): Card[] {
  return plan.cards
    .filter((c) => {
      const at = placeOf(plan, c);
      return at.beat < 0 || at.plotline < 0;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Move a card into a cell (by beat and plotline name), before `beforePath` or at the end, renumbering that cell. */
export function moveCard(plan: Plan, path: string, beat: string, plotline: string, beforePath?: string): Plan {
  const card = plan.cards.find((c) => c.path === path);
  if (!card) return plan;
  const moved = { ...card, beat, plotline };
  const rest = plan.cards.filter((c) => c.path !== path);
  const temp = { ...plan, cards: rest };
  const at = { beat: plan.beats.findIndex((b) => sameName(b.name, beat)), plotline: plan.plotlines.findIndex((p) => sameName(p.name, plotline)) };
  const cell = cellCards(temp, at.beat, at.plotline);
  const i = beforePath ? cell.findIndex((c) => c.path === beforePath) : -1;
  cell.splice(i < 0 ? cell.length : i, 0, moved);
  const order = new Map(cell.map((c, n) => [c.path, n + 1]));
  return { ...plan, cards: [...rest, moved].map((c) => (order.has(c.path) ? { ...c, order: order.get(c.path)! } : c)) };
}

/** Which cards a timeline filter keeps: within each kind, any selected name matches; kinds combine. */
export interface CardFilter {
  characters: string[];
  places: string[];
  tags: string[];
}

export const emptyFilter = (): CardFilter => ({ characters: [], places: [], tags: [] });

export function matchesFilter(card: Card, f: CardFilter): boolean {
  const any = (have: string[], want: string[]) => !want.length || want.some((w) => have.some((h) => sameName(h, w)));
  return any(card.characters, f.characters) && any(card.places, f.places) && any(card.tags, f.tags);
}

/** Acts in order, each with its beats (and their indexes into plan.beats). */
export function acts(beats: Beat[]): { act: string; beats: { beat: Beat; index: number }[] }[] {
  const out: { act: string; beats: { beat: Beat; index: number }[] }[] = [];
  beats.forEach((beat, index) => {
    const last = out.at(-1);
    if (last && last.act === beat.act) last.beats.push({ beat, index });
    else out.push({ act: beat.act, beats: [{ beat, index }] });
  });
  return out;
}

/**
 * Beats and cards drawn from the manuscript: one beat per section of the main text (parts
 * become acts) and one card per beat on the first plotline, linked to its section.
 */
export function planFromManuscript(plan: Plan, book: Book, cardsDir: string): Plan {
  const numbers = chapterNumbers(book);
  const plotline = plan.plotlines[0]?.name ?? 'Main plot';
  const beats = [...plan.beats];
  const cards = [...plan.cards];
  const taken = allPaths(plan);
  let act = '';
  for (const ch of book.chapters) {
    if (ch.matter !== 'body') continue;
    if (ch.type === 'part') {
      act = printedTitle(displayTitle(ch, numbers.get(ch.id)));
      continue;
    }
    if (plan.cards.some((c) => c.section === ch.id)) continue;
    const title = printedTitle(displayTitle(ch, numbers.get(ch.id))) || 'Untitled';
    const name = uniqueName(title, beats.map((b) => b.name));
    beats.push({ name, act, note: '' });
    const path = notePath(cardsDir, title, taken);
    taken.push(path);
    cards.push({ path, name: nameOf(path), beat: name, plotline, order: 1, characters: [], places: [], tags: [], section: ch.id, body: '' });
  }
  const plotlines = plan.plotlines.length ? plan.plotlines : [{ name: plotline, color: PLOTLINE_COLORS[0] }];
  return { ...plan, plotlines, beats, cards };
}

/** Every tag used on cards and bible entries, sorted. */
export function allTags(plan: Plan): string[] {
  const tags = new Map<string, string>();
  for (const x of [...plan.cards, ...plan.entities]) for (const t of x.tags) if (!tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), t);
  return [...tags.values()].sort((a, b) => a.localeCompare(b));
}

/** "a, b , #c" → ["a", "b", "c"]. */
export const parseList = (text: string) => [...new Set(text.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))];

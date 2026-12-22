import { displayTitle, chapterNumbers, printedTitle, safeName, uniqueName, type Book } from './model';

/*
 * A book's plan: plotlines (timeline rows), beats (timeline columns, grouped into acts),
 * scene cards placed in a beat and a plotline, and the story bible: characters, places and
 * notes. Every card and bible entry is its own note, named after it, so Obsidian links
 * ([[Ada]]) reach them. Cards refer to beats, plotlines, characters and places by name.
 */

export type EntityKind = 'character' | 'place' | 'object' | 'organization' | 'plant' | 'note';
export type Scope = 'book' | 'series';

export const ENTITY_KINDS: Record<EntityKind, { label: string; plural: string; folder: string }> = {
  character: { label: 'Character', plural: 'Characters', folder: 'Characters' },
  place: { label: 'Place', plural: 'Places', folder: 'Places' },
  object: { label: 'Object', plural: 'Objects', folder: 'Objects' },
  organization: { label: 'Organisation', plural: 'Organisations', folder: 'Organizations' },
  /** A setup planted in one scene that a later scene calls back to. */
  plant: { label: 'Plant', plural: 'Plants', folder: 'Plants' },
  note: { label: 'Note', plural: 'Notes', folder: 'Notes' },
};

export interface Field {
  key: string;
  value: string;
}

/**
 * A tie from one character to another, kept in the first one's note: `to` is `type` of the
 * owner ("Bob is Ada's Parent"). The other character sees the inverse (RELATION_TYPES).
 */
export interface Relationship {
  to: string;
  type: string;
  /** When it began and ended, as written: usually a year. */
  from: string;
  until: string;
  note: string;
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
  /** Other names the entry goes by (Obsidian's `aliases`), also recognised in the manuscript. */
  aliases: string[];
  /** Custom fields: the note's other frontmatter keys with plain values, in order. */
  fields: Field[];
  /** Ties to other characters (characters only). */
  relationships: Relationship[];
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
  /** Plants this scene sets up or calls back to: the first scene in story order plants it, later ones call back. */
  plants: string[];
  tags: string[];
  /** The manuscript section the scene is written in (a chapter id), or ''. */
  section: string;
  /** When the scene happens, as written: a year ("1890"), a date ("1890-03-12") or anything else. */
  start: string;
  end: string;
  body: string;
}

/** A scene's dates for display: "1890 – 1895", "1890", or "until 1895". */
export function sceneDates(c: Pick<Card, 'start' | 'end'>): string {
  if (c.start && c.end) return c.start === c.end ? c.start : `${c.start} – ${c.end}`;
  return c.start || (c.end ? `until ${c.end}` : '');
}

/** A card on a board: a note, a link, an image, or a pointer to a section, story element or scene. */
export interface BoardCard {
  /** Unique within its board. */
  id: string;
  kind: 'text' | 'link' | 'image' | 'ref';
  x: number;
  y: number;
  /** Width in pixels. */
  w: number;
  color: string;
  /** The note's text, or a link's or image's caption. */
  text: string;
  /** A link's address. */
  url: string;
  /** An image's path, relative to the library. */
  image: string;
  /** What a ref card points to: a section, element or scene note, relative to the library. */
  ref: string;
}

export interface BoardLink {
  from: string;
  to: string;
  label: string;
}

/** A free-form board: cards anywhere, joined by arrows. Kept as a note in Planning/Boards. */
export interface Board {
  path: string;
  name: string;
  /** What it was made for; it only changes how it starts and its icon. */
  kind: 'plot' | 'research' | 'elements' | 'free';
  cards: BoardCard[];
  links: BoardLink[];
  /** The note's own text, kept as written. */
  body: string;
}

/** Words in the book at the end of each day written on, for daily progress. */
export interface Progress {
  /** The book's words when tracking began: the first day's writing is counted from here. */
  baseline: number;
  /** "2026-12-18" → the book's word count at the end of that day. */
  days: Record<string, number>;
}

/** A passage cut from the manuscript but kept for later. */
export interface StashItem {
  text: string;
  /** The section it came from, by title. */
  from: string;
  date: string;
}

export interface Todo {
  text: string;
  /** "2026-12-20", or ''. */
  due: string;
  done: boolean;
}

export interface Plan {
  plotlines: Plotline[];
  beats: Beat[];
  cards: Card[];
  entities: Entity[];
  boards: Board[];
  progress: Progress | null;
  stash: StashItem[];
  todos: Todo[];
}

export const emptyPlan = (): Plan => ({ plotlines: [], beats: [], cards: [], entities: [], boards: [], progress: null, stash: [], todos: [] });


/** Today as "YYYY-MM-DD" in local time. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Words written on each day: the day's total less the total at the end of the day before it was last written on. */
export function dailyWords(p: Progress): { date: string; words: number }[] {
  const dates = Object.keys(p.days).sort();
  return dates.map((date, i) => ({ date, words: p.days[date] - (i ? p.days[dates[i - 1]] : p.baseline) }));
}

/** Plotline colours, readable as card edges on light and dark backgrounds. */
export const PLOTLINE_COLORS = ['#c0573a', '#3f7fbf', '#3f8f5f', '#b08a1e', '#8a55b5', '#c04f86', '#2f9a9a', '#7a7468'];

export const PLANNING_DIR = 'Planning';
export const TIMELINE_FILE = `${PLANNING_DIR}/Timeline.md`;
export const SCENES_DIR = `${PLANNING_DIR}/Scenes`;
export const BOARDS_DIR = `${PLANNING_DIR}/Boards`;
export const PROGRESS_FILE = `${PLANNING_DIR}/Progress.md`;
export const STASH_FILE = `${PLANNING_DIR}/Stash.md`;
export const TODO_FILE = `${PLANNING_DIR}/To-do.md`;
export const CARD_COLORS = ['#ffffff', '#e8f3ff', '#e3f8ee', '#fff6d6', '#ffe8ee', '#f1eaff'];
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

export const allPaths = (plan: Plan) => [...plan.cards.map((c) => c.path), ...plan.entities.map((e) => e.path), ...plan.boards.map((b) => b.path)];

/** Give a card or entry a new name: a new note path, and, for bible entries, updated card references. */
export function renameItem(plan: Plan, path: string, wanted: string): Plan {
  const name = safeName(wanted);
  const board = plan.boards.find((b) => b.path === path);
  if (board) {
    if (name === board.name) return plan;
    const next = notePath(dirOf(path), name, allPaths(plan), path);
    return { ...plan, boards: plan.boards.map((b) => (b === board ? { ...b, path: next, name: nameOf(next) } : b)) };
  }
  const card = plan.cards.find((c) => c.path === path);
  if (card) {
    if (name === card.name) return plan;
    const next = notePath(dirOf(path), name, allPaths(plan), path);
    return { ...retargetBoards(plan, path, next), cards: plan.cards.map((c) => (c === card ? { ...c, path: next, name: nameOf(next) } : c)) };
  }
  const entity = plan.entities.find((e) => e.path === path);
  if (!entity || name === entity.name) return plan;
  const next = notePath(dirOf(path), name, allPaths(plan), path);
  const newName = nameOf(next);
  const key = cardKey(entity.kind);
  const renamed = (e: Entity) => (e === entity ? { ...e, path: next, name: newName } : e);
  const retarget = (e: Entity) =>
    entity.kind === 'character' && e.relationships.some((r) => sameName(r.to, entity.name))
      ? { ...e, relationships: e.relationships.map((r) => (sameName(r.to, entity.name) ? { ...r, to: newName } : r)) }
      : e;
  return {
    ...retargetBoards(plan, path, next),
    entities: plan.entities.map((e) => retarget(renamed(e))),
    cards: key
      ? plan.cards.map((c) => (c[key].some((n) => sameName(n, entity.name)) ? { ...c, [key]: c[key].map((n) => (sameName(n, entity.name) ? newName : n)) } : c))
      : plan.cards,
  };
}

/** Board cards that point at a renamed note follow it. */
function retargetBoards(plan: Plan, from: string, to: string): Plan {
  if (!plan.boards.some((b) => b.cards.some((c) => c.ref === from))) return plan;
  return { ...plan, boards: plan.boards.map((b) => (b.cards.some((c) => c.ref === from) ? { ...b, cards: b.cards.map((c) => (c.ref === from ? { ...c, ref: to } : c)) } : b)) };
}

/** The card list that names entries of a kind. */
export const cardKey = (kind: EntityKind) => (kind === 'character' ? 'characters' : kind === 'place' ? 'places' : kind === 'plant' ? 'plants' : null);

/** Delete a bible entry, and every card mention and relationship that names it. */
export function removeEntity(plan: Plan, path: string): Plan {
  const entity = plan.entities.find((e) => e.path === path);
  if (!entity) return plan;
  const key = cardKey(entity.kind);
  const named = (n: string) => sameName(n, entity.name);
  return {
    ...plan,
    entities: plan.entities
      .filter((e) => e !== entity)
      .map((e) => (entity.kind === 'character' && e.relationships.some((r) => named(r.to)) ? { ...e, relationships: e.relationships.filter((r) => !named(r.to)) } : e)),
    cards: key ? plan.cards.map((c) => (c[key].some(named) ? { ...c, [key]: c[key].filter((n) => !named(n)) } : c)) : plan.cards,
  };
}

/** Every field used by entries of a kind, in the order they first appear. */
export function kindFields(plan: Plan, kind: EntityKind): string[] {
  const keys: string[] = [];
  for (const e of plan.entities) if (e.kind === kind) for (const f of e.fields) if (!keys.some((k) => sameName(k, f.key))) keys.push(f.key);
  return keys;
}

/** Give every entry of a kind these fields, empty and at the end, where it does not have them yet. */
export function addFieldsToKind(plan: Plan, kind: EntityKind, keys: string[]): Plan {
  return {
    ...plan,
    entities: plan.entities.map((e) => {
      if (e.kind !== kind) return e;
      const add = keys.filter((k) => !e.fields.some((f) => sameName(f.key, k)));
      return add.length ? { ...e, fields: [...e.fields, ...add.map((key) => ({ key, value: '' }))] } : e;
    }),
  };
}

/**
 * Move one of an entry's fields from index `from` to `to`, and give every entry of the same
 * kind that order: fields they share are rearranged among their own places, others stay put.
 */
export function moveField(plan: Plan, path: string, from: number, to: number): Plan {
  const entity = plan.entities.find((e) => e.path === path);
  if (!entity || from === to || !entity.fields[from] || to < 0 || to >= entity.fields.length) return plan;
  const keys = entity.fields.map((f) => f.key);
  keys.splice(to, 0, ...keys.splice(from, 1));
  const rank = (k: string) => keys.findIndex((x) => sameName(x, k));
  return {
    ...plan,
    entities: plan.entities.map((e) => {
      if (e.kind !== entity.kind) return e;
      const slots = e.fields.flatMap((f, i) => (rank(f.key) >= 0 ? [i] : []));
      const sorted = slots.map((i) => e.fields[i]).sort((a, b) => rank(a.key) - rank(b.key));
      if (sorted.every((f, j) => f === e.fields[slots[j]])) return e;
      const fields = [...e.fields];
      slots.forEach((slot, j) => (fields[slot] = sorted[j]));
      return { ...e, fields };
    }),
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
/** Every card in reading order: beat by beat, plotline by plotline within a beat, then those not placed. */
export function storyOrder(plan: Plan): Card[] {
  const out: Card[] = [];
  plan.beats.forEach((_b, i) => plan.plotlines.forEach((_p, j) => out.push(...cellCards(plan, i, j))));
  return [...out, ...unplacedCards(plan)];
}

/** The scenes that use a plant, in story order: the first plants it, the rest call back to it. */
export function plantScenes(plan: Plan, name: string): Card[] {
  return storyOrder(plan).filter((c) => c.plants.some((n) => sameName(n, name)));
}

/** For each card, its plants and whether this scene plants each one or calls back to it. */
export function plantRoles(plan: Plan): Map<string, { name: string; callback: boolean }[]> {
  const seen: string[] = [];
  const out = new Map<string, { name: string; callback: boolean }[]>();
  for (const c of storyOrder(plan)) {
    out.set(c.path, c.plants.map((name) => {
      const callback = seen.some((s) => sameName(s, name));
      if (!callback) seen.push(name);
      return { name, callback };
    }));
  }
  return out;
}

/** A new story element with the fields its kind already uses, in the book's planning folder. */
export function newEntity(plan: Plan, kind: EntityKind, root: string, name: string, scope: Scope, starting: string[] = []): Entity {
  const path = notePath(`${root}/${ENTITY_KINDS[kind].folder}`, name, allPaths(plan));
  const keys = kindFields(plan, kind).length ? kindFields(plan, kind) : starting;
  return {
    kind, scope, path, name: nameOf(path), category: '', image: '', tags: [], aliases: [],
    fields: keys.map((key) => ({ key, value: '' })), relationships: [], body: '',
  };
}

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
  plants: string[];
  tags: string[];
}

export const emptyFilter = (): CardFilter => ({ characters: [], places: [], plants: [], tags: [] });

export function matchesFilter(card: Card, f: CardFilter): boolean {
  const any = (have: string[], want: string[]) => !want.length || want.some((w) => have.some((h) => sameName(h, w)));
  return any(card.characters, f.characters) && any(card.places, f.places) && any(card.plants, f.plants) && any(card.tags, f.tags);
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
    cards.push({ path, name: nameOf(path), beat: name, plotline, order: 1, characters: [], places: [], plants: [], tags: [], section: ch.id, start: '', end: '', body: '' });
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

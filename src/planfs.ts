import YAML from 'yaml';
import { CONFLICT_COPY, keepOutsideChange, mimeOf, type SaveResult } from './bookfs';
import type { Folder } from './folders';
import { parseFrontmatter, setField, stringifyFrontmatter } from './markdown';
import { safeName, uniqueName } from './model';
import {
  BOARDS_DIR, CARD_COLORS, ENTITY_KINDS, PLANNING_DIR, PLOTLINE_COLORS, PROGRESS_FILE, SCENES_DIR, seriesDir, STASH_FILE, TIMELINE_FILE, TODO_FILE,
  type Beat, type Board, type BoardCard, type Card, type Entity, type Progress, type StashItem, type Todo, type EntityKind, type Plan, type Plotline, type Relationship, type Scope,
} from './plan';

/*
 * A plan is kept as notes beside the manuscript:
 *
 *   The Long Road/Planning/Timeline.md        frontmatter `plotlines` and `beats`; the text is yours
 *   The Long Road/Planning/Scenes/<card>.md   `type: scene`, beat, plotline, order, characters, places,
 *                                             tags, section; the text is the scene description
 *   The Long Road/Planning/Characters/<name>.md, Places/…, Notes/…
 *                                             `type`, category, image, tags, custom fields and, for
 *                                             characters, `relationships` (to, type, from, until, note);
 *                                             the text is the description
 *   <Series> Series Bible/Characters/…        the same, shared by every book with `series: <Series>`
 *
 * As with sections, a note is written only when what Quire would write for it changed,
 * frontmatter is edited in place, and outside changes are kept as conflict copies.
 */

const RESERVED = new Set(['type', 'category', 'image', 'tags', 'relationships', 'aliases', 'cssclasses']);
const isStr = (v: unknown): v is string => typeof v === 'string';
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');

/** "[[Ada|the captain]]" or "Ada" → "Ada". */
const unlink = (v: string) => v.trim().replace(/^\[\[/, '').replace(/\]\]$/, '').split('|')[0].split('#')[0].trim();
const link = (name: string) => `[[${name}]]`;

function strings(v: unknown): string[] {
  const list = Array.isArray(v) ? v : isStr(v) ? v.split(',') : [];
  return list.filter(isStr).map(unlink).filter(Boolean);
}

const plain = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** Where each kind of bible note lives under a planning root. */
const kindOfPath = (rel: string): EntityKind | null =>
  (Object.keys(ENTITY_KINDS) as EntityKind[]).find((k) => rel.startsWith(`${ENTITY_KINDS[k].folder}/`)) ?? null;

interface Source {
  doc: YAML.Document;
  body: string;
}

export class PlanSession {
  private disk = new Map<string, string>();
  private composed = new Map<string, string>();
  private sources = new Map<string, Source>();
  private images = new Map<string, Promise<string | null>>();
  /** Every path under the planning folders (relative to the library), for choosing unique names. */
  readonly paths = new Set<string>();
  private series = '';

  constructor(readonly folder: Folder, readonly dir: string) {}

  /** The planning folder of a scope, relative to the library. */
  root(scope: Scope): string {
    return scope === 'book' ? `${this.dir}/${PLANNING_DIR}` : seriesDir(this.series);
  }

  get seriesName() {
    return this.series;
  }

  async load(series: string): Promise<Plan> {
    this.series = series.trim();
    this.disk.clear();
    this.sources.clear();
    this.paths.clear();
    const plan: Plan = { plotlines: [], beats: [], cards: [], entities: [], boards: [], progress: null, stash: [], todos: [] };

    const roots: [Scope, string][] = [['book', this.root('book')]];
    if (this.series) roots.push(['series', this.root('series')]);
    for (const [scope, root] of roots) {
      for (const rel of await this.folder.listTree(root)) {
        const path = `${root}/${rel}`;
        this.paths.add(path);
        if (!rel.toLowerCase().endsWith('.md') || CONFLICT_COPY.test(rel)) continue;
        const kind = kindOfPath(rel);
        const isCard = scope === 'book' && path.startsWith(`${this.dir}/${SCENES_DIR}/`);
        const isTimeline = scope === 'book' && path === `${this.dir}/${TIMELINE_FILE}`;
        const isBoard = scope === 'book' && path.startsWith(`${this.dir}/${BOARDS_DIR}/`) && !path.slice(this.dir.length + BOARDS_DIR.length + 2).includes('/');
        const special = scope === 'book' ? ([PROGRESS_FILE, STASH_FILE, TODO_FILE] as string[]).find((f) => path === `${this.dir}/${f}`) : undefined;
        if (!kind && !isCard && !isTimeline && !isBoard && !special) continue;
        const text = (await this.folder.read(path)) ?? '';
        this.disk.set(path, text);
        const { data, doc, body } = parseFrontmatter(text);
        this.sources.set(path, { doc, body });
        if (isTimeline) {
          plan.plotlines = readPlotlines(data.plotlines);
          plan.beats = readBeats(data.beats);
        } else if (special === PROGRESS_FILE) {
          plan.progress = readProgress(data);
        } else if (special === STASH_FILE) {
          plan.stash = readStash(body);
        } else if (special === TODO_FILE) {
          plan.todos = readTodos(body);
        } else if (isBoard) {
          plan.boards.push(readBoard(path, data, body));
        } else if (isCard) {
          plan.cards.push(readCard(path, data, body, this.dir));
        } else if (kind) {
          plan.entities.push(readEntity(path, kind, scope, root, data, body));
        }
      }
    }
    plan.entities.sort((a, b) => a.name.localeCompare(b.name));
    plan.boards.sort((a, b) => a.name.localeCompare(b.name));
    this.composed = this.composeAll(plan);
    return plan;
  }

  private composeAll(plan: Plan): Map<string, string> {
    const out = new Map<string, string>();
    const timeline = `${this.dir}/${TIMELINE_FILE}`;
    if (plan.plotlines.length || plan.beats.length || this.sources.has(timeline)) out.set(timeline, composeTimeline(plan, this.sources.get(timeline)));
    for (const c of plan.cards) out.set(c.path, composeCard(c, this.sources.get(c.path), this.dir));
    for (const e of plan.entities) out.set(e.path, composeEntity(e, this.sources.get(e.path), this.root(e.scope)));
    for (const b of plan.boards) out.set(b.path, composeBoard(b, this.sources.get(b.path)));
    const special = (file: string, has: boolean, compose: (s: Source | undefined) => string) => {
      const path = `${this.dir}/${file}`;
      if (has || this.sources.has(path)) out.set(path, compose(this.sources.get(path)));
    };
    special(PROGRESS_FILE, !!plan.progress, (s) => composeProgress(plan.progress, s));
    special(STASH_FILE, plan.stash.length > 0, (s) => composeStash(plan.stash, s));
    special(TODO_FILE, plan.todos.length > 0, (s) => composeTodos(plan.todos, s));
    return out;
  }

  async save(plan: Plan): Promise<SaveResult> {
    const conflicts: string[] = [];
    const next = this.composeAll(plan);
    for (const [path, text] of next) {
      if (this.composed.get(path) === text && this.disk.has(path)) continue;
      const copy = await keepOutsideChange(this.folder, path, this.disk.get(path), text, this.paths);
      if (copy) {
        this.paths.add(copy);
        conflicts.push(copy);
      }
      await this.folder.write(path, text);
      this.disk.set(path, text);
      this.paths.add(path);
    }
    for (const path of this.composed.keys()) {
      if (next.has(path)) continue;
      if ((await this.folder.read(path)) === this.disk.get(path)) {
        await this.folder.remove(path);
        this.paths.delete(path);
      }
      this.disk.delete(path);
      this.sources.delete(path);
    }
    this.composed = next;
    return { conflicts };
  }

  /** True when a planning note changed, appeared or went away outside Quire since it was last read or written. */
  async changedOutside(): Promise<boolean> {
    for (const [path, text] of this.disk) if ((await this.folder.read(path)) !== text) return true;
    const roots = [this.root('book'), ...(this.series ? [this.root('series')] : [])];
    for (const root of roots) {
      for (const rel of await this.folder.listTree(root)) {
        const path = `${root}/${rel}`;
        if (rel.toLowerCase().endsWith('.md') && !CONFLICT_COPY.test(rel) && !this.disk.has(path) && !this.paths.has(path)) return true;
      }
    }
    return false;
  }

  /** Store an image for a bible entry in its scope's images folder; returns its library path. */
  async addImage(scope: Scope, file: File): Promise<string> {
    const base = scope === 'book' ? `${this.dir}/images` : `${this.root('series')}/images`;
    const ext = /\.[a-z0-9]+$/i.exec(file.name)?.[0].toLowerCase() ?? '';
    const taken = (await this.folder.listTree(base)).map((p) => p.replace(/\.[^.]+$/, ''));
    const path = `${base}/${uniqueName(safeName(file.name.replace(/\.[^.]+$/, '')), taken)}${ext}`;
    await this.folder.writeBinary(path, new Uint8Array(await file.arrayBuffer()));
    return path;
  }

  /** An object URL for an image (path relative to the library), or null if missing. */
  imageUrl(path: string): Promise<string | null> {
    let hit = this.images.get(path);
    if (!hit) {
      hit = this.folder.readBinary(path).then((bytes) =>
        bytes ? URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeOf(path) })) : null,
      );
      this.images.set(path, hit);
    }
    return hit;
  }

  close() {
    for (const p of this.images.values()) p.then((u) => u && URL.revokeObjectURL(u));
    this.images.clear();
  }
}

/* ---------- Reading ---------- */

/** A list item that is a name, or a map with a `name`. */
const record = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : { name: x });

function readPlotlines(v: unknown): Plotline[] {
  const out: Plotline[] = [];
  for (const r of (Array.isArray(v) ? v : []).map(record)) {
    const name = isStr(r.name) ? r.name.trim() : '';
    if (!name || out.some((p) => p.name.toLowerCase() === name.toLowerCase())) continue;
    const color = isStr(r.color) && /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : PLOTLINE_COLORS[out.length % PLOTLINE_COLORS.length];
    out.push({ name, color });
  }
  return out;
}

function readBeats(v: unknown): Beat[] {
  const out: Beat[] = [];
  for (const r of (Array.isArray(v) ? v : []).map(record)) {
    const name = isStr(r.name) ? r.name.trim() : '';
    if (!name || out.some((b) => b.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, act: isStr(r.act) ? r.act : '', note: isStr(r.note) ? r.note : '' });
  }
  return out;
}

/** "[[Book/Manuscript/01 Part/02 Name|…]]" → "Manuscript/01 Part/02 Name.md". */
function sectionOf(v: unknown, dir: string): string {
  if (!isStr(v) || !v.trim()) return '';
  const target = unlink(v);
  const rel = target.startsWith(`${dir}/`) ? target.slice(dir.length + 1) : target;
  return /\.md$/i.test(rel) ? rel : `${rel}.md`;
}

function readCard(path: string, data: Record<string, unknown>, body: string, dir: string): Card {
  return {
    path,
    name: nameOf(path),
    beat: isStr(data.beat) ? data.beat.trim() : '',
    plotline: isStr(data.plotline) ? data.plotline.trim() : '',
    order: typeof data.order === 'number' ? data.order : 0,
    characters: strings(data.characters),
    places: strings(data.places),
    plants: strings(data.plants),
    tags: strings(data.tags),
    section: sectionOf(data.section, dir),
    start: dateText(data.start),
    end: dateText(data.end),
    body: body.replace(/^\n+/, '').replace(/\s+$/, ''),
  };
}

/** A date as written in frontmatter: text, a bare year, or a date the YAML parser turned into a Date. */
const dateText = (v: unknown) => (isStr(v) ? v.trim() : typeof v === 'number' ? String(v) : v instanceof Date ? v.toISOString().slice(0, 10) : '');

function readEntity(path: string, kind: EntityKind, scope: Scope, root: string, data: Record<string, unknown>, body: string): Entity {
  const image = isStr(data.image) ? unlink(data.image) : '';
  return {
    kind,
    scope,
    path,
    name: nameOf(path),
    category: isStr(data.category) ? data.category : '',
    image: image && !/^[a-z][a-z0-9+.-]*:/i.test(image) && !image.split('/').includes('..') ? `${root.replace(/\/Planning$/, '')}/${image}` : '',
    tags: strings(data.tags),
    aliases: strings(data.aliases),
    fields: Object.entries(data)
      .filter(([k, v]) => !RESERVED.has(k) && plain(v))
      .map(([key, v]) => ({ key, value: v === null ? '' : String(v) })),
    relationships: kind === 'character' ? readRelationships(data.relationships) : [],
    body: body.replace(/^\n+/, '').replace(/\s+$/, ''),
  };
}

const scalar = (v: unknown) => (isStr(v) ? v.trim() : typeof v === 'number' ? String(v) : '');

function readRelationships(v: unknown): Relationship[] {
  return (Array.isArray(v) ? v : []).map(record).flatMap((r) => {
    const to = isStr(r.to) ? unlink(r.to) : '';
    return to ? [{ to, type: scalar(r.type), from: scalar(r.from), until: scalar(r.until), note: scalar(r.note) }] : [];
  });
}

const BOARD_KINDS = ['plot', 'research', 'elements', 'free'] as const;
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** "[[Book/Planning/Characters/Ada]]" → "Book/Planning/Characters/Ada.md"; a section is relative to the library too. */
const refPath = (v: unknown) => {
  const t = isStr(v) ? unlink(v) : '';
  return t && !/\.[a-z0-9]+$/i.test(t) ? `${t}.md` : t;
};

function readBoard(path: string, data: Record<string, unknown>, body: string): Board {
  const ids = new Set<string>();
  const cards: BoardCard[] = (Array.isArray(data.cards) ? data.cards : []).map(record).flatMap((r, i) => {
    let id = isStr(r.id) && r.id.trim() ? r.id.trim() : `c${i + 1}`;
    while (ids.has(id)) id += '-';
    ids.add(id);
    const kind = r.kind === 'link' || r.kind === 'image' || r.kind === 'ref' ? r.kind : 'text';
    return [{
      id, kind, x: num(r.x, 40 + (i % 5) * 240), y: num(r.y, 40 + Math.floor(i / 5) * 160), w: num(r.w, 200),
      color: isStr(r.color) && /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : CARD_COLORS[0],
      text: scalar(r.text), url: scalar(r.url), image: isStr(r.image) ? unlink(r.image) : '', ref: refPath(r.ref),
    }];
  });
  const links = (Array.isArray(data.links) ? data.links : []).map(record).flatMap((r) =>
    isStr(r.from) && isStr(r.to) && ids.has(r.from) && ids.has(r.to) ? [{ from: r.from, to: r.to, label: scalar(r.label) }] : []);
  const kind = BOARD_KINDS.find((k) => k === data.kind) ?? 'free';
  return { path, name: nameOf(path), kind, cards, links, body: body.replace(/^\n+/, '').replace(/\s+$/, '') };
}

/* ---------- Writing ---------- */

/** A year stays a number in YAML, as someone typing it in Obsidian would write it. */
const yearish = (s: string) => (/^-?\d{1,6}$/.test(s) ? Number(s) : s);

function writeRelationships(doc: YAML.Document, rels: Relationship[]) {
  setField(doc, 'relationships', rels.length ? rels.map((r) => ({
    to: link(r.to),
    ...(r.type ? { type: r.type } : {}),
    ...(r.from ? { from: yearish(r.from) } : {}),
    ...(r.until ? { until: yearish(r.until) } : {}),
    ...(r.note ? { note: r.note } : {}),
  })) : undefined);
}

/** Put the custom fields in the entry's order, among the places they already hold in the note. */
function orderFields(doc: YAML.Document, fields: Entity['fields']) {
  const map = doc.contents;
  if (!YAML.isMap(map)) return;
  const keyOf = (item: (typeof map.items)[number]) => (YAML.isScalar(item.key) ? String(item.key.value) : String(item.key));
  const rank = new Map(fields.map((f, i) => [f.key, i]));
  const slots = map.items.flatMap((item, i) => (rank.has(keyOf(item)) ? [i] : []));
  const sorted = slots.map((i) => map.items[i]).sort((a, b) => rank.get(keyOf(a))! - rank.get(keyOf(b))!);
  slots.forEach((slot, j) => (map.items[slot] = sorted[j]));
}

const list = (doc: YAML.Document, key: string, values: string[]) => setField(doc, key, values.length ? values : undefined);
const text = (body: string) => (body.trim() ? `${body.trim()}\n` : '');

function composeTimeline(plan: Plan, source: Source | undefined): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'timeline' });
  setField(doc, 'plotlines', plan.plotlines.map((p) => ({ name: p.name, color: p.color })));
  setField(doc, 'beats', plan.beats.map((b) => ({ name: b.name, ...(b.act ? { act: b.act } : {}), ...(b.note ? { note: b.note } : {}) })));
  const body = source?.body ?? 'Plotlines and beats of this book’s timeline. Scene cards are in the Scenes folder.\n';
  return stringifyFrontmatter(doc, body);
}

function composeCard(card: Card, source: Source | undefined, dir: string): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'scene' });
  setField(doc, 'beat', card.beat || undefined);
  setField(doc, 'plotline', card.plotline || undefined);
  setField(doc, 'order', card.order);
  list(doc, 'characters', card.characters.map(link));
  list(doc, 'places', card.places.map(link));
  list(doc, 'plants', card.plants.map(link));
  list(doc, 'tags', card.tags);
  setField(doc, 'section', card.section ? link(`${dir}/${card.section.replace(/\.md$/i, '')}`) : undefined);
  // Only when changed in Quire, so a date written another way in Obsidian is left as it is.
  for (const key of ['start', 'end'] as const) if (dateText(doc.toJS()?.[key]) !== card[key]) setField(doc, key, card[key] ? yearish(card[key]) : undefined);
  return stringifyFrontmatter(doc, source && source.body.replace(/^\n+/, '').replace(/\s+$/, '') === card.body ? source.body : text(card.body));
}

function composeEntity(e: Entity, source: Source | undefined, root: string): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: e.kind });
  setField(doc, 'category', e.category || undefined);
  const base = root.replace(/\/Planning$/, '') + '/';
  setField(doc, 'image', e.image.startsWith(base) ? e.image.slice(base.length) : undefined);
  list(doc, 'tags', e.tags);
  list(doc, 'aliases', e.aliases);
  const keep = new Set(e.fields.map((f) => f.key));
  for (const item of doc.contents && YAML.isMap(doc.contents) ? [...doc.contents.items] : []) {
    const key = YAML.isScalar(item.key) ? String(item.key.value) : String(item.key);
    const value = doc.get(key);
    if (!RESERVED.has(key) && !keep.has(key) && plain(YAML.isScalar(value) ? value.value : value)) doc.delete(key);
  }
  for (const f of e.fields) {
    if (!f.key.trim() || RESERVED.has(f.key)) continue;
    const current = doc.get(f.key);
    const was = current === null || current === undefined ? '' : String(current);
    if (was !== f.value || !doc.has(f.key)) doc.set(f.key, f.value === '' ? null : f.value);
  }
  orderFields(doc, e.fields);
  if (e.kind === 'character') writeRelationships(doc, e.relationships);
  return stringifyFrontmatter(doc, source && source.body.replace(/^\n+/, '').replace(/\s+$/, '') === e.body ? source.body : text(e.body));
}

function composeBoard(b: Board, source: Source | undefined): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'board' });
  setField(doc, 'kind', b.kind);
  setField(doc, 'cards', b.cards.length ? b.cards.map((c) => ({
    id: c.id,
    ...(c.kind !== 'text' ? { kind: c.kind } : {}),
    x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w),
    ...(c.color !== CARD_COLORS[0] ? { color: c.color } : {}),
    ...(c.text ? { text: c.text } : {}),
    ...(c.url ? { url: c.url } : {}),
    ...(c.image ? { image: c.image } : {}),
    ...(c.ref ? { ref: link(c.ref.replace(/\.md$/i, '')) } : {}),
  })) : undefined);
  setField(doc, 'links', b.links.length ? b.links.map((l) => ({ from: l.from, to: l.to, ...(l.label ? { label: l.label } : {}) })) : undefined);
  const body = source && source.body.replace(/^\n+/, '').replace(/\s+$/, '') === b.body ? source.body : b.body.trim() ? `${b.body.trim()}\n` : 'A board of cards and arrows. Open it in Quire to see it laid out.\n';
  return stringifyFrontmatter(doc, body);
}

/* ---------- Progress, stash and to-dos ---------- */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function readProgress(data: Record<string, unknown>): Progress {
  const days: Record<string, number> = {};
  const raw = data.days && typeof data.days === 'object' ? (data.days as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(raw)) if (DATE.test(k) && typeof v === 'number') days[k] = v;
  return { baseline: num(data.baseline, 0), days };
}

function composeProgress(p: Progress | null, source: Source | undefined): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'progress' });
  setField(doc, 'baseline', p?.baseline ?? 0);
  setField(doc, 'days', p ? Object.fromEntries(Object.entries(p.days).sort(([a], [b]) => a.localeCompare(b))) : {});
  return stringifyFrontmatter(doc, source?.body ?? 'Words in the book at the end of each day of writing. Quire keeps this up to date.\n');
}

/** "## 2026-12-18 · From Chapter 3" headings, each followed by the passage. */
function readStash(body: string): StashItem[] {
  const out: StashItem[] = [];
  for (const part of body.split(/^## /m).slice(1)) {
    const nl = part.indexOf('\n');
    const head = (nl < 0 ? part : part.slice(0, nl)).trim();
    const m = /^(\d{4}-\d{2}-\d{2})(?:\s*·\s*(?:From\s+)?(.*))?$/.exec(head);
    out.push({ date: m?.[1] ?? '', from: m?.[2]?.trim() ?? (m ? '' : head), text: (nl < 0 ? '' : part.slice(nl + 1)).trim() });
  }
  return out;
}

function composeStash(items: StashItem[], source: Source | undefined): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'stash' });
  const intro = 'Passages cut from the book but kept for later. Newest first.\n';
  const body = items.map((i) => `## ${i.date || 'Undated'}${i.from ? ` · From ${i.from}` : ''}\n\n${i.text.trim()}\n`).join('\n');
  return stringifyFrontmatter(doc, `${intro}\n${body}`);
}

/** Obsidian task lines: "- [ ] Draft chapter 4 📅 2026-12-20". */
function readTodos(body: string): Todo[] {
  return body.split('\n').flatMap((line) => {
    const m = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (!m) return [];
    const due = /\s*📅\s*(\d{4}-\d{2}-\d{2})/.exec(m[2]);
    return [{ done: m[1] !== ' ', due: due?.[1] ?? '', text: m[2].replace(/\s*📅\s*\d{4}-\d{2}-\d{2}/, '').trim() }];
  });
}

function composeTodos(todos: Todo[], source: Source | undefined): string {
  const doc = source ? source.doc.clone() : new YAML.Document({ type: 'todo' });
  const lines = todos.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text.replace(/\n/g, ' ').trim()}${t.due ? ` 📅 ${t.due}` : ''}`);
  return stringifyFrontmatter(doc, `${lines.join('\n')}\n`);
}

import { sameName, type Entity, type Plan, type Relationship } from './plan';

/*
 * Relationships between characters. Each is kept once, in one character's note, and read
 * from the other side through its inverse: if Bob is Ada's Parent, Ada is Bob's Child.
 * Family types also say how many generations up the other character is, which lays out
 * the family tree.
 */

interface RelationType {
  label: string;
  inverse: string;
  /** Generations the other character is above this one; null for ties that are not family. */
  up: number | null;
}

const pair = (label: string, inverse: string, up: number | null): RelationType[] =>
  label === inverse ? [{ label, inverse, up }] : [{ label, inverse, up }, { label: inverse, inverse: label, up: up === null ? null : -up }];

export const RELATION_TYPES: RelationType[] = [
  ...pair('Parent', 'Child', 1),
  ...pair('Spouse', 'Spouse', 0),
  ...pair('Former spouse', 'Former spouse', 0),
  ...pair('Partner', 'Partner', 0),
  ...pair('Sibling', 'Sibling', 0),
  ...pair('Half-sibling', 'Half-sibling', 0),
  ...pair('Grandparent', 'Grandchild', 2),
  ...pair('Great-grandparent', 'Great-grandchild', 3),
  ...pair('2nd great-grandparent', '2nd great-grandchild', 4),
  ...pair('3rd great-grandparent', '3rd great-grandchild', 5),
  ...pair('4th great-grandparent', '4th great-grandchild', 6),
  ...pair('5th great-grandparent', '5th great-grandchild', 7),
  ...pair('Aunt or uncle', 'Niece or nephew', 1),
  ...pair('Great-aunt or uncle', 'Great-niece or nephew', 2),
  ...pair('2nd great-aunt or uncle', '2nd great-niece or nephew', 3),
  ...pair('Cousin', 'Cousin', 0),
  ...pair('Adoptive parent', 'Adopted child', 1),
  ...pair('Step-parent', 'Stepchild', 1),
  ...pair('Guardian', 'Ward', 1),
  ...pair('In-law', 'In-law', null),
  ...pair('Friend', 'Friend', null),
  ...pair('Lover', 'Lover', null),
  ...pair('Ally', 'Ally', null),
  ...pair('Rival', 'Rival', null),
  ...pair('Enemy', 'Enemy', null),
  ...pair('Mentor', 'Student', null),
  ...pair('Employer', 'Employee', null),
  ...pair('Colleague', 'Colleague', null),
];

const typeOf = (label: string) => RELATION_TYPES.find((t) => sameName(t.label, label));
/** The same tie seen from the other side. A type Quire doesn't know reads the same both ways. */
export const inverseOf = (label: string) => typeOf(label)?.inverse ?? label;
export const isFamily = (label: string) => typeOf(label)?.up != null;

/** One relationship as one character sees it. */
export interface RelationView {
  /** The character whose note keeps it, and its index there. */
  owner: string;
  index: number;
  /** The other character. */
  other: string;
  /** What the other character is to this one. */
  type: string;
  from: string;
  until: string;
  note: string;
}

const characters = (plan: Plan) => plan.entities.filter((e) => e.kind === 'character');

/** Every relationship of a character, its own and those kept by others. */
export function relationsOf(plan: Plan, entity: Entity): RelationView[] {
  const out: RelationView[] = entity.relationships.map((r, index) => ({ owner: entity.path, index, other: r.to, ...pick(r) }));
  for (const e of characters(plan)) {
    if (e === entity) continue;
    e.relationships.forEach((r, index) => {
      if (sameName(r.to, entity.name)) out.push({ owner: e.path, index, other: e.name, ...pick(r), type: inverseOf(r.type) });
    });
  }
  return out;
}

const pick = ({ type, from, until, note }: Relationship) => ({ type, from, until, note });

/** Change a relationship as `view` shows it: the type is turned round for one kept by the other character. */
export function updateRelation(plan: Plan, view: RelationView, patch: Partial<Omit<RelationView, 'owner' | 'index' | 'other'>>): Plan {
  return editOwner(plan, view, (rels) => {
    const r = rels[view.index];
    const own = sameName(r.to, view.other);
    const next = { ...r, ...patch, ...(patch.type !== undefined ? { type: own ? patch.type : inverseOf(patch.type) } : {}) };
    return rels.map((x, i) => (i === view.index ? next : x));
  });
}

export function removeRelation(plan: Plan, view: RelationView): Plan {
  return editOwner(plan, view, (rels) => rels.filter((_r, i) => i !== view.index));
}

function editOwner(plan: Plan, view: RelationView, fn: (rels: Relationship[]) => Relationship[]): Plan {
  return { ...plan, entities: plan.entities.map((e) => (e.path === view.owner && e.relationships[view.index] ? { ...e, relationships: fn(e.relationships) } : e)) };
}

/** The year in a date as written ("c. 1920", "1920-05-01", "12 March 1890", "-44"), or null. */
export function yearOf(text: string): number | null {
  // A year of three or four digits wins over a day or month ("12 March 1890", "03/12/1890").
  const m = /(?<!\d)-?\d{3,4}(?!\d)/.exec(text) ?? /-?\d+/.exec(text);
  return m ? Number(m[0]) : null;
}

/** Whether a tie held in `year`: one without dates always does. */
export function activeIn(r: { from: string; until: string }, year: number | null): boolean {
  if (year === null) return true;
  const from = yearOf(r.from);
  const until = yearOf(r.until);
  return (from === null || from <= year) && (until === null || until >= year);
}

/** The fields a character's life is kept in; the first name is the one Quire adds. */
export const BORN_FIELDS = ['Born', 'Birth'];
export const DIED_FIELDS = ['Died', 'Death'];
/** A Died field that says the character is still alive. */
export const isLiving = (died: string) => /^(present|alive|living)$/i.test(died.trim());

/** A character's lifespan from fields named Born and Died (or Birth, Death), if there are any. */
export function lifespan(e: Entity): { born: number | null; died: number | null; living: boolean } {
  const field = (names: string[]) => e.fields.find((f) => names.some((n) => sameName(f.key, n)))?.value ?? '';
  return { born: yearOf(field(BORN_FIELDS)), died: yearOf(field(DIED_FIELDS)), living: isLiving(field(DIED_FIELDS)) };
}

export const aliveIn = (e: Entity, year: number | null) => {
  if (year === null) return true;
  const { born, died } = lifespan(e);
  return (born === null || born <= year) && (died === null || died >= year);
};

/* ---------- The map ---------- */

export interface MapEdge {
  /** Upper (or left) and lower character paths: for family ties the upper is the older generation. */
  a: string;
  b: string;
  /** What `a` is to `b`. */
  type: string;
  family: boolean;
  /** Generations between them (b below a); 0 for the same generation or a tie that is not family. */
  gap: number;
  from: string;
  until: string;
  note: string;
}

export interface MapLayout {
  nodes: { entity: Entity; gen: number; slot: number }[];
  edges: MapEdge[];
  /** Characters with no relationship, left off the map. */
  loose: Entity[];
}

/**
 * Lay the characters out as a family tree: older generations above younger, spouses and
 * siblings side by side, each group of related characters apart from the others. Ties that
 * are not family keep a character beside the one it is tied to.
 */
export function relationMap(plan: Plan): MapLayout {
  const people = characters(plan);
  const byName = (name: string) => people.find((e) => sameName(e.name, name));
  const edges: MapEdge[] = [];
  for (const e of people) {
    for (const r of e.relationships) {
      const other = byName(r.to);
      if (!other || other === e) continue;
      const up = typeOf(r.type)?.up ?? null;
      // r: other is `type` of e. Put the older generation first.
      const flip = up !== null && up < 0;
      const [x, y, type] = flip ? [e.path, other.path, inverseOf(r.type)] : [other.path, e.path, r.type];
      if (edges.some((d) => d.a === x && d.b === y && sameName(d.type, type))) continue; // kept in both notes
      edges.push({
        a: flip ? e.path : other.path,
        b: flip ? other.path : e.path,
        type: flip ? inverseOf(r.type) : r.type,
        family: up !== null,
        gap: up === null ? 0 : Math.abs(up),
        from: r.from, until: r.until, note: r.note,
      });
    }
  }
  const linked = new Set(edges.flatMap((x) => [x.a, x.b]));
  const nodes = people.filter((e) => linked.has(e.path));
  const neighbours = new Map<string, { path: string; gap: number; family: boolean }[]>(nodes.map((e) => [e.path, []]));
  for (const x of edges) {
    neighbours.get(x.a)!.push({ path: x.b, gap: x.gap, family: x.family });
    neighbours.get(x.b)!.push({ path: x.a, gap: -x.gap, family: x.family });
  }

  // Generations: walk family ties first, then let ties that are not family pull a character into its neighbour's row.
  const gen = new Map<string, number>();
  const group = new Map<string, number>();
  let groups = 0;
  for (const start of nodes) {
    if (group.has(start.path)) continue;
    const g = groups++;
    const members: string[] = [];
    const visit = (from: string, family: boolean) => {
      const queue = [from];
      while (queue.length) {
        const p = queue.shift()!;
        for (const n of neighbours.get(p)!) {
          if (n.family !== family || gen.has(n.path)) continue;
          gen.set(n.path, gen.get(p)! + n.gap);
          group.set(n.path, g);
          members.push(n.path);
          queue.push(n.path);
        }
      }
    };
    gen.set(start.path, 0);
    group.set(start.path, g);
    members.push(start.path);
    for (let i = 0; i < members.length; i++) visit(members[i], true);
    for (let i = 0; i < members.length; i++) {
      visit(members[i], false);
      for (let j = i; j < members.length; j++) visit(members[j], true);
    }
    const top = Math.min(...members.map((p) => gen.get(p)!));
    for (const p of members) gen.set(p, gen.get(p)! - top);
  }

  // Order each row: groups left to right, and within a group by where a character's relations sit.
  const order = new Map(nodes.map((e, i) => [e.path, i]));
  for (let pass = 0; pass < 6; pass++) {
    const centre = (p: string) => {
      const ns = neighbours.get(p)!;
      return ns.length ? ns.reduce((sum, n) => sum + order.get(n.path)!, 0) / ns.length : order.get(p)!;
    };
    const ranked = [...nodes].sort((x, y) => group.get(x.path)! - group.get(y.path)! || centre(x.path) - centre(y.path));
    ranked.forEach((e, i) => order.set(e.path, i));
  }
  const slots = new Map<string, number>();
  let left = 0;
  for (let g = 0; g < groups; g++) {
    const members = nodes.filter((e) => group.get(e.path) === g).sort((x, y) => order.get(x.path)! - order.get(y.path)!);
    const rows = new Map<number, string[]>();
    for (const e of members) rows.set(gen.get(e.path)!, [...(rows.get(gen.get(e.path)!) ?? []), e.path]);
    const width = Math.max(...[...rows.values()].map((r) => r.length));
    for (const row of rows.values()) row.forEach((p, i) => slots.set(p, left + (width - row.length) / 2 + i));
    left += width + 0.5;
  }

  return {
    nodes: nodes.map((entity) => ({ entity, gen: gen.get(entity.path)!, slot: slots.get(entity.path)! })),
    edges,
    loose: people.filter((e) => !linked.has(e.path)),
  };
}

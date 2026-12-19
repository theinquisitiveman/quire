import { describe, expect, it } from 'vitest';
import { moveField, removeEntity, renameItem } from './plan';
import { PlanSession } from './planfs';
import { activeIn, aliveIn, relationMap, relationsOf, removeRelation, updateRelation } from './relations';
import { memFolder } from './testFolder';

const C = 'B/Planning/Characters';

function seed() {
  const folder = memFolder();
  folder.files.set(`${C}/Ada.md`, '---\ntype: character\nRole: Captain\nAge: 34\nBorn: 1890\nrelationships:\n  - to: "[[Bob]]"\n    type: Parent\n  - to: "[[Cy]]"\n    type: Spouse\n    from: 1912\n    until: 1930\n---\n\nThe captain.\n');
  folder.files.set(`${C}/Bob.md`, '---\ntype: character\nAge: 60\nRole: Keeper\nDied: 1925\n---\n\nHer father.\n');
  folder.files.set(`${C}/Cy.md`, '---\ntype: character\n---\n');
  folder.files.set(`${C}/Dee.md`, '---\ntype: character\nrelationships:\n  - to: "[[Ada]]"\n    type: Parent\n  - to: "[[Eve]]"\n    type: Rival\n---\n');
  folder.files.set(`${C}/Eve.md`, '---\ntype: character\n---\n');
  folder.files.set(`${C}/Fay.md`, '---\ntype: character\n---\n');
  return folder;
}

describe('relationships', () => {
  it('reads them from the notes and shows each from both sides', async () => {
    const plan = await new PlanSession(seed(), 'B').load('');
    const ada = plan.entities.find((e) => e.name === 'Ada')!;
    expect(ada.relationships).toEqual([
      { to: 'Bob', type: 'Parent', from: '', until: '', note: '' },
      { to: 'Cy', type: 'Spouse', from: '1912', until: '1930', note: '' },
    ]);
    expect(ada.fields.map((f) => f.key)).toEqual(['Role', 'Age', 'Born']);
    const bob = plan.entities.find((e) => e.name === 'Bob')!;
    expect(relationsOf(plan, bob).map((v) => [v.other, v.type])).toEqual([['Ada', 'Child']]);
    expect(relationsOf(plan, ada).map((v) => [v.other, v.type])).toEqual([['Bob', 'Parent'], ['Cy', 'Spouse'], ['Dee', 'Child']]);

    // Editing from the other side turns the type round in the owner's note.
    const fromBob = relationsOf(plan, bob)[0];
    const edited = updateRelation(plan, fromBob, { type: 'Step-parent' }); // Ada is Bob's step-parent…
    expect(edited.entities.find((e) => e.name === 'Ada')!.relationships[0].type).toBe('Stepchild'); // …so Bob is Ada's stepchild
    expect(removeRelation(plan, fromBob).entities.find((e) => e.name === 'Ada')!.relationships).toHaveLength(1);
  });

  it('follows renames and deletes, and writes only the edited notes', async () => {
    const folder = seed();
    const before = new Map(folder.files);
    const s = new PlanSession(folder, 'B');
    const plan = await s.load('');
    const bob = plan.entities.find((e) => e.name === 'Bob')!;
    const renamed = renameItem(plan, bob.path, 'Robert');
    await s.save(renamed);
    expect(folder.files.get(`${C}/Ada.md`)).toContain('to: "[[Robert]]"');
    expect(folder.files.get(`${C}/Ada.md`)).toContain('from: 1912\n    until: 1930'); // years stay numbers
    for (const name of ['Cy', 'Dee', 'Eve', 'Fay']) expect(folder.files.get(`${C}/${name}.md`)).toBe(before.get(`${C}/${name}.md`));

    const ada = renamed.entities.find((e) => e.name === 'Ada')!;
    const gone = removeEntity(renamed, ada.path);
    expect(gone.entities.find((e) => e.name === 'Dee')!.relationships.map((r) => r.to)).toEqual(['Eve']);
  });

  it('reorders fields across every character, in the notes too', async () => {
    const folder = seed();
    const s = new PlanSession(folder, 'B');
    const plan = await s.load('');
    const ada = plan.entities.find((e) => e.name === 'Ada')!;
    const next = moveField(plan, ada.path, 1, 0); // Age above Role
    expect(next.entities.find((e) => e.name === 'Ada')!.fields.map((f) => f.key)).toEqual(['Age', 'Role', 'Born']);
    expect(next.entities.find((e) => e.name === 'Bob')!.fields.map((f) => f.key)).toEqual(['Age', 'Role', 'Died']); // already in that order
    const back = moveField(next, ada.path, 0, 1); // Role above Age, everywhere
    expect(back.entities.find((e) => e.name === 'Bob')!.fields.map((f) => f.key)).toEqual(['Role', 'Age', 'Died']);
    await s.save(back);
    expect(folder.files.get(`${C}/Bob.md`)).toBe('---\ntype: character\nRole: Keeper\nAge: 60\nDied: 1925\n---\n\nHer father.\n');
    expect(folder.files.get(`${C}/Ada.md`)).toBe(seed().files.get(`${C}/Ada.md`)); // unchanged: already in that order
  });

  it('lays out generations, and filters by year', async () => {
    const plan = await new PlanSession(seed(), 'B').load('');
    const map = relationMap(plan);
    const gen = Object.fromEntries(map.nodes.map((n) => [n.entity.name, n.gen]));
    expect(gen).toEqual({ Bob: 0, Ada: 1, Cy: 1, Dee: 2, Eve: 2 }); // Bob → Ada → Dee; spouse and rival share a row
    expect(map.loose.map((e) => e.name)).toEqual(['Fay']);
    const parent = map.edges.find((x) => x.type === 'Parent' && x.gap === 1 && x.b.endsWith('Ada.md'));
    expect(parent).toBeTruthy();
    expect(activeIn({ from: '1912', until: '1930' }, 1920)).toBe(true);
    expect(activeIn({ from: 'c. 1912', until: '' }, 1900)).toBe(false);
    const bob = plan.entities.find((e) => e.name === 'Bob')!;
    expect(aliveIn(bob, 1926)).toBe(false);
    expect(aliveIn(bob, null)).toBe(true);
  });
});

describe('long family lines', () => {
  it('reads years from dates as written, and lays out seven generations', async () => {
    const { yearOf, relationMap } = await import('./relations');
    expect(yearOf('12 March 1890')).toBe(1890);
    expect(yearOf('03/12/1890')).toBe(1890);
    expect(yearOf('c. 1920')).toBe(1920);
    expect(yearOf('-44')).toBe(-44);
    const { emptyPlan } = await import('./plan');
    const person = (name: string, rel?: [string, string]) => ({
      kind: 'character' as const, scope: 'book' as const, path: `P/${name}.md`, name, category: '', image: '', tags: [], aliases: [], fields: [],
      relationships: rel ? [{ to: rel[0], type: rel[1], from: '', until: '', note: '' }] : [], body: '',
    });
    const names = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'];
    const plan = { ...emptyPlan(), entities: [...names.map((n, i) => person(n, i ? [names[i - 1], 'Parent'] : undefined)), person('X', ['G1', '5th great-grandparent'])] };
    const gens = Object.fromEntries(relationMap(plan).nodes.map((n) => [n.entity.name, n.gen]));
    expect(gens).toEqual({ G1: 0, G2: 1, G3: 2, G4: 3, G5: 4, G6: 5, G7: 6, X: 7 });
  });
});

describe('shared fields', () => {
  it('adds a field to every entry of the kind, and only to those lacking it', async () => {
    const { addFieldsToKind, kindFields, emptyPlan } = await import('./plan');
    const e = (name: string, kind: 'character' | 'place', fields: string[]) => ({
      kind, scope: 'book' as const, path: `P/${name}.md`, name, category: '', image: '', tags: [], aliases: [],
      fields: fields.map((key) => ({ key, value: key === 'Born' ? '1890' : '' })), relationships: [], body: '',
    });
    const plan = { ...emptyPlan(), entities: [e('A', 'character', ['Born']), e('B', 'character', []), e('Here', 'place', [])] };
    const next = addFieldsToKind(plan, 'character', ['Born', 'Died']);
    expect(next.entities.map((x) => x.fields.map((f) => `${f.key}=${f.value}`))).toEqual([['Born=1890', 'Died='], ['Born=', 'Died='], []]);
    expect(kindFields(next, 'character')).toEqual(['Born', 'Died']);
  });
});

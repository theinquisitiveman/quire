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

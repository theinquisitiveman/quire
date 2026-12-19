import { describe, expect, it } from 'vitest';
import { History } from './history';
import { planFromManuscript, renameItem } from './plan';
import { BookSession } from './bookfs';
import { PlanSession } from './planfs';
import { memFolder } from './testFolder';

describe('history', () => {
  it('steps back and forward, merging quick runs of changes into one step', () => {
    const h = new History<string>(1000);
    expect(h.canUndo).toBe(false);
    h.record('a', 0); // a → ab
    h.record('ab', 100); // ab → abc, typed straight after: same step
    h.record('abc', 5000); // abc → x, later: its own step
    h.record('abc', 5000); // the same change recorded twice is one step
    expect(h.undo('x')).toBe('abc');
    expect(h.undo('abc')).toBe('a');
    expect(h.undo('a')).toBeUndefined();
    expect(h.redo('a')).toBe('abc');
    expect(h.redo('abc')).toBe('x');
    expect(h.canRedo).toBe(false);
    h.undo('x');
    h.record('abc', 9000); // a new change drops what could be redone
    expect(h.canRedo).toBe(false);
    h.clear();
    expect(h.canUndo).toBe(false);
  });

  it('undoing on disk restores the notes as they were', async () => {
    const folder = memFolder();
    const f = (path: string, text: string) => folder.files.set(path, text);
    f('B/B.md', '---\ntype: book\ntitle: B\n---\n\n## Contents\n\n- [[B/Manuscript/01 One|One]]\n');
    f('B/Manuscript/01 One.md', '---\ntype: chapter\n---\n\n# One\n\nText.\n');
    f('B/Planning/Characters/Ada.md', '---\ntype: character\nRole: Captain\n---\n\nThe captain.\n');
    const before = new Map(folder.files);
    const book = (await new BookSession(folder, 'B').load()).book;
    const s = new PlanSession(folder, 'B');
    const original = await s.load('');

    const h = new History<typeof original>(0);
    h.record(original, 1);
    let plan = planFromManuscript(original, book, 'B/Planning/Scenes');
    h.record(plan, 2);
    plan = renameItem(plan, original.entities[0].path, 'Ada Byron');
    await s.save(plan);
    expect(folder.files.has('B/Planning/Characters/Ada.md')).toBe(false);

    plan = h.undo(plan)!;
    plan = h.undo(plan)!;
    expect(plan).toBe(original);
    await s.save(plan);
    const left = [...folder.files.keys()].filter((p) => !before.has(p));
    expect(left).toEqual([]);
    for (const [p, t] of before) expect(folder.files.get(p)).toBe(t);
  });
});

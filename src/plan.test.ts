import { describe, expect, it } from 'vitest';
import { BookSession } from './bookfs';
import { cellCards, emptyFilter, emptyPlan, matchesFilter, moveCard, planFromManuscript, renameItem, renameLane, unplacedCards, type Plan } from './plan';
import { PlanSession } from './planfs';
import { STRUCTURES } from './structures';
import { memFolder } from './testFolder';

const B = 'Harbour';

function seed() {
  const folder = memFolder();
  const f = (path: string, text: string) => folder.files.set(path, text);
  f(`${B}/${B}.md`, `---\ntype: book\ntitle: Harbour\nseries: "Coast"\n---\n\n## Contents\n\n- [[${B}/Manuscript/01 One|One]]\n- [[${B}/Manuscript/02 Two|Two]]\n`);
  f(`${B}/Manuscript/01 One.md`, '---\ntype: chapter\n---\n\n# One\n\nText one.\n');
  f(`${B}/Manuscript/02 Two.md`, '---\ntype: chapter\n---\n\n# Two\n\nText two.\n');
  f(`${B}/Planning/Timeline.md`, `---\ntype: timeline\nplotlines:\n  - name: Main\n    color: "#c0573a"\n  - Romance\nbeats:\n  - name: Hook\n    act: Act I\n  - name: Climax\n    act: Act II\n---\n\nMy own notes.\n`);
  f(`${B}/Planning/Scenes/Storm.md`, `---\ntype: scene\nbeat: Hook\nplotline: Main\norder: 1\ncharacters:\n  - "[[Ada]]"\nplaces: [Pier]\ntags: [weather]\nsection: "[[${B}/Manuscript/01 One]]"\n---\n\nA storm hits.\n`);
  f(`${B}/Planning/Scenes/Kiss.md`, `---\ntype: scene\nbeat: Climax\nplotline: Romance\norder: 1\n---\n\nThey kiss.\n`);
  f(`${B}/Planning/Characters/Ada.md`, `---\ntype: character\ncategory: Main\nAge: 34\nGoal:\nfriends: [x, y]\n---\n\nThe captain.\n`);
  f(`Coast Series Bible/Places/Pier.md`, `---\ntype: place\nimage: images/pier.png\n---\n\nOld pier.\n`);
  f(`${B}/Planning/Characters/Ada (conflict 2026-01-01 10.00).md`, 'old');
  return folder;
}

describe('plan notes', () => {
  it('loads the timeline, cards and the book and series bible', async () => {
    const s = new PlanSession(seed(), B);
    const plan = await s.load('Coast');
    expect(plan.plotlines).toEqual([{ name: 'Main', color: '#c0573a' }, { name: 'Romance', color: expect.any(String) }]);
    expect(plan.beats.map((b) => [b.name, b.act])).toEqual([['Hook', 'Act I'], ['Climax', 'Act II']]);
    const storm = plan.cards.find((c) => c.name === 'Storm')!;
    expect(storm).toMatchObject({ beat: 'Hook', plotline: 'Main', characters: ['Ada'], places: ['Pier'], tags: ['weather'], section: 'Manuscript/01 One.md', body: 'A storm hits.' });
    expect(plan.entities.map((e) => [e.name, e.kind, e.scope])).toEqual([['Ada', 'character', 'book'], ['Pier', 'place', 'series']]);
    const ada = plan.entities[0];
    expect(ada.fields).toEqual([{ key: 'Age', value: '34' }, { key: 'Goal', value: '' }]);
    expect(plan.entities[1].image).toBe('Coast Series Bible/images/pier.png');
  });

  it('writes nothing when nothing changed, and only what changed otherwise', async () => {
    const folder = seed();
    const before = new Map(folder.files);
    const s = new PlanSession(folder, B);
    const plan = await s.load('Coast');
    await s.save(plan);
    expect(folder.files).toEqual(before);

    const ada = plan.entities[0];
    const edited: Plan = { ...plan, entities: plan.entities.map((e) => (e === ada ? { ...e, fields: [...e.fields, { key: 'Flaw', value: 'Pride' }], body: 'The old captain.' } : e)) };
    await s.save(edited);
    const text = folder.files.get(`${B}/Planning/Characters/Ada.md`);
    expect(text).toBe('---\ntype: character\ncategory: Main\nAge: 34\nGoal:\nfriends: [ x, y ]\nFlaw: Pride\n---\n\nThe old captain.\n');
    for (const [p, t] of before) if (!p.includes('Ada.md')) expect(folder.files.get(p)).toBe(t);
  });

  it('keeps the timeline note’s own text when beats change', async () => {
    const folder = seed();
    const s = new PlanSession(folder, B);
    const plan = await s.load('Coast');
    await s.save(renameLane(plan, 'beat', 'Hook', 'Opening'));
    const timeline = folder.files.get(`${B}/Planning/Timeline.md`) as string;
    expect(timeline).toContain('name: Opening');
    expect(timeline.endsWith('My own notes.\n')).toBe(true);
    expect(folder.files.get(`${B}/Planning/Scenes/Storm.md`)).toContain('beat: Opening');
  });

  it('renames a character note and the cards that mention it', async () => {
    const folder = seed();
    const s = new PlanSession(folder, B);
    const plan = await s.load('Coast');
    await s.save(renameItem(plan, `${B}/Planning/Characters/Ada.md`, 'Ada Lovelace'));
    expect(folder.files.has(`${B}/Planning/Characters/Ada.md`)).toBe(false);
    expect(folder.files.get(`${B}/Planning/Characters/Ada Lovelace.md`)).toContain('The captain.');
    expect(folder.files.get(`${B}/Planning/Scenes/Storm.md`)).toContain('"[[Ada Lovelace]]"');
  });

  it('keeps an outside edit as a conflict copy, and notices new notes', async () => {
    const folder = seed();
    const s = new PlanSession(folder, B);
    const plan = await s.load('Coast');
    expect(await s.changedOutside()).toBe(false);
    folder.files.set(`${B}/Planning/Scenes/Kiss.md`, 'changed in Obsidian');
    expect(await s.changedOutside()).toBe(true);
    const r = await s.save({ ...plan, cards: plan.cards.map((c) => (c.name === 'Kiss' ? { ...c, body: 'Mine' } : c)) });
    expect(r.conflicts).toHaveLength(1);
    expect(folder.files.get(r.conflicts[0])).toBe('changed in Obsidian');
    await s.load('Coast');
    folder.files.set(`${B}/Planning/Places/Harbour.md`, '# new');
    expect(await s.changedOutside()).toBe(true);
  });

  it('creates the timeline note only once there is something to keep', async () => {
    const folder = memFolder();
    const s = new PlanSession(folder, 'New');
    const plan = await s.load('');
    await s.save(plan);
    expect(folder.files.size).toBe(0);
    await s.save({ ...plan, plotlines: [{ name: 'Main', color: '#000' }], beats: STRUCTURES[0].beats });
    expect(folder.files.get('New/Planning/Timeline.md')).toMatch(/^---\ntype: timeline\nplotlines:/);
  });
});

describe('timeline editing', () => {
  it('moves cards between cells and orders them, with filters and unplaced cards', async () => {
    const plan = await new PlanSession(seed(), B).load('Coast');
    let p = moveCard(plan, `${B}/Planning/Scenes/Kiss.md`, 'Hook', 'Main', `${B}/Planning/Scenes/Storm.md`);
    expect(cellCards(p, 0, 0).map((c) => c.name)).toEqual(['Kiss', 'Storm']);
    p = renameLane(p, 'plotline', 'Main', 'Romance');
    expect(p.plotlines.map((l) => l.name)).toEqual(['Romance 2', 'Romance']); // names stay unique
    p = { ...p, beats: p.beats.filter((b) => b.name !== 'Hook') };
    expect(unplacedCards(p).map((c) => c.name)).toEqual(['Kiss', 'Storm']);
    const storm = plan.cards.find((c) => c.name === 'Storm')!;
    expect(matchesFilter(storm, { ...emptyFilter(), characters: ['ada'] })).toBe(true);
    expect(matchesFilter(storm, { ...emptyFilter(), characters: ['Ada'], tags: ['love'] })).toBe(false);
  });

  it('builds beats and linked cards from the manuscript', async () => {
    const folder = seed();
    const session = new BookSession(folder, B);
    const { book } = await session.load();
    expect(book.series).toBe('Coast');
    const plan = await new PlanSession(folder, B).load('Coast');
    const p = planFromManuscript(plan, book, `${B}/Planning/Scenes`);
    // Chapter one already has a card; chapter two gets a beat and a card.
    expect(p.beats.map((b) => b.name)).toEqual(['Hook', 'Climax', 'Two']);
    expect(p.cards.find((c) => c.section === 'Manuscript/02 Two.md')).toMatchObject({ name: 'Two', beat: 'Two', plotline: 'Main' });
    // Sections with the same title get separate notes.
    const twice = planFromManuscript(emptyPlan(), { ...book, chapters: book.chapters.map((c) => ({ ...c, title: 'Same' })) }, `${B}/Planning/Scenes`);
    expect(twice.cards.map((c) => c.name)).toEqual(['Same', 'Same 2']);
    expect(twice.beats.map((b) => b.name)).toEqual(['Same', 'Same 2']);
  });
});

describe('Word export', () => {
  it('writes the manuscript with headings, marks and footnotes, and the plan with its bible', async () => {
    const { default: JSZip } = await import('jszip');
    const { manuscriptDocx, planDocx } = await import('./docx');
    const folder = seed();
    folder.files.set(`${B}/Manuscript/02 Two.md`, '---\ntype: chapter\n---\n\n# 🟡 Two\n\nSome *slanted* text.[^1]\n\n- a list item\n\n[^1]: A note.\n');
    const { book } = await new BookSession(folder, B).load();
    const xml = async (blob: Blob, file: string) => (await JSZip.loadAsync(await blob.arrayBuffer())).file(file)!.async('string');
    const doc = await xml(await manuscriptDocx(book, async () => null), 'word/document.xml');
    expect(doc).toContain('Chapter 2'.toUpperCase());
    expect(doc).toContain('>Two<');
    expect(doc).not.toContain('🟡');
    expect(doc).toMatch(/<w:i\/>.*slanted/);
    expect(doc).toContain('a list item');
    expect(await xml(await manuscriptDocx(book, async () => null), 'word/footnotes.xml')).toContain('A note.');

    const plan = await new PlanSession(folder, B).load('Coast');
    const planXml = await xml(await planDocx(book, plan), 'word/document.xml');
    for (const text of ['Act I', 'Hook', 'Storm', 'A storm hits.', 'Characters', 'Ada', 'The captain.', 'Pier']) expect(planXml).toContain(text);
  });
});

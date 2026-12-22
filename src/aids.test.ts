import { describe, expect, it } from 'vitest';
import { htmlToMarkdown, markdownToHtml } from './markdown';
import { dailyWords } from './plan';
import { PlanSession } from './planfs';
import { memFolder } from './testFolder';
import { dailyVersion, diffParagraphs, listVersions, readVersion } from './versions';
import type { Book } from './model';

describe('writing aids', () => {
  it('keeps comments as Obsidian highlights with hidden comments, joined across italics', () => {
    const md = 'She ==opened the *door*==%%too abrupt?%% slowly. A ==highlight== stays.\n';
    const html = markdownToHtml(md);
    expect(html).toContain('data-comment="too abrupt?"');
    expect(htmlToMarkdown(html)).toBe(md);
  });

  it('saves progress, the stash and to-dos as notes and reads them back', async () => {
    const folder = memFolder();
    const s = new PlanSession(folder, 'B');
    const plan = await s.load('');
    await s.save({
      ...plan,
      progress: { baseline: 100, days: { '2026-12-17': 400, '2026-12-18': 1000 } },
      stash: [{ text: 'A cut line.\n\nAnd another.', from: 'Chapter 3', date: '2026-12-18' }],
      todos: [{ text: 'Rewrite the opening', due: '2026-12-20', done: false }, { text: 'Name the dog', due: '', done: true }],
    });
    expect(folder.files.get('B/Planning/To-do.md')).toContain('- [ ] Rewrite the opening 📅 2026-12-20\n- [x] Name the dog\n');
    const back = await new PlanSession(folder, 'B').load('');
    expect(back.stash).toEqual([{ text: 'A cut line.\n\nAnd another.', from: 'Chapter 3', date: '2026-12-18' }]);
    expect(back.todos).toHaveLength(2);
    expect(dailyWords(back.progress!)).toEqual([{ date: '2026-12-17', words: 300 }, { date: '2026-12-18', words: 600 }]);
  });

  it('keeps a version a day, and compares paragraphs', async () => {
    const folder = memFolder();
    const book = { dir: 'B', chapters: [{ id: 'Manuscript/01 A.md', type: 'chapter', title: 'A', subtitle: '', matter: 'body', html: '<p>One.</p><p>Two.</p>' }] } as unknown as Book;
    expect(await dailyVersion(folder, book, new Date('2026-12-18T09:00:00Z'))).toBe(true);
    expect(await dailyVersion(folder, book, new Date('2026-12-18T15:00:00Z'))).toBe(false);
    expect(await dailyVersion(folder, book, new Date('2026-12-19T09:00:00Z'))).toBe(false); // unchanged since
    const [v] = await listVersions(folder, 'B');
    expect((await readVersion(folder, 'B', v.id))!.sections[0].html).toBe('<p>One.</p><p>Two.</p>');
    expect(diffParagraphs('<p>One.</p><p>Two.</p>', '<p>One.</p><p>Three.</p>')).toEqual([
      { kind: 'same', text: 'One.' }, { kind: 'removed', text: 'Two.' }, { kind: 'added', text: 'Three.' },
    ]);
  });
});

describe('templates', () => {
  it('make a chapter per beat with its guidance, and add beats after existing ones', async () => {
    const { STRUCTURES, templateChapters, withStructure } = await import('./structures');
    const { emptyPlan } = await import('./plan');
    const s = STRUCTURES.find((x) => x.name === 'Thesis')!;
    expect(templateChapters(s)[0]).toEqual({ title: 'Abstract', notes: 'The question, method, findings and contribution, in 300 words.' });
    const once = withStructure(emptyPlan(), s);
    const twice = withStructure(once, s);
    expect(twice.beats).toHaveLength(s.beats.length * 2);
    expect(new Set(twice.beats.map((b) => b.name)).size).toBe(twice.beats.length);
    expect(twice.plotlines).toEqual(once.plotlines);
  });
});

describe('scene dates', () => {
  it('saves a begin and end date, and leaves dates written in Obsidian as they are', async () => {
    const folder = memFolder();
    const original = '---\ntype: scene\nbeat: Start\norder: 1\nstart: 1890-03-12\nend: "c. 1895"\n---\nWhat happens.\n';
    folder.files.set('B/Planning/Scenes/Storm.md', original);
    const s = new PlanSession(folder, 'B');
    const plan = await s.load('');
    expect(plan.cards[0]).toMatchObject({ start: '1890-03-12', end: 'c. 1895' });
    await s.save(plan);
    expect(folder.files.get('B/Planning/Scenes/Storm.md')).toBe(original);
    await s.save({ ...plan, cards: [{ ...plan.cards[0], start: '1891', end: '' }] });
    const text = folder.files.get('B/Planning/Scenes/Storm.md') as string;
    expect(text).toContain('start: 1891\n');
    expect(text).not.toContain('end:');
    expect((await new PlanSession(folder, 'B').load('')).cards[0]).toMatchObject({ start: '1891', end: '' });
    const { sceneDates } = await import('./plan');
    expect([sceneDates({ start: '1890', end: '1895' }), sceneDates({ start: '1890', end: '' }), sceneDates({ start: '', end: '1895' })]).toEqual(['1890 – 1895', '1890', 'until 1895']);
  });
});

describe('plants', () => {
  it('are kept on scenes as links, planted in the first scene and called back later', async () => {
    const { plantRoles, plantScenes, renameItem, removeEntity, newEntity } = await import('./plan');
    const folder = memFolder();
    const s = new PlanSession(folder, 'B');
    const plan = await s.load('');
    const card = (name: string, beat: string, plants: string[]) => ({
      path: `B/Planning/Scenes/${name}.md`, name, beat, plotline: 'Main', order: 1, characters: [], places: [], plants, tags: [], section: '', start: '', end: '', body: '',
    });
    const locket = newEntity(plan, 'plant', 'B/Planning', 'The locket', 'book', ['What is planted']);
    expect(locket.path).toBe('B/Planning/Plants/The locket.md');
    const p = {
      ...plan,
      beats: [{ name: 'One', act: '', note: '' }, { name: 'Two', act: '', note: '' }],
      plotlines: [{ name: 'Main', color: '#000' }],
      entities: [locket],
      cards: [card('Late', 'Two', ['The locket']), card('Early', 'One', ['The locket'])],
    };
    expect(plantScenes(p, 'the locket').map((c) => c.name)).toEqual(['Early', 'Late']);
    expect(plantRoles(p).get('B/Planning/Scenes/Late.md')).toEqual([{ name: 'The locket', callback: true }]);
    await s.save(p);
    expect(folder.files.get('B/Planning/Scenes/Early.md')).toContain('plants:\n  - "[[The locket]]"');
    expect((await new PlanSession(folder, 'B').load('')).cards.find((c) => c.name === 'Late')!.plants).toEqual(['The locket']);
    const renamed = renameItem(p, locket.path, 'The ring');
    expect(renamed.cards.every((c) => c.plants[0] === 'The ring')).toBe(true);
    expect(removeEntity(renamed, renamed.entities[0].path).cards.every((c) => c.plants.length === 0)).toBe(true);
  });

  it('reads a living character from Died: present', async () => {
    const { lifespan, aliveIn } = await import('./relations');
    const e = { fields: [{ key: 'Born', value: '12 March 1950' }, { key: 'Died', value: 'present' }] } as never;
    expect(lifespan(e)).toEqual({ born: 1950, died: null, living: true });
    expect(aliveIn(e, 2026)).toBe(true);
    expect(aliveIn(e, 1940)).toBe(false);
  });
});

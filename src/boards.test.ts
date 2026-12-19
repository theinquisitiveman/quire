import { describe, expect, it } from 'vitest';
import { CARD_COLORS, renameItem, type Board } from './plan';
import { PlanSession } from './planfs';
import { memFolder } from './testFolder';

describe('boards', () => {
  it('save as notes, load back the same, and follow renamed elements', async () => {
    const folder = memFolder();
    folder.files.set('B/Planning/Characters/Ada.md', '---\ntype: character\n---\n');
    const s = new PlanSession(folder, 'B');
    const plan = await s.load('');
    const board: Board = {
      path: 'B/Planning/Boards/Plot.md', name: 'Plot', kind: 'plot', body: '',
      cards: [
        { id: 'c1', kind: 'text', x: 10, y: 20, w: 200, color: CARD_COLORS[0], text: 'Opening\nwith a storm', url: '', image: '', ref: '' },
        { id: 'c2', kind: 'ref', x: 300, y: 20, w: 200, color: CARD_COLORS[2], text: '', url: '', image: '', ref: 'B/Planning/Characters/Ada.md' },
        { id: 'c3', kind: 'link', x: 10, y: 200, w: 200, color: CARD_COLORS[0], text: 'Tides', url: 'https://example.com/tides', image: '', ref: '' },
      ],
      links: [{ from: 'c1', to: 'c2', label: 'meets' }],
    };
    await s.save({ ...plan, boards: [board] });
    const text = folder.files.get(board.path)!;
    expect(text).toContain('type: board\nkind: plot\n');
    expect(text).toContain('ref: "[[B/Planning/Characters/Ada]]"');
    const loaded = await new PlanSession(folder, 'B').load('');
    expect(loaded.boards).toEqual([{ ...board, body: 'A board of cards and arrows. Open it in Quire to see it laid out.' }]);

    const renamed = renameItem(loaded, 'B/Planning/Characters/Ada.md', 'Ada Hale');
    expect(renamed.boards[0].cards[1].ref).toBe('B/Planning/Characters/Ada Hale.md');
    const moved = renameItem(renamed, board.path, 'Main plot');
    expect(moved.boards[0].path).toBe('B/Planning/Boards/Main plot.md');
  });
});

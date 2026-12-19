import { describe, expect, it } from 'vitest';
import { Matcher, appearances, mentionedIn } from './mentions';
import type { Book, Chapter } from './model';
import type { Entity } from './plan';

const entity = (name: string, kind: Entity['kind'], aliases: string[] = []): Entity => ({
  kind, scope: 'book', path: `P/${name}.md`, name, category: '', image: '', tags: [], aliases, fields: [], relationships: [], body: '',
});
const ada = entity('Ada Hale', 'character', ['Captain']);
const ada2 = entity('Ada', 'character');
const pier = entity('The Pier', 'place');
const chapter = (id: string, html: string): Chapter => ({ id, type: 'chapter', title: '', subtitle: '', matter: 'body', html });

describe('story elements in the text', () => {
  it('finds names and aliases as whole words, longest first', () => {
    const m = new Matcher([ada, ada2, pier]);
    const text = 'Ada Hale walked to The Pier. Ada waved; the Captain nodded. Adams was not there.';
    expect(m.find(text).map((x) => [text.slice(x.from, x.to), x.path])).toEqual([
      ['Ada Hale', ada.path], ['The Pier', pier.path], ['Ada', ada2.path], ['Captain', ada.path],
    ]);
  });

  it('suggests names from the first letters typed', () => {
    const m = new Matcher([ada, pier]);
    expect(m.complete('ad').map((x) => x.text)).toEqual(['Ada Hale']);
    expect(m.complete('cap').map((x) => x.entity.name)).toEqual(['Ada Hale']);
    expect(m.complete('a')).toEqual([]);
    expect(m.complete('Ada Hale')).toEqual([]);
  });

  it('counts where an element appears', () => {
    const book = { chapters: [chapter('a', '<p>Ada Hale and the Captain.</p>'), chapter('b', '<p>Nobody.</p>'), chapter('c', '<p>Ada&nbsp;Hale</p>')] } as Book;
    expect(appearances(book, ada).map((x) => [x.chapter.id, x.count])).toEqual([['a', 2], ['c', 1]]);
    expect(mentionedIn(book.chapters[0], new Matcher([ada, pier])).map((x) => [x.entity.name, x.count])).toEqual([['Ada Hale', 2]]);
  });
});

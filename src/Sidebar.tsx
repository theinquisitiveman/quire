import { useState } from 'react';
import { CHAPTER_TYPES, continuesChapter, isGenerated, wordCount, type Book, type Chapter, type ChapterType } from './model';
import { ENTITY_KINDS, type Board, type EntityKind, type Plan } from './plan';
import type { PlanTab } from './PlanView';
import { Menu } from './ui';

export type View = 'write' | PlanTab;

interface Props {
  book: Book;
  plan: Plan;
  numbers: Map<string, number>;
  /** The section open in the editor, when writing. */
  selectedId: string | null;
  view: View;
  onSection: (id: string) => void;
  onView: (view: PlanTab) => void;
  onAdd: (type: ChapterType) => void;
  onTemplate: () => void;
  /** Move a section before another of the same matter, or to the end of its matter. */
  onMove: (id: string, beforeId: string | null) => void;
  onStep: (id: string, delta: number) => void;
  onRemove: (ch: Chapter) => void;
  onNewBoard: (kind: Board['kind']) => void;
}

const PLAN_VIEWS: [PlanTab, string, string][] = [
  ['timeline', 'Plot grid', '▦'],
  ['outline', 'Outline', '☰'],
  ['relationships', 'Relationships', '⚭'],
  ['todo', 'To-do', '☑'],
];
const ELEMENT_ICONS: Record<EntityKind, string> = { character: '☺', place: '⌂', object: '◆', organization: '⚑', plant: '⚘', note: '✎' };

/**
 * The book's navigator, as in LivingWriter: the manuscript as a tree (parts, chapters,
 * subchapters and scenes, reordered by dragging), then the planning boards, then the story elements.
 */
const BOARD_KINDS: [Board['kind'], string, string][] = [
  ['plot', 'Plot board', '⟿'],
  ['research', 'Research board', '❏'],
  ['elements', 'Elements board', '✦'],
  ['free', 'Blank board', '▢'],
];

export function Sidebar({ book, plan, numbers, selectedId, view, onSection, onView, onAdd, onTemplate, onMove, onStep, onRemove, onNewBoard }: Props) {
  const [dragging, setDragging] = useState<Chapter | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const toggle = (k: string) => setClosed((c) => ({ ...c, [k]: !c[k] }));

  const label = (ch: Chapter) => {
    const spec = CHAPTER_TYPES[ch.type];
    if (ch.type === 'chapter' || ch.type === 'part') return { kind: `${spec.label} ${numbers.get(ch.id)}`, name: ch.title || 'Untitled' };
    if (continuesChapter(ch.type)) return { kind: '', name: ch.title || spec.label };
    return { kind: '', name: ch.title !== spec.label && ch.title ? `${spec.label}: ${ch.title}` : spec.label };
  };
  const depth = (ch: Chapter, i: number) => {
    if (continuesChapter(ch.type)) return 2;
    if (ch.type === 'chapter' && book.chapters.slice(0, i).some((c) => c.type === 'part')) return 1;
    return 0;
  };
  const accepts = (ch: Chapter) => dragging && dragging.id !== ch.id && dragging.matter === ch.matter && !isGenerated(ch);

  const group = (key: string, title: string, children: React.ReactNode, action?: React.ReactNode) => (
    <section className={`nav-group${closed[key] ? ' closed' : ''}`}>
      <header>
        <button className="nav-heading" aria-expanded={!closed[key]} onClick={() => toggle(key)}>
          <span className="caret" aria-hidden>▾</span>{title}
        </button>
        {action}
      </header>
      {!closed[key] && children}
    </section>
  );

  const addMenu = (
    <Menu label="+" title="Add a section" className="nav-add" align="right">
      {(['front', 'body', 'back'] as const).map((m) => (
        <div key={m} className="menu-group">
          <span className="menu-label">{m === 'body' ? 'Main text' : `${m.charAt(0).toUpperCase() + m.slice(1)} matter`}</span>
          {Object.entries(CHAPTER_TYPES)
            .filter(([, s]) => s.matter === m && !s.generated)
            .map(([t, s]) => <button key={t} role="menuitem" onClick={() => onAdd(t as ChapterType)}>{s.label}</button>)}
        </div>
      ))}
      <div className="menu-group">
        <button role="menuitem" onClick={onTemplate}>Chapters from a template…</button>
      </div>
    </Menu>
  );

  const counts = Object.fromEntries((Object.keys(ENTITY_KINDS) as EntityKind[]).map((k) => [k, plan.entities.filter((e) => e.kind === k).length]));

  return (
    <nav className="sidebar" aria-label="Book">
      {group('manuscript', 'Manuscript', (
        <ol className="sections">
          {book.chapters.map((ch, i) => {
            const { kind, name } = label(ch);
            const on = view === 'write' && ch.id === selectedId;
            const words = isGenerated(ch) ? 0 : wordCount(ch.html);
            return (
              <li key={ch.id}
                className={`${on ? 'on' : ''} matter-${ch.matter} type-${ch.type} depth-${depth(ch, i)}${over === ch.id ? ' drop' : ''}${dragging?.id === ch.id ? ' dragging' : ''}`}
                draggable={!isGenerated(ch)}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ch.id); setDragging(ch); }}
                onDragEnd={() => { setDragging(null); setOver(null); }}
                onDragOver={(e) => { if (accepts(ch)) { e.preventDefault(); setOver(ch.id); } }}
                onDragLeave={() => setOver((o) => (o === ch.id ? null : o))}
                onDrop={(e) => { e.preventDefault(); if (dragging && accepts(ch)) onMove(dragging.id, ch.id); setDragging(null); setOver(null); }}>
                <button className="pick" onClick={() => onSection(ch.id)} title={isGenerated(ch) ? 'Generated' : `${ch.id} · ${words.toLocaleString()} words`} aria-current={on ? 'page' : undefined}>
                  {kind && <span className="kind">{kind}</span>}
                  <span className="name">{name}</span>
                </button>
                {!isGenerated(ch) && (
                  <span className="row-actions">
                    <button aria-label={`Move ${name} up`} onClick={() => onStep(ch.id, -1)}>↑</button>
                    <button aria-label={`Move ${name} down`} onClick={() => onStep(ch.id, 1)}>↓</button>
                    <button aria-label={`Delete ${name}`} onClick={() => onRemove(ch)}>✕</button>
                  </span>
                )}
              </li>
            );
          })}
          {dragging && (
            <li className={`drop-end${over === '' ? ' drop' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(''); }}
              onDragLeave={() => setOver((o) => (o === '' ? null : o))}
              onDrop={(e) => { e.preventDefault(); onMove(dragging.id, null); setDragging(null); setOver(null); }}>
              Drop here to move to the end of the {dragging.matter === 'body' ? 'main text' : `${dragging.matter} matter`}
            </li>
          )}
        </ol>
      ), addMenu)}

      {group('plan', 'Plan', (
        <ul className="nav-list">
          {PLAN_VIEWS.map(([v, text, icon]) => (
            <li key={v}><button className={view === v ? 'on' : ''} aria-current={view === v ? 'page' : undefined} onClick={() => onView(v)}><span className="icon" aria-hidden>{icon}</span>{text}</button></li>
          ))}
        </ul>
      ))}

      {group('boards', 'Boards', (
        <ul className="nav-list">
          {plan.boards.map((b) => {
            const v = `board:${b.path}` as const;
            return (
              <li key={b.path}><button className={view === v ? 'on' : ''} aria-current={view === v ? 'page' : undefined} onClick={() => onView(v)}>
                <span className="icon" aria-hidden>{BOARD_KINDS.find(([k]) => k === b.kind)![2]}</span>{b.name}<span className="count">{b.cards.length || ''}</span>
              </button></li>
            );
          })}
          {!plan.boards.length && <li className="hint nav-empty">Boards for plotting, research and story elements.</li>}
        </ul>
      ), (
        <Menu label="+" title="New board" className="nav-add" align="right">
          {BOARD_KINDS.map(([k, text]) => <button key={k} role="menuitem" onClick={() => onNewBoard(k)}>{text}</button>)}
        </Menu>
      ))}

      {group('elements', 'Story elements', (
        <ul className="nav-list">
          {(Object.keys(ENTITY_KINDS) as EntityKind[]).map((k) => (
            <li key={k}><button className={view === k ? 'on' : ''} aria-current={view === k ? 'page' : undefined} onClick={() => onView(k)}>
              <span className="icon" aria-hidden>{ELEMENT_ICONS[k]}</span>{ENTITY_KINDS[k].plural}<span className="count">{counts[k] || ''}</span>
            </button></li>
          ))}
        </ul>
      ))}
    </nav>
  );
}

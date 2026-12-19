import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sectionText } from './mentions';
import { chapterNumbers, displayTitle, type Book } from './model';
import { CARD_COLORS, ENTITY_KINDS, renameItem, type Board, type BoardCard, type Entity, type Plan } from './plan';
import type { PlanSession } from './planfs';
import { CommitInput, Menu } from './ui';

interface Props {
  board: Board;
  book: Book;
  plan: Plan;
  session: PlanSession;
  onPlan: (fn: (p: Plan) => Plan) => void;
  onOpenSection: (id: string) => void;
  onOpenEntity: (e: Entity) => void;
  onOpenScene: (path: string) => void;
  /** The board's path changed (renamed) or it was deleted (null). */
  onMoved: (path: string | null) => void;
}

type Resolved = { kind: string; title: string; snippet: string; open: () => void } | null;

/**
 * A free-form board, as LivingWriter's: cards anywhere on a large canvas, joined by arrows.
 * Cards hold a note, a link, an image, or point at a chapter, story element or scene.
 */
export function BoardView({ board, book, plan, session, onPlan, onOpenSection, onOpenEntity, onOpenScene, onMoved }: Props) {
  const canvas = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selLink, setSelLink] = useState<number | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [url, setUrl] = useState('');
  const cardEls = useRef(new Map<string, HTMLDivElement>());
  const numbers = chapterNumbers(book);

  const setBoard = (fn: (b: Board) => Board) => onPlan((p) => ({ ...p, boards: p.boards.map((b) => (b.path === board.path ? fn(b) : b)) }));
  const setCard = (id: string, patch: Partial<BoardCard>) => setBoard((b) => ({ ...b, cards: b.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const removeCard = (id: string) => setBoard((b) => ({ ...b, cards: b.cards.filter((c) => c.id !== id), links: b.links.filter((l) => l.from !== id && l.to !== id) }));

  // Card heights, measured, so arrows meet their edges.
  useLayoutEffect(() => {
    const next: Record<string, number> = {};
    for (const [id, el] of cardEls.current) next[id] = el.offsetHeight;
    if (Object.keys(next).length !== Object.keys(heights).length || Object.entries(next).some(([k, v]) => heights[k] !== v)) setHeights(next);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape') { setLinking(null); setSelected(null); setSelLink(null); }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selLink !== null) { setBoard((b) => ({ ...b, links: b.links.filter((_l, i) => i !== selLink) })); setSelLink(null); }
        else if (selected) { removeCard(selected); setSelected(null); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** The first free place in view, left to right and top to bottom, for a new card. */
  const spot = () => {
    const el = canvas.current?.parentElement;
    const left = (el?.scrollLeft ?? 0) + 40, top = (el?.scrollTop ?? 0) + 40;
    const across = Math.max(1, Math.floor(((el?.clientWidth ?? 1000) - 80) / 250));
    const free = (x: number, y: number) => !board.cards.some((c) => x < c.x + c.w + 20 && x + 240 > c.x && y < c.y + (heights[c.id] ?? 80) + 20 && y + 120 > c.y);
    for (let i = 0; i < 400; i++) {
      const x = left + (i % across) * 250, y = top + Math.floor(i / across) * 150;
      if (free(x, y)) return { x, y };
    }
    return { x: left, y: top };
  };
  const newId = () => {
    let i = board.cards.length + 1;
    while (board.cards.some((c) => c.id === `c${i}`)) i++;
    return `c${i}`;
  };
  const add = (patch: Partial<BoardCard>) => {
    const card: BoardCard = { id: newId(), kind: 'text', ...spot(), w: 220, color: CARD_COLORS[0], text: '', url: '', image: '', ref: '', ...patch };
    setBoard((b) => ({ ...b, cards: [...b.cards, card] }));
    setSelected(card.id);
  };

  const resolve = (ref: string): Resolved => {
    const ch = book.chapters.find((c) => `${book.dir}/${c.id}` === ref);
    if (ch) {
      const text = sectionText(ch).trim();
      return { kind: ch.type === 'chapter' ? `Chapter ${numbers.get(ch.id)}` : 'Section', title: displayTitle(ch, numbers.get(ch.id)), snippet: text.slice(0, 160), open: () => onOpenSection(ch.id) };
    }
    const e = plan.entities.find((x) => x.path === ref);
    if (e) return { kind: ENTITY_KINDS[e.kind].label, title: e.name, snippet: e.fields.find((f) => f.value)?.value || e.body.slice(0, 160), open: () => onOpenEntity(e) };
    const sc = plan.cards.find((x) => x.path === ref);
    if (sc) return { kind: 'Scene card', title: sc.name, snippet: sc.body.slice(0, 160), open: () => onOpenScene(sc.path) };
    return null;
  };

  const pos = (c: BoardCard) => (drag?.id === c.id ? { x: drag.x, y: drag.y } : { x: c.x, y: c.y });
  const centre = (c: BoardCard) => { const p = pos(c); return { x: p.x + c.w / 2, y: p.y + (heights[c.id] ?? 80) / 2 }; };
  /** Where the line from a card's centre towards (tx, ty) leaves its box. */
  const edge = (c: BoardCard, tx: number, ty: number) => {
    const o = centre(c), hw = c.w / 2, hh = (heights[c.id] ?? 80) / 2;
    const dx = tx - o.x, dy = ty - o.y;
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity, 1);
    return { x: o.x + dx * t, y: o.y + dy * t };
  };
  const width = Math.max(2400, ...board.cards.map((c) => pos(c).x + c.w + 400));
  const height = Math.max(1600, ...board.cards.map((c) => pos(c).y + (heights[c.id] ?? 80) + 400));
  const point = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  const clickCard = (c: BoardCard) => {
    if (linking && linking !== c.id) {
      if (!board.links.some((l) => l.from === linking && l.to === c.id)) setBoard((b) => ({ ...b, links: [...b.links, { from: linking, to: c.id, label: '' }] }));
      setLinking(null);
      return;
    }
    setSelected(c.id);
    setSelLink(null);
  };

  const chooseImage = async (file: File) => add({ kind: 'image', image: await session.addImage('book', file), text: file.name.replace(/\.[^.]+$/, '') });
  const options = {
    sections: book.chapters.filter((c) => c.type !== 'title' && c.type !== 'toc'),
    entities: plan.entities,
    scenes: plan.cards,
  };

  return (
    <div className="board-view">
      <div className="plan-bar board-bar">
        <CommitInput className="view-title board-name" aria-label="Board name" value={board.name} onCommit={(name) => {
          const next = renameItem(plan, board.path, name);
          onPlan(() => next);
          onMoved(next.boards[plan.boards.indexOf(board)].path);
        }} />
        <button onClick={() => add({ kind: 'text', text: '' })}>+ Note</button>
        <Menu label="+ Link">
          <form className="menu-form" onSubmit={(e) => { e.preventDefault(); if (url.trim()) add({ kind: 'link', url: url.trim(), text: '' }); setUrl(''); }}>
            <input aria-label="Web address" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button type="submit" disabled={!url.trim()}>Add</button>
          </form>
        </Menu>
        <label className="button">+ Image<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) chooseImage(f); }} /></label>
        <select aria-label="Add a section card" value="" onChange={(e) => e.target.value && add({ kind: 'ref', ref: e.target.value })}>
          <option value="">+ Chapter…</option>
          {options.sections.map((c) => <option key={c.id} value={`${book.dir}/${c.id}`}>{displayTitle(c, numbers.get(c.id))}</option>)}
        </select>
        <select aria-label="Add a story element card" value="" onChange={(e) => e.target.value && add({ kind: 'ref', ref: e.target.value })}>
          <option value="">+ Element…</option>
          {options.entities.map((x) => <option key={x.path} value={x.path}>{x.name} ({ENTITY_KINDS[x.kind].label})</option>)}
        </select>
        {options.scenes.length > 0 && (
          <select aria-label="Add a scene card" value="" onChange={(e) => e.target.value && add({ kind: 'ref', ref: e.target.value })}>
            <option value="">+ Scene card…</option>
            {options.scenes.map((x) => <option key={x.path} value={x.path}>{x.name}</option>)}
          </select>
        )}
        <span className="hint board-hint">{linking ? 'Click the card to point the arrow at (Esc to cancel).' : 'Drag cards to arrange them; → on a card draws an arrow; Delete removes what is selected.'}</span>
        <button className="link danger push" onClick={() => {
          if (!confirm(`Delete the board “${board.name}”? Its note is deleted; chapters and elements on it are not.`)) return;
          onPlan((p) => ({ ...p, boards: p.boards.filter((b) => b.path !== board.path) }));
          onMoved(null);
        }}>Delete board</button>
      </div>
      <div className="board-scroll" onPointerDown={(e) => { if (e.target === canvas.current) { setSelected(null); setSelLink(null); } }}>
        <div ref={canvas} className={`board-canvas${linking ? ' linking' : ''}`} style={{ width, height }}
          onPointerMove={(e) => {
            if (!drag) return;
            const p = point(e);
            setDrag({ ...drag, x: Math.max(0, p.x - drag.dx), y: Math.max(0, p.y - drag.dy) });
          }}
          onPointerUp={() => {
            if (drag) {
              const c = board.cards.find((x) => x.id === drag.id);
              if (c && (Math.abs(c.x - drag.x) > 2 || Math.abs(c.y - drag.y) > 2)) setCard(drag.id, { x: drag.x, y: drag.y });
            }
            setDrag(null);
          }}>
          <svg className="board-links" width={width} height={height}>
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" />
              </marker>
            </defs>
            {board.links.map((l, i) => {
              const a = board.cards.find((c) => c.id === l.from)!, b = board.cards.find((c) => c.id === l.to)!;
              const cb = centre(b), ca = centre(a);
              const s = edge(a, cb.x, cb.y), t = edge(b, ca.x, ca.y);
              return (
                <g key={i} className={`board-link${selLink === i ? ' on' : ''}`} onPointerDown={(e) => { e.stopPropagation(); setSelLink(i); setSelected(null); }}>
                  <line x1={s.x} y1={s.y} x2={t.x} y2={t.y} className="hit" />
                  <line x1={s.x} y1={s.y} x2={t.x} y2={t.y} markerEnd="url(#arrow)" />
                  {l.label && <text x={(s.x + t.x) / 2} y={(s.y + t.y) / 2 - 6} textAnchor="middle">{l.label}</text>}
                </g>
              );
            })}
          </svg>
          {board.cards.map((c) => {
            const p = pos(c);
            const r = c.kind === 'ref' ? resolve(c.ref) : null;
            return (
              <div key={c.id} ref={(el) => { if (el) cardEls.current.set(c.id, el); else cardEls.current.delete(c.id); }}
                className={`board-card kind-${c.kind}${selected === c.id ? ' on' : ''}${drag?.id === c.id ? ' dragging' : ''}`}
                style={{ left: p.x, top: p.y, width: c.w, background: c.color }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('textarea, input, button, a, select')) return;
                  const q = point(e);
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ id: c.id, dx: q.x - c.x, dy: q.y - c.y, x: c.x, y: c.y });
                  clickCard(c);
                }}
                onDoubleClick={() => r?.open()}>
                <div className="card-tools">
                  <button aria-label="Draw an arrow from this card" title="Draw an arrow" className={linking === c.id ? 'on' : ''} onClick={() => setLinking(linking === c.id ? null : c.id)}>→</button>
                  {CARD_COLORS.map((col) => <button key={col} className="dot" style={{ background: col }} aria-label={`Colour ${col}`} onClick={() => setCard(c.id, { color: col })} />)}
                  <button aria-label="Delete card" onClick={() => removeCard(c.id)}>✕</button>
                </div>
                {c.kind === 'ref' ? (
                  r ? (
                    <div className="ref">
                      <span className="ref-kind">{r.kind}</span>
                      <strong>{r.title}</strong>
                      {r.snippet && <p>{r.snippet}</p>}
                      <button className="link" onClick={r.open}>Open</button>
                    </div>
                  ) : <p className="hint">Missing: {c.ref.split('/').pop()?.replace(/\.md$/, '')}</p>
                ) : c.kind === 'image' ? (
                  <BoardImage path={c.image} session={session} alt={c.text} />
                ) : c.kind === 'link' ? (
                  <a href={c.url} target="_blank" rel="noreferrer noopener" className="board-url">{c.url.replace(/^https?:\/\//, '')}</a>
                ) : null}
                {c.kind !== 'ref' && (
                  <CardText value={c.text} placeholder={c.kind === 'text' ? 'Write a note…' : 'Caption'} onCommit={(text) => setCard(c.id, { text })} />
                )}
              </div>
            );
          })}
          {board.cards.length === 0 && (
            <p className="hint board-empty">An empty board. Add notes, links and images, or cards for chapters, story elements and scenes, then drag them where they belong and draw arrows between them.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function CardText({ value, placeholder, onCommit }: { value: string; placeholder: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }
  }, [draft]);
  return <textarea ref={ref} rows={1} value={draft} placeholder={placeholder} aria-label="Card text" onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== value && onCommit(draft)} />;
}

function BoardImage({ path, session, alt }: { path: string; session: PlanSession; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    session.imageUrl(path).then((u) => live && setUrl(u));
    return () => void (live = false);
  }, [path, session]);
  return url ? <img src={url} alt={alt} draggable={false} /> : <p className="hint">Image not found</p>;
}

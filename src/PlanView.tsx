import { useState } from 'react';
import { Bible } from './Bible';
import { chapterNumbers, displayTitle, isGenerated, uniqueName, wordCount, type Book } from './model';
import {
  acts, allPaths, allTags, cellCards, emptyFilter, matchesFilter, moveCard, notePath, parseList, planFromManuscript,
  newEntity, plantRoles, PLOTLINE_COLORS, renameItem, renameLane, sameName, SCENES_DIR, sceneDates, unplacedCards, type Card, type CardFilter, type EntityKind, type Plan,
} from './plan';
import type { PlanSession } from './planfs';
import { BoardView } from './BoardView';
import { TodoView } from './WritingPanels';
import { RelationMap } from './RelationMap';
import { STRUCTURES, type Structure } from './structures';
import { CommitInput, Modal } from './ui';

export type PlanTab = 'timeline' | 'outline' | 'relationships' | 'todo' | EntityKind | `board:${string}`;
const ZOOMS = { S: 150, M: 210, L: 280 } as const;

export interface PlanViewProps {
  book: Book;
  plan: Plan;
  session: PlanSession;
  onPlan: (fn: (p: Plan) => Plan) => void;
  /** Open a manuscript section in the editor. */
  onOpenSection: (id: string) => void;
  /** Start a new chapter for a card and link it. */
  onWriteCard: (card: Card) => void;
  /** Use a template: its beats, its chapters, or both. */
  onTemplate: (s: Structure) => void;
  /** Which part of the plan is shown, chosen in the sidebar. */
  tab: PlanTab;
  /** A bible entry to show first. */
  openEntry?: string;
  onTab: (tab: PlanTab, openEntry?: string) => void;
}

export function PlanView(props: PlanViewProps) {
  const { book, plan, onPlan } = props;
  const { tab, openEntry } = props;
  const [filter, setFilter] = useState<CardFilter>(emptyFilter);
  const [hidden, setHidden] = useState<string[]>([]);
  const [vertical, setVertical] = useState(false);
  const [zoom, setZoom] = useState<keyof typeof ZOOMS>('M');
  const [editing, setEditing] = useState<string | null>(null);
  const [lane, setLane] = useState<{ kind: 'beat' | 'plotline'; name: string } | null>(null);

  const scenesDir = `${book.dir}/${SCENES_DIR}`;
  const editingCard = plan.cards.find((c) => c.path === editing);

  const addCard = (beat: string, plotline: string) => {
    const path = notePath(scenesDir, 'New scene', allPaths(plan));
    const order = Math.max(0, ...plan.cards.filter((c) => c.beat === beat && c.plotline === plotline).map((c) => c.order)) + 1;
    const card: Card = { path, name: path.slice(scenesDir.length + 1, -3), beat, plotline, order, characters: [], places: [], plants: [], tags: [], section: '', start: '', end: '', body: '' };
    onPlan((p) => ({ ...p, cards: [...p.cards, card] }));
    setEditing(path);
  };

  const applyStructure = (s: Structure) => props.onTemplate(s);
  const fromManuscript = () => onPlan((p) => planFromManuscript(p, book, scenesDir));

  const addLane = (kind: 'beat' | 'plotline') =>
    onPlan((p) =>
      kind === 'beat'
        ? { ...p, beats: [...p.beats, { name: uniqueName('New beat', p.beats.map((b) => b.name)), act: p.beats.at(-1)?.act ?? '', note: '' }] }
        : { ...p, plotlines: [...p.plotlines, { name: uniqueName('New plotline', p.plotlines.map((x) => x.name)), color: PLOTLINE_COLORS[p.plotlines.length % PLOTLINE_COLORS.length] }] },
    );

  const filtering = filter.characters.length + filter.places.length + filter.plants.length + filter.tags.length > 0;
  const names = (kind: EntityKind) => plan.entities.filter((e) => e.kind === kind).map((e) => e.name);
  const filterPick = (key: keyof CardFilter, label: string, options: string[]) => (
    <select aria-label={`Show scenes with ${label}`} value="" onChange={(e) => e.target.value && setFilter((f) => ({ ...f, [key]: [...f[key], e.target.value] }))}>
      <option value="">{label}…</option>
      {options.filter((o) => !filter[key].includes(o)).map((o) => <option key={o}>{o}</option>)}
    </select>
  );

  const timelineTools = (
    <>
      <select aria-label="Add a structure" value="" onChange={(e) => {
        const v = e.target.value;
        if (v === 'manuscript') fromManuscript();
        else if (v) applyStructure(STRUCTURES[Number(v)]);
      }}>
        <option value="">Add structure…</option>
        <option value="manuscript">From this book’s chapters</option>
        {(['Fiction', 'Nonfiction'] as const).map((k) => (
          <optgroup key={k} label={k}>
            {STRUCTURES.map((s, i) => s.kind === k && <option key={s.name} value={i}>{s.name}</option>)}
          </optgroup>
        ))}
      </select>
      <span className="filters">
        {filterPick('characters', 'Character', names('character'))}
        {filterPick('places', 'Place', names('place'))}
        {filterPick('plants', 'Plant', names('plant'))}
        {filterPick('tags', 'Tag', allTags(plan))}
        {(['characters', 'places', 'plants', 'tags'] as const).flatMap((k) => filter[k].map((v) => (
          <button key={k + v} className="chip on" aria-label={`Stop filtering by ${v}`} onClick={() => setFilter((f) => ({ ...f, [k]: f[k].filter((x) => x !== v) }))}>{v} ✕</button>
        )))}
        {filtering && <button className="link" onClick={() => setFilter(emptyFilter())}>Clear</button>}
      </span>
    </>
  );

  return (
    <div className="plan">
      {(tab === 'timeline' || tab === 'outline') && <div className="plan-bar">
        <h2 className="view-title">{tab === 'timeline' ? 'Plot grid' : 'Outline'}</h2>
        {timelineTools}
        {tab === 'timeline' && (
          <>
            <button onClick={() => setVertical((v) => !v)} aria-pressed={vertical} title="Swap rows and columns">{vertical ? 'Vertical' : 'Horizontal'}</button>
            <label className="zoom">Size
              <select value={zoom} onChange={(e) => setZoom(e.target.value as keyof typeof ZOOMS)}>
                {Object.keys(ZOOMS).map((z) => <option key={z}>{z}</option>)}
              </select>
            </label>
          </>
        )}
      </div>}

      {(tab === 'timeline' || tab === 'outline') && plan.plotlines.length > 1 && (
        <div className="plotline-toggles" aria-label="Plotlines shown">
          {plan.plotlines.map((p) => (
            <label key={p.name} className="chip" style={{ borderColor: p.color }}>
              <input type="checkbox" checked={!hidden.includes(p.name)} onChange={(e) => setHidden((h) => (e.target.checked ? h.filter((x) => x !== p.name) : [...h, p.name]))} />
              {p.name}
            </label>
          ))}
        </div>
      )}

      {tab === 'timeline' ? (
        plan.beats.length === 0 ? (
          <div className="plan-empty">
            <h2>Plan this book</h2>
            <p className="hint">The timeline has a column for each beat of the story and a row for each plotline. Start from your chapters or a structure, or add beats one by one.</p>
            <div className="picker-actions">
              {book.chapters.some((c) => c.matter === 'body' && !isGenerated(c)) && <button className="primary" onClick={fromManuscript}>Start from this book’s chapters</button>}
              <button onClick={() => addLane('beat')}>Add a beat</button>
            </div>
            <ul className="structure-list">
              {STRUCTURES.map((s) => (
                <li key={s.name}><button onClick={() => applyStructure(s)}><strong>{s.name}</strong><span>{s.kind} · {s.beats.length} beats</span></button></li>
              ))}
            </ul>
          </div>
        ) : (
          <Timeline plan={plan} hidden={hidden} filter={filter} vertical={vertical} width={ZOOMS[zoom]}
            onPlan={onPlan} onEdit={setEditing} onAdd={addCard} onLane={(kind, name) => setLane({ kind, name })} onAddLane={addLane} />
        )
      ) : tab === 'outline' ? (
        <Outline book={book} plan={plan} hidden={hidden} filter={filter} onEdit={setEditing} onOpenSection={props.onOpenSection} onWriteCard={props.onWriteCard} />
      ) : tab.startsWith('board:') ? (
        (() => {
          const board = plan.boards.find((b) => b.path === tab.slice(6));
          return board ? (
            <BoardView key={board.path} board={board} book={book} plan={plan} session={props.session} onPlan={onPlan}
              onOpenSection={props.onOpenSection} onOpenEntity={(e) => props.onTab(e.kind, e.path)} onOpenScene={setEditing}
              onMoved={(path) => props.onTab(path ? `board:${path}` : 'timeline')} />
          ) : <p className="hint plan-empty">This board no longer exists.</p>;
        })()
      ) : tab === 'todo' ? (
        <TodoView todos={plan.todos} onPlan={onPlan} />
      ) : tab === 'relationships' ? (
        <RelationMap plan={plan} onOpen={(path) => props.onTab('character', path)} />
      ) : (
        <Bible key={`${tab}:${openEntry ?? ''}`} kind={tab as EntityKind} book={book} plan={plan} session={props.session} onPlan={onPlan} onEditCard={setEditing} open={openEntry} onOpenSection={props.onOpenSection} />
      )}

      {editingCard && (
        <CardDialog book={book} plan={plan} card={editingCard} root={props.session.root('book')} onPlan={onPlan} onClose={() => setEditing(null)}
          onRename={(name) => {
            const next = renameItem(plan, editingCard.path, name);
            onPlan(() => next);
            setEditing(next.cards[plan.cards.indexOf(editingCard)].path);
          }}
          onOpenSection={(id) => { setEditing(null); props.onOpenSection(id); }}
          onWrite={() => { setEditing(null); props.onWriteCard(editingCard); }} />
      )}
      {lane && <LaneDialog plan={plan} lane={lane} onPlan={onPlan} onRenamed={(name) => setLane({ ...lane, name })} onClose={() => setLane(null)} />}
    </div>
  );
}

/* ---------- Timeline grid ---------- */

const DRAG_TYPE = 'application/x-quire-card';

function Timeline({ plan, hidden, filter, vertical, width, onPlan, onEdit, onAdd, onLane, onAddLane }: {
  plan: Plan;
  hidden: string[];
  filter: CardFilter;
  vertical: boolean;
  width: number;
  onPlan: PlanViewProps['onPlan'];
  onEdit: (path: string) => void;
  onAdd: (beat: string, plotline: string) => void;
  onLane: (kind: 'beat' | 'plotline', name: string) => void;
  onAddLane: (kind: 'beat' | 'plotline') => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const roles = plantRoles(plan);
  const lines = plan.plotlines.map((p, index) => ({ p, index })).filter(({ p }) => !hidden.includes(p.name));
  // Grid position of beat b (0-based) and shown plotline l (0-based); headers take row and column 1.
  const at = (b: number, l: number) => (vertical ? { gridRow: b + 2, gridColumn: l + 2 } : { gridRow: l + 2, gridColumn: b + 2 });
  const template = vertical
    ? { gridTemplateColumns: `minmax(140px, 180px) repeat(${lines.length}, ${width}px) auto` }
    : { gridTemplateColumns: `minmax(120px, 160px) repeat(${plan.beats.length}, ${width}px) auto` };

  const drop = (e: React.DragEvent, beat: string, plotline: string, before?: string) => {
    const path = e.dataTransfer.getData(DRAG_TYPE);
    if (!path) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    onPlan((p) => moveCard(p, path, beat, plotline, before));
  };
  const accept = (key: string) => (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    setOver(key);
  };

  const unplaced = unplacedCards(plan);
  let lastAct: string | null = null;

  return (
    <div className="timeline-wrap">
      <div className={`timeline${vertical ? ' vertical' : ''}`} style={template} role="grid" aria-label="Timeline">
        {plan.beats.map((b, bi) => {
          const showAct = b.act !== lastAct;
          lastAct = b.act;
          return (
            <div key={b.name} role="columnheader" className="lane-head beat-head" style={vertical ? { gridRow: bi + 2, gridColumn: 1 } : { gridRow: 1, gridColumn: bi + 2 }}>
              {showAct && b.act && <span className="act">{b.act}</span>}
              <button className="lane-name" onClick={() => onLane('beat', b.name)} title={b.note || 'Edit beat'}>{b.name}</button>
            </div>
          );
        })}
        <div className="lane-head add-lane" style={vertical ? { gridRow: plan.beats.length + 2, gridColumn: 1 } : { gridRow: 1, gridColumn: plan.beats.length + 2 }}>
          <button className="link" onClick={() => onAddLane('beat')}>+ Beat</button>
        </div>
        {lines.map(({ p }, li) => (
          <div key={p.name} role="rowheader" className="lane-head plotline-head" style={{ ...(vertical ? { gridRow: 1, gridColumn: li + 2 } : { gridRow: li + 2, gridColumn: 1 }), borderColor: p.color }}>
            <button className="lane-name" onClick={() => onLane('plotline', p.name)} title="Edit plotline">{p.name}</button>
          </div>
        ))}
        <div className="lane-head add-lane" style={vertical ? { gridRow: 1, gridColumn: lines.length + 2 } : { gridRow: lines.length + 2, gridColumn: 1 }}>
          <button className="link" onClick={() => onAddLane('plotline')}>+ Plotline</button>
        </div>
        {plan.beats.map((b, bi) =>
          lines.map(({ p, index }, li) => {
            const key = `${b.name}\u0000${p.name}`;
            return (
              <div key={key} role="gridcell" className={`cell${over === key ? ' over' : ''}`} style={at(bi, li)}
                onDragOver={accept(key)} onDragLeave={() => setOver((o) => (o === key ? null : o))} onDrop={(e) => drop(e, b.name, p.name)}>
                {cellCards(plan, bi, index).map((c) => (
                  <CardTile key={c.path} card={c} color={p.color} dim={!matchesFilter(c, filter)} plants={roles.get(c.path)} onEdit={onEdit}
                    onDrop={(e) => drop(e, b.name, p.name, c.path)} />
                ))}
                <button className="add-card" aria-label={`Add a scene to ${b.name}, ${p.name}`} onClick={() => onAdd(b.name, p.name)}>+</button>
              </div>
            );
          }),
        )}
      </div>
      {unplaced.length > 0 && (
        <section className="unplaced">
          <h3>Not on the timeline</h3>
          <p className="hint">These scenes name a beat or plotline that doesn’t exist. Drag them onto the timeline, or open one to choose.</p>
          <div className="unplaced-cards">
            {unplaced.map((c) => <CardTile key={c.path} card={c} color="var(--muted)" dim={!matchesFilter(c, filter)} plants={roles.get(c.path)} onEdit={onEdit} />)}
          </div>
        </section>
      )}
    </div>
  );
}

function CardTile({ card, color, dim, plants = [], onEdit, onDrop }: {
  card: Card; color: string; dim: boolean; plants?: { name: string; callback: boolean }[]; onEdit: (path: string) => void; onDrop?: (e: React.DragEvent) => void;
}) {
  const meta = [...card.characters, ...card.places].join(', ');
  return (
    <button className={`card${dim ? ' dim' : ''}`} style={{ borderLeftColor: color }} draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, card.path); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={(e) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault()}
      onDrop={onDrop} onClick={() => onEdit(card.path)}>
      <strong>{card.name}</strong>
      {sceneDates(card) && <span className="card-dates">{sceneDates(card)}</span>}
      {card.body && <span className="snippet">{card.body.slice(0, 140)}</span>}
      {meta && <span className="card-meta">{meta}</span>}
      {plants.length > 0 && <PlantChips plants={plants} />}
      {card.section && <span className="card-meta written">✎ in manuscript</span>}
    </button>
  );
}

/** A scene's plants: 🌱 where one is planted, ↩ where it is called back. */
function PlantChips({ plants }: { plants: { name: string; callback: boolean }[] }) {
  return (
    <span className="plant-chips">
      {plants.map((p) => (
        <span key={p.name} className={`plant-chip${p.callback ? ' callback' : ''}`} title={p.callback ? `Calls back to ${p.name}` : `Plants ${p.name}`}>
          {p.callback ? '↩' : '🌱'} {p.name}
        </span>
      ))}
    </span>
  );
}

/* ---------- Outline ---------- */

function Outline({ book, plan, hidden, filter, onEdit, onOpenSection, onWriteCard }: {
  book: Book; plan: Plan; hidden: string[]; filter: CardFilter;
  onEdit: (path: string) => void; onOpenSection: (id: string) => void; onWriteCard: (card: Card) => void;
}) {
  const numbers = chapterNumbers(book);
  const color = (c: Card) => plan.plotlines.find((p) => p.name === c.plotline)?.color ?? 'var(--muted)';
  const shown = (cards: Card[]) => cards.filter((c) => !hidden.includes(c.plotline) && matchesFilter(c, filter));
  const cardsOf = (beat: number) => shown(plan.plotlines.flatMap((_p, i) => cellCards(plan, beat, i)));
  const roles = plantRoles(plan);
  const item = (c: Card) => {
    const section = book.chapters.find((s) => s.id === c.section);
    return (
      <li key={c.path} className="outline-card" style={{ borderLeftColor: color(c) }}>
        <div className="outline-head">
          <button className="link" onClick={() => onEdit(c.path)}><strong>{c.name}</strong></button>
          {sceneDates(c) && <span className="card-dates">{sceneDates(c)}</span>}
          {c.plotline && <span className="chip" style={{ borderColor: color(c) }}>{c.plotline}</span>}
          {section ? (
            <button className="link" onClick={() => onOpenSection(section.id)}>
              ✎ {displayTitle(section, numbers.get(section.id))} · {wordCount(section.html).toLocaleString()} words
            </button>
          ) : (
            <button className="link" onClick={() => onWriteCard(c)}>Start a chapter</button>
          )}
        </div>
        {(c.characters.length > 0 || c.places.length > 0) && <p className="card-meta">{[...c.characters, ...c.places].join(' · ')}</p>}
        {(roles.get(c.path) ?? []).length > 0 && <PlantChips plants={roles.get(c.path)!} />}
        {c.body && <p className="outline-body">{c.body}</p>}
      </li>
    );
  };
  const unplaced = shown(unplacedCards(plan));
  return (
    <div className="outline">
      {plan.beats.length === 0 && plan.cards.length === 0 && <p className="hint">Add beats and scenes on the timeline, and they appear here in reading order.</p>}
      {acts(plan.beats).map((group, gi) => (
        <section key={gi}>
          {group.act && <h2>{group.act}</h2>}
          {group.beats.map(({ beat, index }) => (
            <div key={beat.name} className="outline-beat">
              <h3>{beat.name}</h3>
              {beat.note && <p className="hint">{beat.note}</p>}
              <ol>{cardsOf(index).map(item)}</ol>
            </div>
          ))}
        </section>
      ))}
      {unplaced.length > 0 && (
        <section>
          <h2>Not on the timeline</h2>
          <ol>{unplaced.map(item)}</ol>
        </section>
      )}
    </div>
  );
}

/* ---------- Dialogs ---------- */

function CardDialog({ book, plan, card, root, onPlan, onRename, onClose, onOpenSection, onWrite }: {
  book: Book; plan: Plan; card: Card; root: string; onPlan: PlanViewProps['onPlan'];
  onRename: (name: string) => void; onClose: () => void; onOpenSection: (id: string) => void; onWrite: () => void;
}) {
  const numbers = chapterNumbers(book);
  const set = (patch: Partial<Card>) => onPlan((p) => ({ ...p, cards: p.cards.map((c) => (c.path === card.path ? { ...c, ...patch } : c)) }));
  const [newPlant, setNewPlant] = useState('');
  const addPlant = () => {
    const name = newPlant.trim();
    if (!name) return;
    const existing = plan.entities.find((e) => e.kind === 'plant' && sameName(e.name, name));
    const entity = existing ?? newEntity(plan, 'plant', root, name, 'book', ['What is planted', 'How it pays off']);
    onPlan((p) => ({
      ...p,
      entities: existing ? p.entities : [...p.entities, entity],
      cards: p.cards.map((c) => (c.path === card.path && !c.plants.some((n) => sameName(n, entity.name)) ? { ...c, plants: [...c.plants, entity.name] } : c)),
    }));
    setNewPlant('');
  };
  const roles = plantRoles(plan).get(card.path) ?? [];
  const pickList = (key: 'characters' | 'places' | 'plants', kind: EntityKind, label: string) => {
    const options = [...new Set([...plan.entities.filter((e) => e.kind === kind).map((e) => e.name), ...card[key]])];
    return (
      <fieldset className="pick-list">
        <legend>{label}</legend>
        {kind === 'plant' && <p className="hint">Something set up here that a later scene calls back to. The first scene with a plant plants it; later ones are callbacks.</p>}
        {options.length === 0 && kind !== 'plant' && <span className="hint">None in the bible yet.</span>}
        {options.map((name) => (
          <label key={name} className={`chip${card[key].includes(name) ? ' on' : ''}`}>
            <input type="checkbox" checked={card[key].includes(name)}
              onChange={(e) => set({ [key]: e.target.checked ? [...card[key], name] : card[key].filter((n) => n !== name) })} />
            {kind === 'plant' && card[key].includes(name) && (roles.find((r) => sameName(r.name, name))?.callback ? '↩ ' : '🌱 ')}
            {name}
          </label>
        ))}
        {kind === 'plant' && (
          <span className="new-plant">
            <input aria-label="New plant" placeholder="New plant, e.g. The locket" value={newPlant} onChange={(e) => setNewPlant(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPlant(); } }} />
            <button type="button" disabled={!newPlant.trim()} onClick={addPlant}>Add</button>
          </span>
        )}
      </fieldset>
    );
  };
  const section = book.chapters.find((c) => c.id === card.section);
  const remove = () => {
    if (!confirm(`Delete the scene “${card.name}”? Its note is deleted too.`)) return;
    onPlan((p) => ({ ...p, cards: p.cards.filter((c) => c.path !== card.path) }));
    onClose();
  };
  return (
    <Modal title="Scene" onClose={onClose} wide>
      <div className="form">
        <label>Name<CommitInput value={card.name} onCommit={onRename} /></label>
        <div className="form-row">
          <label>Beat
            <select value={plan.beats.some((b) => b.name === card.beat) ? card.beat : ''} onChange={(e) => set({ beat: e.target.value })}>
              <option value="">Not placed</option>
              {plan.beats.map((b) => <option key={b.name}>{b.name}</option>)}
            </select>
          </label>
          <label>Plotline
            <select value={plan.plotlines.some((p) => p.name === card.plotline) ? card.plotline : ''} onChange={(e) => set({ plotline: e.target.value })}>
              <option value="">Not placed</option>
              {plan.plotlines.map((p) => <option key={p.name}>{p.name}</option>)}
            </select>
          </label>
        </div>
        <div className="form-row">
          <label>Begins<CommitInput value={card.start} onCommit={(v) => set({ start: v.trim() })} placeholder="e.g. 1890 or 1890-03-12" /></label>
          <label>Ends<CommitInput value={card.end} onCommit={(v) => set({ end: v.trim() })} placeholder="Leave empty for a single date" /></label>
        </div>
        <label>Description
          <textarea rows={7} value={card.body} onChange={(e) => set({ body: e.target.value })} placeholder="What happens, and why it matters." />
        </label>
        {pickList('characters', 'character', 'Characters')}
        {pickList('places', 'place', 'Places')}
        {pickList('plants', 'plant', 'Plants')}
        <label>Tags<CommitInput value={card.tags.join(', ')} onCommit={(v) => set({ tags: parseList(v) })} placeholder="comma-separated" /></label>
        <div className="form-row">
          <label>Written in
            <select value={section ? section.id : ''} onChange={(e) => set({ section: e.target.value })}>
              <option value="">Not written yet</option>
              {book.chapters.filter((c) => !isGenerated(c)).map((c) => <option key={c.id} value={c.id}>{displayTitle(c, numbers.get(c.id))}</option>)}
            </select>
          </label>
          {section ? <button onClick={() => onOpenSection(section.id)}>Open in manuscript</button> : <button onClick={onWrite}>Start a chapter</button>}
        </div>
        <div className="form-actions">
          <button className="link danger" onClick={remove}>Delete scene</button>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}

function LaneDialog({ plan, lane, onPlan, onRenamed, onClose }: {
  plan: Plan; lane: { kind: 'beat' | 'plotline'; name: string }; onPlan: PlanViewProps['onPlan']; onRenamed: (name: string) => void; onClose: () => void;
}) {
  const list = lane.kind === 'beat' ? plan.beats : plan.plotlines;
  const index = list.findIndex((x) => x.name === lane.name);
  if (index < 0) return null;
  const beat = lane.kind === 'beat' ? plan.beats[index] : null;
  const plotline = lane.kind === 'plotline' ? plan.plotlines[index] : null;
  const count = plan.cards.filter((c) => c[lane.kind] === lane.name).length;
  const setBeat = (patch: Partial<typeof plan.beats[number]>) => onPlan((p) => ({ ...p, beats: p.beats.map((b) => (b.name === lane.name ? { ...b, ...patch } : b)) }));
  const move = (delta: number) =>
    onPlan((p) => {
      const items = lane.kind === 'beat' ? [...p.beats] : [...p.plotlines];
      const j = index + delta;
      if (j < 0 || j >= items.length) return p;
      [items[index], items[j]] = [items[j], items[index]];
      return lane.kind === 'beat' ? { ...p, beats: items as Plan['beats'] } : { ...p, plotlines: items as Plan['plotlines'] };
    });
  const remove = () => {
    if (!confirm(`Remove the ${lane.kind} “${lane.name}”?${count ? ` Its ${count} scene${count === 1 ? '' : 's'} move to “Not on the timeline”.` : ''}`)) return;
    onPlan((p) => (lane.kind === 'beat' ? { ...p, beats: p.beats.filter((b) => b.name !== lane.name) } : { ...p, plotlines: p.plotlines.filter((x) => x.name !== lane.name) }));
    onClose();
  };
  const actNames = [...new Set(plan.beats.map((b) => b.act).filter(Boolean))];
  return (
    <Modal title={lane.kind === 'beat' ? 'Beat' : 'Plotline'} onClose={onClose}>
      <div className="form">
        <label>Name
          <CommitInput value={lane.name} onCommit={(v) => {
            const next = renameLane(plan, lane.kind, lane.name, v);
            onPlan(() => next);
            onRenamed((lane.kind === 'beat' ? next.beats : next.plotlines)[index].name);
          }} />
        </label>
        {beat && (
          <>
            <label>Act
              <CommitInput value={beat.act} list="acts" onCommit={(act) => setBeat({ act: act.trim() })} placeholder="Optional, e.g. Act I" />
              <datalist id="acts">{actNames.map((a) => <option key={a} value={a} />)}</datalist>
            </label>
            <label>What happens here<textarea rows={3} value={beat.note} onChange={(e) => setBeat({ note: e.target.value })} /></label>
          </>
        )}
        {plotline && (
          <label>Colour
            <input type="color" value={plotline.color} onChange={(e) => onPlan((p) => ({ ...p, plotlines: p.plotlines.map((x) => (x.name === lane.name ? { ...x, color: e.target.value } : x)) }))} />
          </label>
        )}
        <div className="form-actions">
          <button onClick={() => move(-1)} disabled={index === 0}>{lane.kind === 'beat' ? '← Earlier' : '↑ Up'}</button>
          <button onClick={() => move(1)} disabled={index === list.length - 1}>{lane.kind === 'beat' ? 'Later →' : '↓ Down'}</button>
          <button className="link danger" onClick={remove}>Remove</button>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}

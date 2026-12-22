import { useEffect, useState } from 'react';
import { addFieldsToKind, cardKey, ENTITY_KINDS, kindFields, moveField, newEntity, parseList, plantScenes, removeEntity, renameItem, sameName, sceneDates, type Entity, type EntityKind, type Plan, type Scope } from './plan';
import type { PlanSession } from './planfs';
import { BORN_FIELDS, DIED_FIELDS, isLiving, RELATION_TYPES, relationsOf, removeRelation, updateRelation, type RelationView } from './relations';
import { appearances } from './mentions';
import { chapterNumbers, displayTitle, type Book } from './model';
import { ENTRY_TEMPLATES } from './structures';
import { CommitInput } from './ui';

/** Characters, places or notes: a searchable list grouped by category, and the selected entry. */
export function Bible({ kind, book, plan, session, onPlan, onEditCard, open, onOpenSection }: {
  kind: EntityKind;
  book: Book;
  plan: Plan;
  session: PlanSession;
  onPlan: (fn: (p: Plan) => Plan) => void;
  onEditCard: (path: string) => void;
  /** The entry to show first. */
  open?: string;
  onOpenSection: (id: string) => void;
}) {
  const info = ENTITY_KINDS[kind];
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(open ?? null);
  const entries = plan.entities.filter((e) => e.kind === kind);
  const shown = entries.filter((e) => {
    const q = query.trim().toLowerCase();
    return !q || [e.name, e.category, e.body, ...e.tags, ...e.fields.map((f) => f.value)].some((s) => s.toLowerCase().includes(q));
  });
  const groups = [...new Set(shown.map((e) => e.category))].sort((a, b) => (a ? (b ? a.localeCompare(b) : -1) : 1));
  const current = entries.find((e) => e.path === selected) ?? null;
  const series = session.seriesName;

  const create = (scope: Scope) => {
    const template = ENTRY_TEMPLATES.find((t) => t.kind === kind)!;
    const entity = newEntity(plan, kind, session.root(scope), `New ${info.label.toLowerCase()}`, scope, template.fields);
    onPlan((p) => ({ ...p, entities: [...p.entities, entity] }));
    setSelected(entity.path);
  };

  return (
    <div className="bible">
      <aside className="bible-list">
        <input type="search" placeholder={`Search ${info.plural.toLowerCase()}`} aria-label={`Search ${info.plural.toLowerCase()}`} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="bible-new">
          <button onClick={() => create('book')}>New {info.label.toLowerCase()}</button>
          {series && <button onClick={() => create('series')} title={`Shared by every book in the ${series} series`}>New in series</button>}
        </div>
        {entries.length === 0 && <p className="hint">No {info.plural.toLowerCase()} yet.</p>}
        {groups.map((g) => (
          <section key={g}>
            <h3>{g || 'Uncategorised'}</h3>
            <ul>
              {shown.filter((e) => e.category === g).map((e) => (
                <li key={e.path}>
                  <button className={e.path === selected ? 'on' : ''} onClick={() => setSelected(e.path)}>
                    {e.name}
                    {e.scope === 'series' && <span className="badge">Series</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </aside>
      {current ? (
        <EntryEditor key={current.path} entry={current} book={book} onOpenSection={onOpenSection} plan={plan} session={session} onPlan={onPlan} onEditCard={onEditCard}
          onSelect={setSelected} onDeleted={() => setSelected(null)} />
      ) : (
        <p className="hint bible-empty">Choose {info.label === 'Place' ? 'a place' : `a ${info.label.toLowerCase()}`} or make a new one. Each is a note in your book’s Planning folder{series ? ', or in the series bible shared by the series' : ''}.</p>
      )}
    </div>
  );
}

function EntryEditor({ entry, book, onOpenSection, plan, session, onPlan, onEditCard, onSelect, onDeleted }: {
  entry: Entity;
  book: Book;
  onOpenSection: (id: string) => void;
  plan: Plan;
  session: PlanSession;
  onPlan: (fn: (p: Plan) => Plan) => void;
  onEditCard: (path: string) => void;
  /** Show another entry (after a rename, or one this entry is related to). */
  onSelect: (path: string) => void;
  onDeleted: () => void;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [newField, setNewField] = useState('');
  const [dragging, setDragging] = useState<number | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    if (entry.image) session.imageUrl(entry.image).then((u) => live && setImageUrl(u));
    else setImageUrl(null);
    return () => void (live = false);
  }, [entry.image, session]);

  const set = (patch: Partial<Entity>) => onPlan((p) => ({ ...p, entities: p.entities.map((e) => (e.path === entry.path ? { ...e, ...patch } : e)) }));
  const setField = (i: number, value: string) => set({ fields: entry.fields.map((f, j) => (j === i ? { ...f, value } : f)) });
  /** New fields go to every entry of this kind, so all characters (or places…) share them. */
  const addFields = (keys: string[]) => {
    const add = keys.map((k) => k.trim()).filter((k) => k && !/^(type|category|image|tags|aliases|cssclasses|relationships)$/i.test(k));
    if (add.length) onPlan((p) => addFieldsToKind(p, entry.kind, add));
  };
  const shared = kindFields(plan, entry.kind);
  const missing = plan.entities.filter((e) => e.kind === entry.kind && shared.some((k) => !e.fields.some((f) => sameName(f.key, k)))).length;
  // A character's birth and death are shown on their own, above the other details.
  const isLife = (key: string) => entry.kind === 'character' && [...BORN_FIELDS, ...DIED_FIELDS].some((n) => sameName(n, key));
  const lifeField = (names: string[]) => entry.fields.map((f, i) => ({ f, i })).find(({ f }) => names.some((n) => sameName(f.key, n)));
  /** Set Born or Died, adding the field (empty for the other characters, as any new field) if it is new. */
  const setLife = (names: string[], value: string) => {
    const at = lifeField(names);
    if (at) return setField(at.i, value);
    if (!value) return;
    onPlan((p) => {
      const withField = addFieldsToKind(p, 'character', [names[0]]);
      return { ...withField, entities: withField.entities.map((e) => (e.path === entry.path ? { ...e, fields: e.fields.map((f) => (sameName(f.key, names[0]) ? { ...f, value } : f)) } : e)) };
    });
  };
  const listKey = cardKey(entry.kind);
  const move = (from: number, to: number) => onPlan((p) => moveField(p, entry.path, from, to));
  const kindPlural = ENTITY_KINDS[entry.kind].plural.toLowerCase();
  // Plants list their scenes in story order: where it is planted, then each callback.
  const scenes = entry.kind === 'plant' ? plantScenes(plan, entry.name) : listKey ? plan.cards.filter((c) => c[listKey].some((n) => sameName(n, entry.name))) : [];
  const categories = [...new Set(plan.entities.filter((e) => e.kind === entry.kind && e.category).map((e) => e.category))];

  const rename = (name: string) => {
    const next = renameItem(plan, entry.path, name);
    onPlan(() => next);
    onSelect(next.entities[plan.entities.indexOf(entry)].path);
  };
  const remove = () => {
    if (!confirm(`Delete “${entry.name}”? Its note is deleted, and scenes${entry.kind === 'character' ? ' and relationships' : ''} no longer list it.`)) return;
    onPlan((p) => removeEntity(p, entry.path));
    onDeleted();
  };
  const chooseImage = async (file: File) => {
    try {
      set({ image: await session.addImage(entry.scope, file) });
      setError('');
    } catch (err) {
      setError(`Could not add the image: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div className="entry form">
      <div className="entry-head">
        <div className="entry-image">
          {imageUrl ? <img src={imageUrl} alt="" /> : <span className="hint">No image</span>}
          <label className="button">
            {entry.image ? 'Change image' : 'Add image'}
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) chooseImage(f); }} />
          </label>
          {entry.image && <button className="link" onClick={() => set({ image: '' })}>Remove image</button>}
        </div>
        <div className="entry-main">
          <label>Name<CommitInput className="entry-name" value={entry.name} onCommit={rename} /></label>
          <p className="hint">{entry.scope === 'series' ? `In the ${session.seriesName} series bible` : 'In this book'} · {entry.path}</p>
          <div className="form-row">
            <label>Category
              <CommitInput value={entry.category} list={`categories-${entry.kind}`} onCommit={(category) => set({ category: category.trim() })} placeholder="e.g. Main cast" />
              <datalist id={`categories-${entry.kind}`}>{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label>Tags<CommitInput value={entry.tags.join(', ')} onCommit={(v) => set({ tags: parseList(v) })} placeholder="comma-separated" /></label>
          </div>
          <label>Also known as<CommitInput value={entry.aliases.join(', ')} onCommit={(v) => set({ aliases: parseList(v) })} placeholder="Nicknames and other names, comma-separated" /></label>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      {entry.kind === 'character' && (() => {
        const born = lifeField(BORN_FIELDS), died = lifeField(DIED_FIELDS);
        const living = isLiving(died?.f.value ?? '');
        return (
          <fieldset className="fields life">
            <legend>Life</legend>
            <div className="form-row">
              <label>Born<CommitInput value={born?.f.value ?? ''} placeholder="Year or date, e.g. 1890 or 1890-03-12" onCommit={(v) => setLife(BORN_FIELDS, v.trim())} /></label>
              <label>Died<CommitInput value={living ? '' : died?.f.value ?? ''} disabled={living} placeholder={living ? 'Still alive' : 'Year or date'} onCommit={(v) => setLife(DIED_FIELDS, v.trim())} /></label>
              <label className="check living"><input type="checkbox" checked={living} onChange={(e) => setLife(DIED_FIELDS, e.target.checked ? 'present' : '')} />Still alive (present)</label>
            </div>
          </fieldset>
        );
      })()}

      <fieldset className="fields">
        <legend>Details</legend>
        {entry.fields.length > 1 && <p className="hint">Drag ⠿ or use the arrows to reorder. A new field, and the order, apply to all {kindPlural}.</p>}
        {missing > 0 && (
          <p className="hint">
            {missing} {missing === 1 ? ENTITY_KINDS[entry.kind].label.toLowerCase() : kindPlural} {missing === 1 ? 'is' : 'are'} missing fields others have.{' '}
            <button className="link" onClick={() => addFields(shared)}>Give all {kindPlural} the same fields</button>
          </p>
        )}
        {entry.fields.map((f, i) => ({ f, i })).filter(({ f }) => !isLife(f.key)).map(({ f, i }, k, shown) => (
          <div key={f.key} className={`field-row${dragging === i ? ' dragging' : ''}`}
            onDragOver={(e) => { if (dragging !== null) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (dragging !== null) move(dragging, i); setDragging(null); }}>
            <span className="grip" draggable title="Drag to reorder" aria-hidden
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.key); setDragging(i); }}
              onDragEnd={() => setDragging(null)}>⠿</span>
            <label>{f.key}<textarea rows={1} value={f.value} onChange={(e) => setField(i, e.target.value)} /></label>
            <button className="link" aria-label={`Move ${f.key} up`} disabled={k === 0} onClick={() => move(i, shown[k - 1].i)}>↑</button>
            <button className="link" aria-label={`Move ${f.key} down`} disabled={k === shown.length - 1} onClick={() => move(i, shown[k + 1].i)}>↓</button>
            <button className="link" aria-label={`Remove ${f.key}`} onClick={() => set({ fields: entry.fields.filter((_x, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <div className="form-row">
          <form onSubmit={(e) => { e.preventDefault(); addFields([newField]); setNewField(''); }}>
            <input aria-label="New field name" placeholder="New field" value={newField} onChange={(e) => setNewField(e.target.value)} />
            <button type="submit" disabled={!newField.trim()}>Add field</button>
          </form>
          <select aria-label="Add fields from a template" value="" onChange={(e) => { const t = ENTRY_TEMPLATES[Number(e.target.value)]; if (t) addFields(t.fields); }}>
            <option value="">Add fields from a template…</option>
            {ENTRY_TEMPLATES.map((t, i) => t.kind === entry.kind && t.fields.length > 0 && <option key={i} value={i}>{t.name}</option>)}
          </select>
        </div>
      </fieldset>

      {entry.kind === 'character' && <Relationships entry={entry} plan={plan} onPlan={onPlan} onSelect={onSelect} />}

      <label>Description<textarea rows={8} value={entry.body} onChange={(e) => set({ body: e.target.value })} /></label>

      {listKey && (
        <section className="appears">
          <h3>{entry.kind === 'plant' ? 'Planted and called back' : 'Scenes'}</h3>
          {scenes.length ? (
            <ul>{scenes.map((c, i) => (
              <li key={c.path}>
                {entry.kind === 'plant' && <span className={`plant-role${i ? ' callback' : ''}`}>{i ? 'Callback' : 'Planted'}</span>}
                <button className="link" onClick={() => onEditCard(c.path)}>{c.name}</button> <span className="hint">{[c.beat, c.plotline, sceneDates(c)].filter(Boolean).join(' · ')}</span>
              </li>
            ))}</ul>
          ) : <p className="hint">Not in any scene yet. Add it from a scene card.</p>}
          {entry.kind === 'plant' && scenes.length === 1 && <p className="hint plant-open">Planted but not called back yet.</p>}
        </section>
      )}
      <MentionedIn entry={entry} book={book} onOpenSection={onOpenSection} />
      <div className="form-actions">
        <button className="link danger" onClick={remove}>Delete {ENTITY_KINDS[entry.kind].label.toLowerCase()}</button>
      </div>
    </div>
  );
}

/** A character's ties to others, its own and those kept in the other character's note. */
function Relationships({ entry, plan, onPlan, onSelect }: {
  entry: Entity;
  plan: Plan;
  onPlan: (fn: (p: Plan) => Plan) => void;
  onSelect: (path: string) => void;
}) {
  const [who, setWho] = useState('');
  const [type, setType] = useState('');
  const views = relationsOf(plan, entry);
  const others = plan.entities.filter((e) => e.kind === 'character' && e !== entry);
  const find = (name: string) => others.find((e) => sameName(e.name, name));
  const edit = (v: RelationView, patch: Parameters<typeof updateRelation>[2]) => onPlan((p) => updateRelation(p, v, patch));
  const add = () => {
    if (!who) return;
    onPlan((p) => ({
      ...p,
      entities: p.entities.map((e) => (e.path === entry.path ? { ...e, relationships: [...e.relationships, { to: who, type: type.trim(), from: '', until: '', note: '' }] } : e)),
    }));
    setWho('');
    setType('');
  };
  return (
    <fieldset className="fields relations">
      <legend>Relationships</legend>
      <datalist id="relation-types">{[...new Set(RELATION_TYPES.map((t) => t.label))].map((t) => <option key={t} value={t} />)}</datalist>
      {views.length > 0 && <p className="hint">Each line reads “<em>name</em> is {entry.name}’s <em>relationship</em>”. Dates are optional; the map can show a single year.</p>}
      {views.map((v) => {
        const other = find(v.other);
        return (
          <div key={`${v.owner}#${v.index}`} className="relation-row">
            {other ? <button className="link" onClick={() => onSelect(other.path)}>{v.other}</button> : <span title="No character note has this name">{v.other} <span className="hint">(missing)</span></span>}
            <CommitInput aria-label={`What ${v.other} is to ${entry.name}`} list="relation-types" placeholder="Relationship" value={v.type} onCommit={(t) => edit(v, { type: t.trim() })} />
            <CommitInput aria-label="From" placeholder="From" className="year" value={v.from} onCommit={(t) => edit(v, { from: t.trim() })} />
            <CommitInput aria-label="Until" placeholder="Until" className="year" value={v.until} onCommit={(t) => edit(v, { until: t.trim() })} />
            <CommitInput aria-label="Note" placeholder="Note" value={v.note} onCommit={(t) => edit(v, { note: t.trim() })} />
            <button className="link" aria-label={`Remove the relationship with ${v.other}`} onClick={() => onPlan((p) => removeRelation(p, v))}>✕</button>
          </div>
        );
      })}
      {others.length > 0 ? (
        <form className="relation-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <select aria-label="Related character" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Add a relationship with…</option>
            {others.map((e) => <option key={e.path} value={e.name}>{e.name}</option>)}
          </select>
          <input aria-label="Relationship" list="relation-types" placeholder="is their… (e.g. Parent)" value={type} onChange={(e) => setType(e.target.value)} />
          <button type="submit" disabled={!who}>Add</button>
        </form>
      ) : <p className="hint">Add another character to relate them.</p>}
    </fieldset>
  );
}

/** Sections of the manuscript that name the entry (or one of its other names). */
function MentionedIn({ entry, book, onOpenSection }: { entry: Entity; book: Book; onOpenSection: (id: string) => void }) {
  const found = appearances(book, entry);
  const numbers = chapterNumbers(book);
  return (
    <section className="appears">
      <h3>Mentioned in</h3>
      {found.length ? (
        <ul>{found.map(({ chapter, count }) => (
          <li key={chapter.id}><button className="link" onClick={() => onOpenSection(chapter.id)}>{displayTitle(chapter, numbers.get(chapter.id))}</button> <span className="hint">{count}×</span></li>
        ))}</ul>
      ) : <p className="hint">Not named in the manuscript yet{entry.aliases.length ? ' (by name or by its other names)' : ''}.</p>}
    </section>
  );
}

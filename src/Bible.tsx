import { useEffect, useState } from 'react';
import { allPaths, ENTITY_KINDS, notePath, parseList, renameItem, sameName, type Entity, type EntityKind, type Plan, type Scope } from './plan';
import type { PlanSession } from './planfs';
import { ENTRY_TEMPLATES } from './structures';
import { CommitInput } from './ui';

/** Characters, places or notes: a searchable list grouped by category, and the selected entry. */
export function Bible({ kind, plan, session, onPlan, onEditCard }: {
  kind: EntityKind;
  plan: Plan;
  session: PlanSession;
  onPlan: (fn: (p: Plan) => Plan) => void;
  onEditCard: (path: string) => void;
}) {
  const info = ENTITY_KINDS[kind];
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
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
    const path = notePath(`${session.root(scope)}/${info.folder}`, `New ${info.label.toLowerCase()}`, allPaths(plan));
    const entity: Entity = {
      kind, scope, path, name: path.slice(path.lastIndexOf('/') + 1, -3), category: '', image: '', tags: [],
      fields: template.fields.map((key) => ({ key, value: '' })), body: '',
    };
    onPlan((p) => ({ ...p, entities: [...p.entities, entity] }));
    setSelected(path);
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
        <EntryEditor key={current.path} entry={current} plan={plan} session={session} onPlan={onPlan} onEditCard={onEditCard}
          onRenamed={setSelected} onDeleted={() => setSelected(null)} />
      ) : (
        <p className="hint bible-empty">Choose {info.label === 'Place' ? 'a place' : `a ${info.label.toLowerCase()}`} or make a new one. Each is a note in your book’s Planning folder{series ? ', or in the series bible shared by the series' : ''}.</p>
      )}
    </div>
  );
}

function EntryEditor({ entry, plan, session, onPlan, onEditCard, onRenamed, onDeleted }: {
  entry: Entity;
  plan: Plan;
  session: PlanSession;
  onPlan: (fn: (p: Plan) => Plan) => void;
  onEditCard: (path: string) => void;
  onRenamed: (path: string) => void;
  onDeleted: () => void;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [newField, setNewField] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    if (entry.image) session.imageUrl(entry.image).then((u) => live && setImageUrl(u));
    else setImageUrl(null);
    return () => void (live = false);
  }, [entry.image, session]);

  const set = (patch: Partial<Entity>) => onPlan((p) => ({ ...p, entities: p.entities.map((e) => (e.path === entry.path ? { ...e, ...patch } : e)) }));
  const setField = (i: number, value: string) => set({ fields: entry.fields.map((f, j) => (j === i ? { ...f, value } : f)) });
  const addFields = (keys: string[]) => {
    const have = new Set(entry.fields.map((f) => f.key.toLowerCase()));
    const add = keys.map((k) => k.trim()).filter((k) => k && !have.has(k.toLowerCase()) && !/^(type|category|image|tags|aliases|cssclasses)$/i.test(k));
    if (add.length) set({ fields: [...entry.fields, ...add.map((key) => ({ key, value: '' }))] });
  };
  const listKey = entry.kind === 'character' ? 'characters' : entry.kind === 'place' ? 'places' : null;
  const scenes = listKey ? plan.cards.filter((c) => c[listKey].some((n) => sameName(n, entry.name))) : [];
  const categories = [...new Set(plan.entities.filter((e) => e.kind === entry.kind && e.category).map((e) => e.category))];

  const rename = (name: string) => {
    const next = renameItem(plan, entry.path, name);
    onPlan(() => next);
    onRenamed(next.entities[plan.entities.indexOf(entry)].path);
  };
  const remove = () => {
    if (!confirm(`Delete “${entry.name}”? Its note is deleted, and scenes no longer list it.`)) return;
    onPlan((p) => ({
      ...p,
      entities: p.entities.filter((e) => e.path !== entry.path),
      cards: listKey ? p.cards.map((c) => ({ ...c, [listKey]: c[listKey].filter((n) => !sameName(n, entry.name)) })) : p.cards,
    }));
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
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <fieldset className="fields">
        <legend>Details</legend>
        {entry.fields.map((f, i) => (
          <div key={f.key} className="field-row">
            <label>{f.key}<textarea rows={1} value={f.value} onChange={(e) => setField(i, e.target.value)} /></label>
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

      <label>Description<textarea rows={8} value={entry.body} onChange={(e) => set({ body: e.target.value })} /></label>

      {listKey && (
        <section className="appears">
          <h3>Scenes</h3>
          {scenes.length ? (
            <ul>{scenes.map((c) => <li key={c.path}><button className="link" onClick={() => onEditCard(c.path)}>{c.name}</button> <span className="hint">{[c.beat, c.plotline].filter(Boolean).join(' · ')}</span></li>)}</ul>
          ) : <p className="hint">Not in any scene yet. Add it from a scene card.</p>}
        </section>
      )}
      <div className="form-actions">
        <button className="link danger" onClick={remove}>Delete {ENTITY_KINDS[entry.kind].label.toLowerCase()}</button>
      </div>
    </div>
  );
}

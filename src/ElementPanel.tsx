import { useEffect, useState } from 'react';
import { mentionedIn, type Matcher } from './mentions';
import type { Chapter } from './model';
import { ENTITY_KINDS, type Entity, type Plan } from './plan';
import type { PlanSession } from './planfs';
import { relationsOf } from './relations';

/**
 * The side panel's story elements: the ones named in the open section, and the details of
 * one, opened by clicking its name in the text.
 */
export function ElementPanel({ chapter, plan, matcher, session, focus, onFocus, onOpen }: {
  chapter: Chapter | undefined;
  plan: Plan;
  matcher: Matcher;
  session: PlanSession;
  focus: string | null;
  onFocus: (path: string | null) => void;
  /** Open the entry in its story elements list, to edit it. */
  onOpen: (entity: Entity) => void;
}) {
  const entity = plan.entities.find((e) => e.path === focus);
  if (entity) return <ElementCard entity={entity} plan={plan} session={session} onBack={() => onFocus(null)} onOpen={() => onOpen(entity)} onFocus={onFocus} />;
  const here = chapter ? mentionedIn(chapter, matcher) : [];
  return (
    <div className="element-panel">
      <h3>In this section</h3>
      {!plan.entities.length ? (
        <p className="hint">Story elements you create (characters, places, objects…) are highlighted when you name them in the text. Click a name to see its details here.</p>
      ) : here.length ? (
        <ul className="element-list">
          {here.map(({ entity: e, count }) => (
            <li key={e.path}>
              <button onClick={() => onFocus(e.path)}>
                <span className={`kind-dot kind-${e.kind}`} aria-hidden />
                <span className="name">{e.name}</span>
                <span className="hint">{ENTITY_KINDS[e.kind].label} · {count}×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">No story elements are named in this section yet. Type the first letters of one to insert it with Tab.</p>
      )}
    </div>
  );
}

function ElementCard({ entity, plan, session, onBack, onOpen, onFocus }: {
  entity: Entity;
  plan: Plan;
  session: PlanSession;
  onBack: () => void;
  onOpen: () => void;
  onFocus: (path: string) => void;
}) {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (entity.image) session.imageUrl(entity.image).then((u) => live && setImg(u));
    else setImg(null);
    return () => void (live = false);
  }, [entity.image, session]);
  const fields = entity.fields.filter((f) => f.value.trim());
  const rels = entity.kind === 'character' ? relationsOf(plan, entity) : [];
  const find = (name: string) => plan.entities.find((e) => e.kind === 'character' && e.name.toLowerCase() === name.toLowerCase());
  return (
    <div className="element-panel element-card">
      <button className="link back" onClick={onBack}>← In this section</button>
      <header>
        {img ? <img src={img} alt="" /> : <span className={`avatar kind-${entity.kind}`} aria-hidden>{entity.name.charAt(0)}</span>}
        <div>
          <h3>{entity.name}</h3>
          <p className="hint">{ENTITY_KINDS[entity.kind].label}{entity.category ? ` · ${entity.category}` : ''}</p>
          {entity.aliases.length > 0 && <p className="hint">Also: {entity.aliases.join(', ')}</p>}
        </div>
      </header>
      {entity.tags.length > 0 && <p className="chips">{entity.tags.map((t) => <span key={t} className="chip">#{t}</span>)}</p>}
      {fields.length > 0 && (
        <dl>
          {fields.map((f) => <div key={f.key}><dt>{f.key}</dt><dd>{f.value}</dd></div>)}
        </dl>
      )}
      {entity.body && <p className="element-body">{entity.body.length > 700 ? `${entity.body.slice(0, 700)}…` : entity.body}</p>}
      {rels.length > 0 && (
        <>
          <h4>Relationships</h4>
          <ul className="rel-list">
            {rels.map((r) => {
              const other = find(r.other);
              return (
                <li key={`${r.owner}#${r.index}`}>
                  {other ? <button className="link" onClick={() => onFocus(other.path)}>{r.other}</button> : r.other}
                  <span className="hint"> · {r.type || 'related'}{r.from || r.until ? ` (${r.from}–${r.until})` : ''}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <button onClick={onOpen}>Edit {ENTITY_KINDS[entity.kind].label.toLowerCase()}</button>
    </div>
  );
}

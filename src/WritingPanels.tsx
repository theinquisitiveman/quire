import type { Editor } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { listComments, resolveComment, setCommentNote } from './comments';
import type { Folder } from './folders';
import { escapeHtml, isGenerated, wordCount, type Book, type Chapter } from './model';
import { dailyWords, today, type Plan, type StashItem, type Todo } from './plan';
import { diffParagraphs, listVersions, readVersion, saveVersion, type Version } from './versions';

/* ---------- Notes: the section's notes, its comments and the stash ---------- */

export function NotesPanel({ chapter, editor, plan, onChapter, onPlan }: {
  chapter: Chapter | undefined;
  editor: Editor | null;
  plan: Plan;
  onChapter: (patch: Partial<Chapter>) => void;
  onPlan: (fn: (p: Plan) => Plan) => void;
}) {
  const comments = editor && !editor.isDestroyed ? listComments(editor) : [];
  const removeStash = (i: number) => onPlan((p) => ({ ...p, stash: p.stash.filter((_s, j) => j !== i) }));
  const insert = (item: StashItem, i: number) => {
    if (!editor) return;
    const html = item.text.split(/\n{2,}/).map((para) => `<p>${escapeHtml(para.trim())}</p>`).join('');
    editor.chain().focus().insertContent(html).run();
    removeStash(i);
  };
  return (
    <div className="side-section">
      {chapter && !isGenerated(chapter) && (
        <label className="stacked">Notes for this section
          <textarea rows={6} value={chapter.notes ?? ''} placeholder="Ideas, reminders, research… Kept in the section’s note, never printed."
            onChange={(e) => onChapter({ notes: e.target.value })} />
        </label>
      )}
      <h3>Comments</h3>
      {comments.length ? (
        <ul className="comment-list">
          {comments.map((c) => (
            <li key={`${c.from}-${c.to}`}>
              <button className="quote" title="Show in the text" onClick={() => editor?.chain().focus().setTextSelection({ from: c.from, to: c.to }).scrollIntoView().run()}>“{c.text.length > 90 ? `${c.text.slice(0, 90)}…` : c.text}”</button>
              <CommentNote value={c.note} onCommit={(note) => editor && setCommentNote(editor, c, note)} />
              <button className="link" onClick={() => editor && resolveComment(editor, c)}>Resolve</button>
            </li>
          ))}
        </ul>
      ) : <p className="hint">Select a passage and press 💬 to comment on it. Comments are kept in the note as <code>==passage==%%comment%%</code> and never printed.</p>}
      <h3>Stash</h3>
      {plan.stash.length ? (
        <ul className="stash-list">
          {plan.stash.map((s, i) => (
            <li key={i}>
              <p className="hint">{s.date}{s.from ? ` · from ${s.from}` : ''}</p>
              <p className="stash-text">{s.text.length > 300 ? `${s.text.slice(0, 300)}…` : s.text}</p>
              <div className="row">
                <button disabled={!editor} onClick={() => insert(s, i)}>Insert at cursor</button>
                <button className="link danger" onClick={() => removeStash(i)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="hint">Select a passage and press ⤓ to cut it to the stash. It waits in Planning/Stash.md until you put it back.</p>}
    </div>
  );
}

function CommentNote({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <textarea rows={2} aria-label="Comment" placeholder="Write a comment…" value={draft} autoFocus={!value}
    onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== value && onCommit(draft.trim())} />;
}

/* ---------- Goals and daily progress ---------- */

const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00`).getTime() - new Date(`${a}T00:00`).getTime()) / 86_400_000);

export function GoalsPanel({ book, plan, chapter, onBook, onChapter }: {
  book: Book;
  plan: Plan;
  chapter: Chapter | undefined;
  onBook: (patch: Partial<Book>) => void;
  onChapter: (patch: Partial<Chapter>) => void;
}) {
  const total = book.chapters.reduce((n, c) => n + (isGenerated(c) ? 0 : wordCount(c.html)), 0);
  const days = plan.progress ? dailyWords(plan.progress) : [];
  const now = today();
  const todayWords = days.find((d) => d.date === now)?.words ?? 0;
  const left = book.goal ? Math.max(0, book.goal - total) : 0;
  const daysLeft = book.deadline ? daysBetween(now, book.deadline) : null;
  const perDay = daysLeft && daysLeft > 0 ? Math.ceil(left / daysLeft) : null;
  const last = Array.from({ length: 14 }, (_x, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const date = today(d);
    return { date, words: Math.max(0, days.find((x) => x.date === date)?.words ?? 0) };
  });
  const max = Math.max(perDay ?? 0, ...last.map((d) => d.words), 1);
  let streak = 0;
  for (let i = last.length - 1; i >= 0; i--) {
    if (last[i].words > 0) streak++;
    else if (i !== last.length - 1) break;
  }
  const chWords = chapter ? wordCount(chapter.html) : 0;
  const bar = (value: number, goal: number) => <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={value}><span style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} /></div>;

  return (
    <div className="side-section goals">
      <h3>Book</h3>
      <div className="form-row">
        <label className="stacked">Word goal<input type="number" min={0} step={1000} value={book.goal ?? ''} placeholder="e.g. 80000" onChange={(e) => onBook({ goal: Math.max(0, Math.round(Number(e.target.value))) || undefined })} /></label>
        <label className="stacked">Deadline<input type="date" value={book.deadline ?? ''} onChange={(e) => onBook({ deadline: e.target.value || undefined })} /></label>
      </div>
      {book.goal ? (
        <>
          {bar(total, book.goal)}
          <p className="goal-line"><strong>{total.toLocaleString()}</strong> of {book.goal.toLocaleString()} words · {Math.round((total / book.goal) * 100)}%</p>
          {daysLeft !== null && (
            <p className="hint">{daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left${perDay ? ` · ${perDay.toLocaleString()} words a day to finish on time` : ''}` : daysLeft === 0 ? 'Due today.' : `The deadline passed ${-daysLeft} day${daysLeft === -1 ? '' : 's'} ago.`}</p>
          )}
        </>
      ) : <p className="hint">Set a word goal (and a deadline) to see how far along the book is and how much to write each day.</p>}

      <h3>Daily writing</h3>
      <p className="goal-line"><strong>{todayWords.toLocaleString()}</strong> words today{streak > 1 ? ` · ${streak}-day streak` : ''}</p>
      <svg className="day-chart" viewBox="0 0 280 90" role="img" aria-label="Words written on each of the last 14 days">
        {perDay && <line x1="0" x2="280" y1={80 - (perDay / max) * 70} y2={80 - (perDay / max) * 70} className="target" />}
        {last.map((d, i) => (
          <g key={d.date}>
            <title>{`${d.date}: ${d.words.toLocaleString()} words`}</title>
            <rect x={i * 20 + 3} width={14} y={80 - (d.words / max) * 70} height={Math.max(d.words ? 2 : 0, (d.words / max) * 70)} rx={3} className={d.date === now ? 'today' : ''} />
          </g>
        ))}
        <line x1="0" x2="280" y1="80.5" y2="80.5" className="axis" />
      </svg>
      <p className="hint">The last 14 days{perDay ? '; the line is what you need each day' : ''}. Counted from the book’s total, so cutting words shows as a quiet day.</p>

      {chapter && !isGenerated(chapter) && (
        <>
          <h3>This section</h3>
          <label className="stacked">Word goal<input type="number" min={0} step={500} value={chapter.goal ?? ''} placeholder="e.g. 3000" onChange={(e) => onChapter({ goal: Math.max(0, Math.round(Number(e.target.value))) || undefined })} /></label>
          {chapter.goal ? <>{bar(chWords, chapter.goal)}<p className="goal-line"><strong>{chWords.toLocaleString()}</strong> of {chapter.goal.toLocaleString()} words</p></> : <p className="hint">{chWords.toLocaleString()} words so far.</p>}
        </>
      )}
    </div>
  );
}

/* ---------- Version history ---------- */

export function HistoryPanel({ folder, book, chapter, onRestore }: {
  folder: Folder;
  book: Book;
  chapter: Chapter | undefined;
  onRestore: (id: string, patch: { title: string; html: string }) => void;
}) {
  const [list, setList] = useState<{ id: string; at: Date }[] | null>(null);
  const [open, setOpen] = useState<Version | null>(null);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const refresh = () => listVersions(folder, book.dir).then(setList, (e) => setError(String(e)));
  useEffect(() => void refresh(), [folder, book.dir]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    try {
      const v = await saveVersion(folder, book, label.trim() || 'Saved by hand');
      setLabel('');
      await refresh();
      setOpen(v);
    } catch (e) {
      setError(`Could not save a version: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const old = open && chapter ? open.sections.find((s) => s.id === chapter.id) : undefined;
  const diff = old && chapter ? diffParagraphs(old.html, chapter.html) : [];
  const changed = diff.some((d) => d.kind !== 'same') || (old && chapter && old.title !== chapter.title);

  return (
    <div className="side-section history">
      <form className="form-row" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input aria-label="Version name" placeholder="Name this version (optional)" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button type="submit">Save version</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="hint">A version is also kept each day you open the book. The last 60 are kept, in Planning/Versions.</p>
      {list === null ? <p className="hint">Loading…</p> : !list.length ? <p className="hint">No versions yet.</p> : (
        <ul className="version-list">
          {list.map((v) => (
            <li key={v.id}>
              <button className={open?.id === v.id ? 'on' : ''} onClick={async () => setOpen(await readVersion(folder, book.dir, v.id))}>
                {v.at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className="version">
          <h3>{open.label} · {new Date(open.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</h3>
          <p className="hint">{open.words.toLocaleString()} words then.</p>
          {!chapter || isGenerated(chapter) ? <p className="hint">Open a section to compare it with this version.</p> : !old ? (
            <p className="hint">This section did not exist in this version.</p>
          ) : !changed ? (
            <p className="hint">This section is the same as in this version.</p>
          ) : (
            <>
              <div className="diff" aria-label="Changes since this version">
                {old.title !== chapter.title && <p className="removed">Title: {old.title}</p>}
                {diff.map((d, i) => d.kind === 'same' ? null : <p key={i} className={d.kind}>{d.text}</p>)}
              </div>
              <p className="hint">Red is in the version but not now; green is new since.</p>
              <button onClick={() => { if (confirm('Replace this section’s text with this version? You can undo it by restoring a later version.')) onRestore(chapter.id, { title: old.title, html: old.html }); }}>Restore this section</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- To-do ---------- */

export function TodoView({ todos, onPlan }: { todos: Todo[]; onPlan: (fn: (p: Plan) => Plan) => void }) {
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const set = (fn: (t: Todo[]) => Todo[]) => onPlan((p) => ({ ...p, todos: fn(p.todos) }));
  const now = today();
  const order = todos.map((t, i) => ({ t, i })).sort((a, b) => Number(a.t.done) - Number(b.t.done) || (a.t.due || '9999').localeCompare(b.t.due || '9999') || a.i - b.i);
  return (
    <div className="todo-view">
      <div className="plan-bar"><h2 className="view-title">To-do</h2><span className="hint">Kept in Planning/To-do.md as Obsidian tasks.</span></div>
      <form className="todo-add" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; set((t) => [...t, { text: text.trim(), due, done: false }]); setText(''); setDue(''); }}>
        <input aria-label="New task" placeholder="Add a task, e.g. Rewrite the opening" value={text} onChange={(e) => setText(e.target.value)} />
        <input type="date" aria-label="Due" value={due} onChange={(e) => setDue(e.target.value)} />
        <button type="submit" className="primary" disabled={!text.trim()}>Add</button>
      </form>
      {todos.length === 0 ? <p className="hint todo-empty">Nothing to do yet.</p> : (
        <ul className="todo-list">
          {order.map(({ t, i }) => (
            <li key={i} className={`${t.done ? 'done' : ''}${!t.done && t.due && t.due < now ? ' overdue' : ''}`}>
              <label>
                <input type="checkbox" checked={t.done} onChange={(e) => set((all) => all.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
                <span>{t.text}</span>
              </label>
              <input type="date" aria-label={`Due date for ${t.text}`} value={t.due} onChange={(e) => set((all) => all.map((x, j) => (j === i ? { ...x, due: e.target.value } : x)))} />
              <button className="link" aria-label={`Delete ${t.text}`} onClick={() => set((all) => all.filter((_x, j) => j !== i))}>✕</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

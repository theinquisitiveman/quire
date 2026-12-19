import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookSession, exportBookZip } from './bookfs';
import { ChapterEditor } from './ChapterEditor';
import { importDocx } from './content';
import { buildEpub } from './epub';
import { History } from './history';
import type { Folder } from './folders';
import { markdownToHtml } from './markdown';
import { CHAPTER_TYPES, chapterNumbers, displayTitle, isGenerated, placeGenerated, wordCount, type Book, type Chapter, type ChapterType } from './model';
import type { Card, Plan } from './plan';
import { PlanSession } from './planfs';
import { PlanView } from './PlanView';
import { saveFile } from './platform';
import { Preview } from './Preview';
import { printBook } from './print';
import { ThemePanel } from './ThemePanel';
import { CommitInput } from './ui';
import { slug } from './util';

type SaveState = 'saved' | 'saving' | 'error';
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const EXTERNAL_CHECK_MS = 3000;

/** An open book and its plan, edited and saved together. */
interface Work {
  book: Book;
  plan: Plan;
}

export function BookEditor({ folder, dir, onClose }: { folder: Folder; dir: string; onClose: () => void }) {
  const session = useMemo(() => new BookSession(folder, dir), [folder, dir]);
  const planSession = useMemo(() => new PlanSession(folder, dir), [folder, dir]);
  useEffect(() => () => { session.close(); planSession.close(); }, [session, planSession]);
  const [work, setWork] = useState<Work | null | undefined>(undefined);
  const [mode, setMode] = useState<'write' | 'plan'>('write');
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'preview' | 'theme'>('preview');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [busy, setBusy] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  /** Bumped when the book is reloaded from disk, so the editor picks up the new text. */
  const [revision, setRevision] = useState(0);
  const pending = useRef<Work | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Saves run one at a time, in order. */
  const saving = useRef<Promise<void>>(Promise.resolve());
  const edits = useRef(0);
  /** Undo and redo for the plan. Reloading the plan from disk starts it afresh. */
  const planHistory = useMemo(() => new History<Plan>(), [planSession]);

  const notify = (msg: string) => setNotices((n) => [...n.filter((m) => m !== msg), msg]);

  const load = useCallback(async (): Promise<Work> => {
    const { book, missing } = await session.load();
    if (missing.length) notify(`_book.md links to sections that don’t exist: ${missing.join(', ')}.`);
    return { book, plan: await planSession.load(book.series) };
  }, [session, planSession]);

  useEffect(() => {
    load().then(
      (w) => {
        setWork(w);
        setSelectedId(w.book.chapters.find((c) => c.type === 'chapter')?.id ?? w.book.chapters[0]?.id ?? null);
      },
      (err) => {
        setLoadError(errorText(err));
        setWork(null);
      },
    );
  }, [load]);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const w = pending.current;
    if (!w) return saving.current;
    pending.current = null;
    const saveBoth = async () => {
      const a = await session.save(w.book);
      const b = await planSession.save(w.plan);
      return { conflicts: [...a.conflicts, ...b.conflicts] };
    };
    saving.current = saving.current.then(() =>
      saveBoth().then(
        ({ conflicts }) => {
          setSaveState(pending.current ? 'saving' : 'saved');
          for (const c of conflicts) notify(`A note also changed outside Quire. Their version is kept as “${c}”.`);
        },
        (err) => {
          setSaveState('error');
          notify(`Saving failed: ${errorText(err)}`);
        },
      ),
    );
    return saving.current;
  }, [session, planSession]);

  // Autosave after a short pause, and when leaving.
  useEffect(() => {
    const onLeave = () => void flush();
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      onLeave();
    };
  }, [flush]);

  // Pick up edits made outside Quire (Obsidian, sync) while there are no unsaved edits here.
  useEffect(() => {
    if (!work) return;
    let stopped = false;
    const check = async () => {
      if (stopped || pending.current || document.visibilityState !== 'visible') return;
      await saving.current;
      const before = edits.current;
      try {
        if (!((await session.changedOutside()) || (await planSession.changedOutside())) || pending.current) return;
        const fresh = await load();
        if (stopped || edits.current !== before) return; // typing started meanwhile; the next save keeps both versions
        setWork(fresh);
        planHistory.clear();
        setRevision((r) => r + 1);
        setSelectedId((id) => (fresh.book.chapters.some((c) => c.id === id) ? id : fresh.book.chapters[0]?.id ?? null));
        notify('Updated with changes made outside Quire.');
      } catch (err) {
        notify(`Could not read the book folder: ${errorText(err)}`);
      }
    };
    const id = setInterval(check, EXTERNAL_CHECK_MS);
    window.addEventListener('focus', check);
    return () => {
      stopped = true;
      clearInterval(id);
      window.removeEventListener('focus', check);
    };
  }, [work !== null && work !== undefined, session, planSession, planHistory, load]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = useCallback(
    (fn: (w: Work) => Work) => {
      edits.current++;
      setWork((prev) => {
        if (!prev) return prev;
        const next = fn(prev);
        pending.current = next;
        return next;
      });
      setSaveState('saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 400);
    },
    [flush],
  );
  const update = useCallback((fn: (b: Book) => Book) => change((w) => ({ ...w, book: fn(w.book) })), [change]);
  const updatePlan = useCallback(
    (fn: (p: Plan) => Plan) =>
      change((w) => {
        const plan = fn(w.plan);
        if (plan !== w.plan) planHistory.record(w.plan);
        return { ...w, plan };
      }),
    [change, planHistory],
  );
  const stepPlan = useCallback(
    (dir: 'undo' | 'redo') => {
      if (!work) return;
      const plan = dir === 'undo' ? planHistory.undo(work.plan) : planHistory.redo(work.plan);
      if (plan) change((w) => ({ ...w, plan }));
    },
    [work, change, planHistory],
  );

  // ⌘Z / ⇧⌘Z (Ctrl on other systems) in Plan mode. In a text field they stay the field's own undo.
  useEffect(() => {
    if (mode !== 'plan') return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const redo = (key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey);
      if (!(redo || (key === 'z' && !e.shiftKey))) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      stepPlan(redo ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, stepPlan]);

  // A book that joins, leaves or changes series gets that series' bible: save, then reload the plan.
  const series = work?.book.series;
  useEffect(() => {
    if (series === undefined || series === planSession.seriesName) return;
    let stopped = false;
    const reload = async () => {
      await flush();
      await saving.current;
      const plan = await planSession.load(series);
      if (stopped) return;
      setWork((w) => w && { ...w, plan });
      planHistory.clear();
    };
    reload().catch((err) => notify(`Could not read the series bible: ${errorText(err)}`));
    return () => void (stopped = true);
  }, [series, planSession, planHistory, flush]);

  const updateChapter = useCallback(
    (chId: string, patch: Partial<Chapter>) =>
      update((b) => ({ ...b, chapters: b.chapters.map((c) => (c.id === chId ? { ...c, ...patch } : c)) })),
    [update],
  );

  if (work === undefined) return <p className="loading">Loading…</p>;
  if (work === null) {
    return (
      <div className="empty">
        <p>This book could not be opened. {loadError}</p>
        <button onClick={onClose}>Back to library</button>
      </div>
    );
  }

  const { book, plan } = work;
  const numbers = chapterNumbers(book);
  const selected = book.chapters.find((c) => c.id === selectedId) ?? book.chapters[0];
  const totalWords = book.chapters.reduce((n, c) => n + (CHAPTER_TYPES[c.type].generated ? 0 : wordCount(c.html)), 0);

  const addSection = (type: ChapterType) => {
    const ch = session.newSection(book, { type, title: '', html: '<p></p>' }, selected?.id);
    update((b) => ({ ...b, chapters: placeGenerated(insertByMatter(b.chapters, ch, selected?.id)) }));
    setSelectedId(ch.id);
  };

  /** Move a section past its neighbour, skipping the generated title page and contents. */
  const move = (id: string, delta: number) =>
    update((b) => {
      const chapters = b.chapters.filter((c) => !isGenerated(c));
      const i = chapters.findIndex((c) => c.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= chapters.length) return b;
      [chapters[i], chapters[j]] = [chapters[j], chapters[i]];
      return { ...b, chapters: placeGenerated(chapters) };
    });

  const remove = (ch: Chapter) => {
    if (!confirm(`Delete “${displayTitle(ch, numbers.get(ch.id))}”? Its note is deleted too. This cannot be undone.`)) return;
    update((b) => ({ ...b, chapters: placeGenerated(b.chapters.filter((c) => c.id !== ch.id)) }));
    if (ch.id === selectedId) setSelectedId(book.chapters.find((c) => c.id !== ch.id)?.id ?? null);
  };

  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    try {
      await task();
    } catch (err) {
      notify(`${label} failed: ${errorText(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const onImport = (file: File) =>
    run('Import', async () => {
      const drafts = await importDocx(file);
      if (!drafts.length) throw new Error('No text was found in that document.');
      // A new book's blank starter chapter is a placeholder; imported chapters replace it.
      const kept = book.chapters.filter((c) => c.type !== 'chapter' || c.title.trim() || wordCount(c.html) > 0);
      let chapters = kept;
      const added: Chapter[] = [];
      for (const d of drafts) {
        const anchor = added.at(-1)?.id ?? chapters.findLast((c) => c.matter === 'body')?.id;
        const ch = session.newSection({ ...book, chapters }, d, anchor);
        added.push(ch);
        chapters = insertByMatter(chapters, ch, anchor);
      }
      update((b) => ({ ...b, chapters: placeGenerated(chapters) }));
      setSelectedId(added[0].id);
    });

  const name = slug(book.title);

  const openSection = (id: string) => {
    setSelectedId(id);
    setMode('write');
  };

  /** A new chapter for a planned scene, after the chapter of the scene before it, linked to the card. */
  const writeCard = (card: Card) => {
    const linked = plan.cards.filter((c) => c.section && book.chapters.some((ch) => ch.id === c.section));
    const before = [...plan.beats.slice(0, plan.beats.findIndex((b) => b.name === card.beat) + 1)].reverse()
      .map((b) => linked.find((c) => c.beat === b.name && c.path !== card.path)?.section).find(Boolean);
    const anchor = before ?? book.chapters.findLast((c) => c.matter === 'body')?.id;
    const html = card.body.trim() ? markdownToHtml(card.body) : '<p></p>';
    const ch = session.newSection(book, { type: 'chapter', title: card.name, html }, anchor);
    change((w) => {
      planHistory.record(w.plan);
      return {
        book: { ...w.book, chapters: placeGenerated(insertByMatter(w.book.chapters, ch, anchor)) },
        plan: { ...w.plan, cards: w.plan.cards.map((c) => (c.path === card.path ? { ...c, section: ch.id } : c)) },
      };
    });
    openSection(ch.id);
  };

  const exportDocx = (what: 'book' | 'plan') =>
    run('Word export', async () => {
      const { manuscriptDocx, planDocx } = await import('./docx');
      const blob = what === 'book' ? await manuscriptDocx(book, (p) => session.readImage(p)) : await planDocx(book, plan);
      await saveFile(blob, what === 'book' ? `${name}.docx` : `${name}-plan.docx`);
    });

  return (
    <div className={`workspace${mode === 'plan' ? ' planning' : ''}`}>
      <header className="topbar">
        <button className="link" onClick={onClose}>← Library</button>
        <h1>{book.title || 'Untitled'}</h1>
        <div className="segmented" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={mode === 'write'} className={mode === 'write' ? 'on' : ''} onClick={() => setMode('write')}>Write</button>
          <button role="tab" aria-selected={mode === 'plan'} className={mode === 'plan' ? 'on' : ''} onClick={() => setMode('plan')}>Plan</button>
        </div>
        {mode === 'plan' && (
          <div className="undo">
            <button disabled={!planHistory.canUndo} onClick={() => stepPlan('undo')} title="Undo the last change to the plan (⌘Z)">↶ Undo</button>
            <button disabled={!planHistory.canRedo} onClick={() => stepPlan('redo')} title="Redo (⇧⌘Z)">↷ Redo</button>
          </div>
        )}
        <span className={`save ${saveState}`} role="status">
          {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Save failed'}
        </span>
        <span className="words">{totalWords.toLocaleString()} words</span>
        <div className="actions">
          <label className="button">
            Import DOCX
            <input type="file" accept=".docx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImport(f); }} />
          </label>
          <button disabled={!!busy} onClick={() => run('EPUB export', async () => saveFile(await buildEpub(book, (p) => session.readImage(p)), `${name}.epub`))}>
            Export EPUB
          </button>
          <button disabled={!!busy} onClick={() => exportDocx('book')}>Export DOCX</button>
          <button disabled={!!busy} onClick={() => run('Print', () => printBook(book, session))}>Print / PDF</button>
          <button disabled={!!busy} title="The book folder as a zip, ready to unzip into Obsidian"
            onClick={() => run('Export', async () => { await flush(); await saveFile(await exportBookZip(session), `${book.dir}.zip`); })}>
            Export folder
          </button>
        </div>
        {busy && <span className="busy">{busy}…</span>}
      </header>
      {notices.length > 0 && (
        <div className="notices" role="status">
          {notices.map((n) => <p key={n}>{n}</p>)}
          <button className="link" onClick={() => setNotices([])}>Dismiss</button>
        </div>
      )}

      {mode === 'plan' ? (
        <PlanView book={book} plan={plan} session={planSession} onPlan={updatePlan} onOpenSection={openSection}
          onWriteCard={writeCard} onExport={() => exportDocx('plan')} busy={!!busy} />
      ) : (<>
      <nav className="sidebar" aria-label="Sections">
        <ol className="sections">
          {book.chapters.map((ch) => (
            <li key={ch.id} className={`${ch.id === selected?.id ? 'on' : ''} matter-${ch.matter} type-${ch.type}`}>
              <button className="pick" onClick={() => setSelectedId(ch.id)} title={isGenerated(ch) ? 'Generated' : ch.id}>
                <span className="kind">{ch.type === 'chapter' || ch.type === 'part' ? `${CHAPTER_TYPES[ch.type].label} ${numbers.get(ch.id)}` : CHAPTER_TYPES[ch.type].label}</span>
                <span className="name">{ch.type === 'chapter' || ch.type === 'part' ? ch.title || 'Untitled' : ch.title !== CHAPTER_TYPES[ch.type].label ? ch.title : ''}</span>
              </button>
              {!isGenerated(ch) && (
                <span className="row-actions">
                  <button aria-label="Move up" onClick={() => move(ch.id, -1)}>↑</button>
                  <button aria-label="Move down" onClick={() => move(ch.id, 1)}>↓</button>
                  <button aria-label="Delete section" onClick={() => remove(ch)}>✕</button>
                </span>
              )}
            </li>
          ))}
        </ol>
        <label className="add">
          <span>Add section</span>
          <select value="" onChange={(e) => e.target.value && addSection(e.target.value as ChapterType)}>
            <option value="">Choose…</option>
            {(['front', 'body', 'back'] as const).map((m) => (
              <optgroup key={m} label={`${m.charAt(0).toUpperCase() + m.slice(1)} matter`}>
                {Object.entries(CHAPTER_TYPES)
                  .filter(([, s]) => s.matter === m && !s.generated)
                  .map(([t, s]) => <option key={t} value={t}>{s.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </nav>

      <main className="main">
        {!selected ? (
          <p className="hint">Add a section to start writing.</p>
        ) : selected.type === 'title' ? (
          <BookDetails book={book} onChange={(patch) => update((b) => ({ ...b, ...patch }))} />
        ) : selected.type === 'toc' ? (
          <div className="generated">
            <h2 className="title-input">{CHAPTER_TYPES.toc.label}</h2>
            <p className="hint">The table of contents is built from your sections. Print pages get page numbers; the ebook gets links.</p>
          </div>
        ) : (
          <>
            <input
              className="title-input"
              aria-label="Section title"
              placeholder={selected.type === 'chapter' ? `Chapter ${numbers.get(selected.id)} title (optional)` : CHAPTER_TYPES[selected.type].label}
              value={selected.title}
              onChange={(e) => updateChapter(selected.id, { title: e.target.value })}
            />
            {CHAPTER_TYPES[selected.type].heading && (
              <input
                className="subtitle-input"
                aria-label="Section subtitle"
                placeholder="Subtitle (optional)"
                value={selected.subtitle}
                onChange={(e) => updateChapter(selected.id, { subtitle: e.target.value })}
              />
            )}
            <ChapterEditor
              key={`${selected.id}:${revision}`}
              html={selected.html}
              imageUrl={(p) => session.imageUrl(p)}
              onChange={(html) => updateChapter(selected.id, { html })}
            />
            <p className="footer-count">{wordCount(selected.html).toLocaleString()} words in this section</p>
          </>
        )}
      </main>

      <aside className="panel">
        <div className="segmented" role="tablist" aria-label="Side panel">
          <button role="tab" aria-selected={panel === 'preview'} className={panel === 'preview' ? 'on' : ''} onClick={() => setPanel('preview')}>Preview</button>
          <button role="tab" aria-selected={panel === 'theme'} className={panel === 'theme' ? 'on' : ''} onClick={() => setPanel('theme')}>Formatting</button>
        </div>
        {panel === 'preview'
          ? selected && <Preview book={book} chapter={selected} session={session} />
          : <ThemePanel theme={book.theme} onChange={(theme) => update((b) => ({ ...b, theme }))} />}
      </aside>
      </>)}
    </div>
  );
}

/** Front matter goes after existing front matter, body after the current body section, back matter at the end. */
function insertByMatter(chapters: Chapter[], ch: Chapter, afterId?: string): Chapter[] {
  const matter = ch.matter;
  const order = { front: 0, body: 1, back: 2 };
  const anchor = chapters.findIndex((c) => c.id === afterId);
  let at: number;
  if (anchor >= 0 && chapters[anchor].matter === matter && !isGenerated(chapters[anchor])) at = anchor + 1;
  else {
    const lastSame = chapters.findLastIndex((c) => order[c.matter] <= order[matter]);
    at = lastSame + 1;
  }
  return [...chapters.slice(0, at), ch, ...chapters.slice(at)];
}

function BookDetails({ book, onChange }: { book: Book; onChange: (patch: Partial<Book>) => void }) {
  const field = (key: 'title' | 'subtitle' | 'author' | 'publisher', label: string) => (
    <label>
      {label}
      <input value={book[key]} onChange={(e) => onChange({ [key]: e.target.value })} />
    </label>
  );
  return (
    <div className="details">
      <h2>Book details</h2>
      <p className="hint">The title page is built from these fields.</p>
      {field('title', 'Title')}
      {field('subtitle', 'Subtitle')}
      {field('author', 'Author')}
      {field('publisher', 'Publisher')}
      <label>
        Series
        <CommitInput value={book.series} placeholder="Books in the same series share a story bible" onCommit={(v) => onChange({ series: v.trim() })} />
      </label>
      <label>
        Language
        <select value={book.language} onChange={(e) => onChange({ language: e.target.value })}>
          {[['en', 'English'], ['en-GB', 'English (UK)'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch']].map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

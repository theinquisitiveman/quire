import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookSession, exportBookZip } from './bookfs';
import { ChapterEditor } from './ChapterEditor';
import { importDocx } from './content';
import { buildEpub } from './epub';
import { History } from './history';
import type { Folder } from './folders';
import { markdownToHtml } from './markdown';
import { CHAPTER_TYPES, chapterNumbers, displayTitle, isGenerated, placeGenerated, wordCount, type Book, type Chapter, type ChapterType } from './model';
import { allPaths, BOARDS_DIR, today, CARD_COLORS, ENTITY_KINDS, notePath, type Board, type BoardCard, type Card, type EntityKind, type Plan } from './plan';
import { PlanSession } from './planfs';
import { PlanView, type PlanTab } from './PlanView';
import { Sidebar, type View } from './Sidebar';
import { ACCENTS, PANEL_WIDTH, setAppearance, SIDE_WIDTH, useAppearance, type Accent } from './appearance';
import { saveFile } from './platform';
import type { Editor } from '@tiptap/react';
import { ElementPanel } from './ElementPanel';
import { templateChapters, withStructure, type Structure } from './structures';
import { TemplateDialog } from './TemplateDialog';
import { dailyVersion } from './versions';
import { GoalsPanel, HistoryPanel, NotesPanel } from './WritingPanels';
import { Matcher } from './mentions';
import { Preview } from './Preview';
import { printBook } from './print';
import { ThemePanel } from './ThemePanel';
import { CommitInput, Menu, Splitter } from './ui';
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
  const [view, setView] = useState<View>('write');
  /** A story element to show first when its list opens. */
  const [openEntry, setOpenEntry] = useState<string | undefined>();
  /** Sections open as tabs above the editor. */
  const [tabs, setTabs] = useState<string[]>([]);
  // On a narrow screen the side panel slides over the page, so it starts closed there.
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia('(max-width: 1100px)').matches);
  /** The navigator, as a drawer on a phone-sized screen. */
  const [navOpen, setNavOpen] = useState(false);
  const layout = useAppearance();
  // Escape closes the navigator drawer, and the side panel where it slides over the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open], .menu[open]')) return;
      setNavOpen(false);
      if (window.matchMedia('(max-width: 1100px)').matches) setPanelOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'preview' | 'theme' | 'elements' | 'notes' | 'goals' | 'history'>('preview');
  /** The story element shown in the side panel. */
  const [focusEntity, setFocusEntity] = useState<string | null>(null);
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
  /** The book's words when it was opened: daily progress starts counting from the first change. */
  const loadedWords = useRef<number | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  /** The template dialog: closed, open to pick one, or open on one. */
  const [template, setTemplate] = useState<Structure | null | undefined>(undefined);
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
        loadedWords.current = bookWords(w.book);
        setWork(w);
        dailyVersion(folder, w.book).catch(() => { /* history is a convenience; writing goes on without it */ });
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
    if (view === 'write') return;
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
  }, [view, stepPlan]);

  // Daily progress: the book's total at the end of each day it changes.
  const words = work ? bookWords(work.book) : null;
  const progressToday = work?.plan.progress?.days[today()];
  useEffect(() => {
    if (words === null || words === progressToday) return;
    if (!work?.plan.progress && words === loadedWords.current) return; // nothing written yet: no progress note
    change((w) => ({
      ...w,
      plan: { ...w.plan, progress: { baseline: w.plan.progress?.baseline ?? loadedWords.current ?? words, days: { ...w.plan.progress?.days, [today()]: words } } },
    }));
  }, [words, progressToday]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const matcher = matcherFor(plan);
  const numbers = chapterNumbers(book);
  const selected = book.chapters.find((c) => c.id === selectedId) ?? book.chapters[0];
  const totalWords = bookWords(book);

  const applyTemplate = (s: Structure, opts: { beats: boolean; chapters: boolean }) => {
    setTemplate(undefined);
    if (opts.beats) updatePlan((p) => withStructure(p, s));
    if (!opts.chapters) return;
    // Notes in the manuscript folder itself, placed after the last section of the main text.
    const made = templateChapters(s).map((t) => ({ ...session.newSection(book, { type: 'chapter', title: t.title, html: '<p></p>' }), notes: t.notes }));
    update((b) => {
      let all = b.chapters.filter((c) => !isGenerated(c));
      let after = all.findLast((c) => c.matter === 'body')?.id;
      for (const ch of made) { all = insertByMatter(all, ch, after); after = ch.id; }
      return { ...b, chapters: placeGenerated(all) };
    });
    if (made[0]) openSection(made[0].id);
    notify(`Added ${made.length} chapters from “${s.name}”. Each chapter’s guidance is under Notes in the side panel.`);
  };

  const addSection = (type: ChapterType) => {
    const ch = session.newSection(book, { type, title: '', html: '<p></p>' }, selected?.id);
    update((b) => ({ ...b, chapters: placeGenerated(insertByMatter(b.chapters, ch, selected?.id)) }));
    openSection(ch.id);
  };

  /** Move a section before another of the same matter, or to the end of its matter. */
  const moveTo = (id: string, beforeId: string | null) =>
    update((b) => {
      const chapters = b.chapters.filter((c) => !isGenerated(c));
      const i = chapters.findIndex((c) => c.id === id);
      if (i < 0) return b;
      const [ch] = chapters.splice(i, 1);
      let at = beforeId ? chapters.findIndex((c) => c.id === beforeId) : -1;
      if (at >= 0 && chapters[at].matter !== ch.matter) return b;
      if (at < 0) at = chapters.findLastIndex((c) => c.matter === ch.matter) + 1 || chapters.findLastIndex((c) => ({ front: 0, body: 1, back: 2 })[c.matter] < ({ front: 0, body: 1, back: 2 })[ch.matter]) + 1;
      chapters.splice(at, 0, ch);
      return { ...b, chapters: placeGenerated(chapters) };
    });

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
    setTabs((t) => t.filter((x) => x !== ch.id));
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
      openSection(added[0].id);
    });

  const name = slug(book.title);

  function openSection(id: string) {
    setSelectedId(id);
    setView('write');
    setTabs((t) => (t.includes(id) ? t : [...t, id]));
  }
  /** A new board, started the way its kind suggests: a plot board from the beats, an elements board from the story elements. */
  const newBoard = (kind: Board['kind']) => {
    const names = { plot: 'Plot board', research: 'Research', elements: 'Story elements', free: 'Board' };
    const path = notePath(`${book.dir}/${BOARDS_DIR}`, names[kind], allPaths(plan));
    updatePlan((p) => ({ ...p, boards: [...p.boards, { path, name: path.slice(path.lastIndexOf('/') + 1, -3), kind, cards: startingCards(kind, p), links: startingLinks(kind, p), body: '' }] }));
    showView(`board:${path}`);
  };
  const showView = (v: PlanTab, entry?: string) => {
    setView(v);
    setOpenEntry(entry);
  };
  const closeTab = (id: string) => {
    const open = tabs.filter((x) => book.chapters.some((c) => c.id === x));
    const rest = open.filter((x) => x !== id);
    setTabs(rest);
    if (id === selected?.id && rest.length) setSelectedId(rest[Math.min(open.indexOf(id), rest.length - 1)]);
  };
  const tabIds = [...new Set([...tabs, ...(selected ? [selected.id] : [])])].filter((id) => book.chapters.some((c) => c.id === id));
  const tabLabel = (ch: Chapter) => (ch.type === 'chapter' && !ch.title.trim() ? `Chapter ${numbers.get(ch.id)}` : displayTitle(ch, numbers.get(ch.id)));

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

  const writing = view === 'write';
  return (
    <div className={`workspace${writing ? '' : ' planning'}${writing && panelOpen ? '' : ' no-panel'}${navOpen ? ' nav-open' : ''}`}>
      <header className="topbar">
        <button className="icon-button nav-toggle" aria-label="Navigator" aria-expanded={navOpen} onClick={() => setNavOpen((o) => !o)}>☰</button>
        <button className="link back" onClick={onClose} title="Back to the library">← Library</button>
        <h1>{book.title || 'Untitled'}</h1>
        <span className={`save ${saveState}`} role="status">
          {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Save failed'}
        </span>
        <span className="words">{totalWords.toLocaleString()} words</span>
        {busy && <span className="busy">{busy}…</span>}
        <div className="actions">
          {!writing && (
            <div className="undo">
              <button disabled={!planHistory.canUndo} onClick={() => stepPlan('undo')} title="Undo the last change to the plan (⌘Z)" aria-label="Undo">↶</button>
              <button disabled={!planHistory.canRedo} onClick={() => stepPlan('redo')} title="Redo (⇧⌘Z)" aria-label="Redo">↷</button>
            </div>
          )}
          <AppearanceMenu />
          <Menu label="Import / export ▾" align="right">
            <label className="menu-item">
              Import DOCX…
              <input type="file" accept=".docx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImport(f); }} />
            </label>
            <hr />
            <button role="menuitem" disabled={!!busy} onClick={() => run('EPUB export', async () => saveFile(await buildEpub(book, (p) => session.readImage(p)), `${name}.epub`))}>Export EPUB</button>
            <button role="menuitem" disabled={!!busy} onClick={() => exportDocx('book')}>Export Word (DOCX)</button>
            <button role="menuitem" disabled={!!busy} onClick={() => run('Print', () => printBook(book, session))}>Print / PDF</button>
            <button role="menuitem" disabled={!!busy} onClick={() => exportDocx('plan')}>Export plan (DOCX)</button>
            <button role="menuitem" disabled={!!busy} title="The book folder as a zip, ready to unzip into Obsidian"
              onClick={() => run('Export', async () => { await flush(); await saveFile(await exportBookZip(session), `${book.dir}.zip`); })}>
              Export book folder (zip)
            </button>
          </Menu>
          {writing && (
            <button className={`icon-button${panelOpen ? ' on' : ''}`} aria-pressed={panelOpen} onClick={() => setPanelOpen((o) => !o)} title={panelOpen ? 'Hide the side panel' : 'Show the side panel'} aria-label="Side panel">◧</button>
          )}
        </div>
      </header>
      {notices.length > 0 && (
        <div className="notices" role="status">
          {notices.map((n) => <p key={n}>{n}</p>)}
          <button className="link" onClick={() => setNotices([])}>Dismiss</button>
        </div>
      )}

      <Sidebar book={book} plan={plan} numbers={numbers} selectedId={selected?.id ?? null} view={view}
        onSection={(id) => { setNavOpen(false); openSection(id); }} onView={(v) => { setNavOpen(false); showView(v); }} onAdd={addSection} onTemplate={() => setTemplate(null)} onMove={moveTo} onStep={move} onRemove={remove} onNewBoard={newBoard} />
      <Splitter label="Navigator width" className="side" width={layout.sideWidth} range={SIDE_WIDTH} grows="right" onWidth={(sideWidth) => setAppearance({ sideWidth })} />
      <div className="scrim for-nav" onClick={() => setNavOpen(false)} />

      {!writing ? (
        <main className="main plan-main">
          <PlanView book={book} plan={plan} session={planSession} onPlan={updatePlan} onOpenSection={openSection}
            onWriteCard={writeCard} tab={view} openEntry={openEntry} onTab={showView} onTemplate={setTemplate} />
        </main>
      ) : (<>
      <main className="main">
        {tabIds.length > 1 && (
          <div className="editor-tabs" role="tablist" aria-label="Open sections">
            {tabIds.map((id) => {
              const ch = book.chapters.find((c) => c.id === id)!;
              return (
                <div key={id} className={`editor-tab${id === selected?.id ? ' on' : ''}`}>
                  <button role="tab" aria-selected={id === selected?.id} onClick={() => setSelectedId(id)}>{tabLabel(ch)}</button>
                  <button className="close" aria-label={`Close ${tabLabel(ch)}`} onClick={() => closeTab(id)}>×</button>
                </div>
              );
            })}
          </div>
        )}
        <div className="page">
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
            <p className="section-kind">{selected.type === 'chapter' ? `Chapter ${numbers.get(selected.id)}` : CHAPTER_TYPES[selected.type].label}</p>
            <input
              className="title-input"
              aria-label="Section title"
              placeholder={selected.type === 'chapter' ? `Chapter ${numbers.get(selected.id)} title (optional)` : selected.type === 'scene' ? 'Scene name (not printed)' : CHAPTER_TYPES[selected.type].label}
              value={selected.title}
              onChange={(e) => updateChapter(selected.id, { title: e.target.value })}
            />
            {CHAPTER_TYPES[selected.type].heading && selected.type !== 'subchapter' && (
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
              matcher={matcher}
              onMention={(path) => { setFocusEntity(path); setPanel('elements'); setPanelOpen(true); }}
              onEditor={setEditor}
              onComment={() => { setPanel('notes'); setPanelOpen(true); }}
              onStash={(text) => {
                updatePlan((p) => ({ ...p, stash: [{ text, from: tabLabel(selected), date: today() }, ...p.stash] }));
                notify('Moved to the stash. Find it under Notes in the side panel.');
              }}
            />
            <p className="footer-count">{wordCount(selected.html).toLocaleString()} words in this section</p>
          </>
        )}
        </div>
      </main>

      {panelOpen && (<>
        <Splitter label="Side panel width" className="panel-edge" width={layout.panelWidth} range={PANEL_WIDTH} grows="left" onWidth={(panelWidth) => setAppearance({ panelWidth })} />
        <div className="scrim for-panel" onClick={() => setPanelOpen(false)} />
        <aside className="panel">
          <div className="panel-head">
          <div className="segmented" role="tablist" aria-label="Side panel">
            <button role="tab" aria-selected={panel === 'preview'} className={panel === 'preview' ? 'on' : ''} onClick={() => setPanel('preview')}>Preview</button>
            {([['elements', 'Elements'], ['notes', 'Notes'], ['goals', 'Goals'], ['history', 'History'], ['theme', 'Format']] as const).map(([k, text]) => (
              <button key={k} role="tab" aria-selected={panel === k} className={panel === k ? 'on' : ''} onClick={() => setPanel(k)}>{text}</button>
            ))}
          </div>
          <button className="icon-button panel-close" aria-label="Close the side panel" onClick={() => setPanelOpen(false)}>✕</button>
          </div>
          {panel === 'preview'
            ? selected && <Preview book={book} chapter={selected} session={session} />
            : panel === 'elements'
              ? <ElementPanel chapter={selected} plan={plan} matcher={matcher} session={planSession} focus={focusEntity} onFocus={setFocusEntity}
                  onOpen={(e) => showView(e.kind, e.path)} />
              : panel === 'notes'
                ? <NotesPanel chapter={selected} editor={editor} plan={plan} onChapter={(patch) => selected && updateChapter(selected.id, patch)} onPlan={updatePlan} />
                : panel === 'goals'
                  ? <GoalsPanel book={book} plan={plan} chapter={selected} onBook={(patch) => update((b) => ({ ...b, ...patch }))} onChapter={(patch) => selected && updateChapter(selected.id, patch)} />
                  : panel === 'history'
                    ? <HistoryPanel folder={folder} book={book} chapter={selected} onRestore={(id, patch) => { updateChapter(id, patch); setRevision((r) => r + 1); }} />
                    : <ThemePanel theme={book.theme} onChange={(theme) => update((b) => ({ ...b, theme }))} />}
        </aside>
      </>)}
      </>)}
      {template !== undefined && (
        <TemplateDialog initial={template} hasBeats={plan.beats.length > 0} onApply={applyTemplate} onClose={() => setTemplate(undefined)} />
      )}
    </div>
  );
}

/** Light or dark, the accent colour and the writing font: how the app looks on this device. */
export function AppearanceMenu() {
  const a = useAppearance();
  return (
    <Menu label="Aa" title="Appearance" align="right" className="appearance" keepOpen>
      <span className="menu-label">Theme</span>
      <div className="menu-row">
        {(['system', 'light', 'dark'] as const).map((m) => (
          <button key={m} role="menuitemradio" aria-checked={a.mode === m} className={a.mode === m ? 'on' : ''} onClick={() => setAppearance({ mode: m })}>
            {m === 'system' ? 'Auto' : m.charAt(0).toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>
      <span className="menu-label">Accent</span>
      <div className="menu-row swatches">
        {(Object.keys(ACCENTS) as Accent[]).map((k) => (
          <button key={k} role="menuitemradio" aria-checked={a.accent === k} aria-label={ACCENTS[k]} title={ACCENTS[k]}
            className={`swatch swatch-${k}${a.accent === k ? ' on' : ''}`} onClick={() => setAppearance({ accent: k })} />
        ))}
      </div>
      <span className="menu-label">Writing font</span>
      <div className="menu-row">
        <button role="menuitemradio" aria-checked={a.editorFont === 'sans'} className={a.editorFont === 'sans' ? 'on' : ''} onClick={() => setAppearance({ editorFont: 'sans' })}>Sans</button>
        <button role="menuitemradio" aria-checked={a.editorFont === 'serif'} className={a.editorFont === 'serif' ? 'on' : ''} onClick={() => setAppearance({ editorFont: 'serif' })}>Serif</button>
      </div>
    </Menu>
  );
}
/** Words in the book, generated pages left out. */
const bookWords = (book: Book) => book.chapters.reduce((n, c) => n + (CHAPTER_TYPES[c.type].generated ? 0 : wordCount(c.html)), 0);

/** Cards a new board starts with: the beats in a row for a plot board, the story elements in columns by kind for an elements board. */
function startingCards(kind: Board['kind'], plan: Plan): BoardCard[] {
  const card = (i: number, x: number, y: number, patch: Partial<BoardCard>): BoardCard =>
    ({ id: `c${i + 1}`, kind: 'text', x, y, w: 200, color: CARD_COLORS[0], text: '', url: '', image: '', ref: '', ...patch });
  if (kind === 'plot') return plan.beats.map((b, i) => card(i, 60 + (i % 6) * 250, 80 + Math.floor(i / 6) * 200, { text: `${b.name}${b.note ? `\n${b.note}` : ''}`, color: CARD_COLORS[i % 2 ? 1 : 3] }));
  if (kind === 'elements') {
    const kinds = Object.keys(ENTITY_KINDS) as EntityKind[];
    return plan.entities.map((e, i) => {
      const col = kinds.indexOf(e.kind);
      const row = plan.entities.slice(0, i).filter((x) => x.kind === e.kind).length;
      return card(i, 60 + col * 250, 80 + row * 130, { kind: 'ref', ref: e.path, color: CARD_COLORS[[1, 2, 3, 5, 0][col] ?? 0] });
    });
  }
  return [];
}
const startingLinks = (kind: Board['kind'], plan: Plan) => (kind === 'plot' ? plan.beats.slice(1).map((_b, i) => ({ from: `c${i + 1}`, to: `c${i + 2}`, label: '' })) : []);

/** One matcher per set of story elements, so the editor recolours only when they change. */
const matchers = new WeakMap<Plan['entities'], Matcher>();
function matcherFor(plan: Plan): Matcher {
  let m = matchers.get(plan.entities);
  if (!m) matchers.set(plan.entities, (m = new Matcher(plan.entities)));
  return m;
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

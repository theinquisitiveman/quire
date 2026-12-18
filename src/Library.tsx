import { useCallback, useEffect, useState } from 'react';
import { BOOK_STATUSES, createBook, importBookZip, importLegacyBackup, listLibrary, setBookStatus, type BookSummary } from './bookfs';
import { canPickFolder, type Folder } from './folders';
import { chooseLibrary, isDesktop, reopenLibrary, chooseBrowserStorage } from './platform';

const slugStatus = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '-');
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** First run, or after a restart in Chrome: choose where books live. */
export function LibraryPicker({ needsPermission, onChoose }: { needsPermission: boolean; onChoose: (f: Folder) => void }) {
  const [error, setError] = useState('');
  const attempt = (get: () => Promise<Folder | null>) => () => get().then((f) => f && onChoose(f), (e) => setError(errorText(e)));
  const folders = isDesktop() || canPickFolder();
  return (
    <div className="library picker">
      <header>
        <h1>Quire</h1>
        <p>Write and format books.</p>
      </header>
      {folders ? (
        <>
          <p>
            Choose the folder that holds your book folders — for an Obsidian vault, the folder whose sub-folders are books
            (each with an index note named after it, like <em>The Long Road/The Long Road.md</em>).
          </p>
          <div className="picker-actions">
            {needsPermission && <button className="primary" onClick={attempt(reopenLibrary)}>Reopen your library</button>}
            <button className={needsPermission ? '' : 'primary'} onClick={attempt(chooseLibrary)}>Choose a library folder…</button>
            {!isDesktop() && <button className="link" onClick={() => onChoose(chooseBrowserStorage())}>Keep books in this browser instead</button>}
          </div>
        </>
      ) : (
        <>
          <p>This browser cannot open folders, so books are kept in browser storage. Use Chrome or Edge, or the Mac app, to work with files.</p>
          <button className="primary" onClick={() => onChoose(chooseBrowserStorage())}>Continue</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

export function Library({ folder, onOpen, onChangeFolder }: { folder: Folder; onOpen: (dir: string) => void; onChangeFolder: () => void }) {
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [error, setError] = useState('');
  const refresh = useCallback(() => listLibrary(folder).then(setBooks, (e) => setError(errorText(e))), [folder]);
  useEffect(() => void refresh(), [refresh]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onOpen(await createBook(folder, title.trim() || 'Untitled', author.trim()));
    } catch (err) {
      setError(errorText(err));
    }
  };

  const importFile = async (file: File) => {
    try {
      const dir = file.name.toLowerCase().endsWith('.json')
        ? await importLegacyBackup(folder, await file.text())
        : await importBookZip(folder, file);
      onOpen(dir);
    } catch (err) {
      setError(`Could not import: ${errorText(err)}`);
    }
  };

  const changeStatus = async (b: BookSummary, status: string) => {
    setBooks((list) => list && list.map((x) => (x.dir === b.dir ? { ...x, status } : x)));
    try {
      await setBookStatus(folder, b.dir, status);
    } catch (err) {
      setError(`Could not save the status of “${b.title}”: ${errorText(err)}`);
      await refresh();
    }
  };

  const remove = async (b: BookSummary) => {
    if (!folder.removeDir || !confirm(`Delete “${b.title}” and all its sections? Export it first if you may want it back.`)) return;
    await folder.removeDir(b.dir);
    await refresh();
  };

  const seriesNames = [...new Set((books ?? []).map((b) => b.series).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const standalone = (books ?? []).filter((b) => !b.series);
  const card = (b: BookSummary) => (
    <article key={b.dir} className="book-card">
      <button className="cover" onClick={() => onOpen(b.dir)}>
        <strong>{b.title}</strong>
        <span>{b.author}</span>
      </button>
      <p className="meta">
        {b.words.toLocaleString()} words · {b.chapters} {b.chapters === 1 ? 'chapter' : 'chapters'}
      </p>
      <label className="status">
        <span className="visually-hidden">Status of {b.title}</span>
        <select value={b.status} onChange={(e) => changeStatus(b, e.target.value)} data-status={b.status ? slugStatus(b.status) : 'none'}>
          <option value="">No status</option>
          {[...BOOK_STATUSES, ...(b.status && !BOOK_STATUSES.includes(b.status) ? [b.status] : [])].map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
      </label>
      {folder.removeDir && <button className="link danger" onClick={() => remove(b)}>Delete</button>}
    </article>
  );

  const where = folder.kind === 'browser' ? 'Stored in this browser' : `Library folder: ${folder.name}`;

  return (
    <div className="library">
      <header>
        <h1>Quire</h1>
        <p>
          {where}
          {(isDesktop() || canPickFolder()) && <button className="link" onClick={onChangeFolder}>Change…</button>}
        </p>
      </header>

      <form className="new-book" onSubmit={create}>
        <h2>New book</h2>
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>Author<input value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
        <button type="submit">Create book</button>
        <label className="button secondary">
          Import book (.zip)
          <input type="file" accept=".zip,.json,application/zip,application/json" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
        </label>
      </form>
      {error && <p className="error" role="alert">{error}</p>}

      {books === null ? (
        <p className="hint shelf">Loading…</p>
      ) : books.length === 0 ? (
        <p className="hint shelf">No books here yet. Create one above, or choose the folder whose sub-folders are your books.</p>
      ) : (
        <>
          {seriesNames.map((series) => {
            const inSeries = books.filter((b) => b.series === series);
            const words = inSeries.reduce((n, b) => n + b.words, 0);
            return (
              <section key={series} className="series-shelf" aria-label={`${series} series`}>
                <h2>{series}<span>Series · {inSeries.length} {inSeries.length === 1 ? 'book' : 'books'} · {words.toLocaleString()} words</span></h2>
                <div className="shelf">{inSeries.map(card)}</div>
              </section>
            );
          })}
          {standalone.length > 0 && (
            <section className={seriesNames.length ? 'series-shelf' : ''} aria-label="Your books">
              {seriesNames.length > 0 && <h2>Other books</h2>}
              <div className="shelf">{standalone.map(card)}</div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

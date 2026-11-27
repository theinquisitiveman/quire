import { useEffect, useState } from 'react';
import { BookEditor } from './BookEditor';
import { migrateLegacyBrowserBooks } from './bookfs';
import type { Folder } from './folders';
import { Library, LibraryPicker } from './Library';
import { restoreLibrary } from './platform';

const bookDirFromHash = () => {
  const m = /^#\/book\/(.+)$/.exec(location.hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
};

/**
 * The library folder is chosen first (or restored), then the app shows either the
 * library or one open book. The open book is in the URL hash so a reload keeps your place.
 */
export function App() {
  const [folder, setFolder] = useState<Folder | 'needs-permission' | null | undefined>(undefined);
  const [bookDir, setBookDir] = useState(bookDirFromHash);

  const adoptFolder = async (f: Folder) => {
    if (f.kind === 'browser') await migrateLegacyBrowserBooks(f);
    setFolder(f);
  };

  useEffect(() => {
    restoreLibrary().then((f) => (f && f !== 'needs-permission' ? adoptFolder(f) : setFolder(f)), () => setFolder(null));
    const onHash = () => setBookDir(bookDirFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);


  const open = (dir: string | null) => (location.hash = dir ? `#/book/${encodeURIComponent(dir)}` : '');

  if (folder === undefined) return <p className="loading">Loading…</p>;
  if (folder === null || folder === 'needs-permission') {
    return <LibraryPicker needsPermission={folder === 'needs-permission'} onChoose={adoptFolder} />;
  }
  return bookDir ? (
    <BookEditor key={`${folder.name}/${bookDir}`} folder={folder} dir={bookDir} onClose={() => open(null)} />
  ) : (
    <Library folder={folder} onOpen={open} onChangeFolder={() => setFolder(null)} />
  );
}

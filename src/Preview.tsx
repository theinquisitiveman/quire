import { useEffect, useMemo, useRef, useState } from 'react';
import type { BookSession } from './bookfs';
import type { Book, Chapter } from './model';
import { ebookPreviewDocument } from './render';
import { bookImages, isPrintMessage, PRINT_SANDBOX, printFrameDoc } from './print';
import { TRIMS } from './themes';

const PANEL_WIDTH = 420;

/** Debounce a value so heavy re-renders (pagination) wait for typing to pause. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Object URLs for the images in `html`, loaded as needed. */
function useImages(session: BookSession, html: string) {
  const [images, setImages] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    session.imageUrls(html).then((m) => live && setImages(m));
    return () => {
      live = false;
    };
  }, [session, html]);
  return images;
}

export function Preview({ book, chapter, session }: { book: Book; chapter: Chapter; session: BookSession }) {
  const [mode, setMode] = useState<'ebook' | 'print'>('ebook');
  return (
    <div className="preview">
      <div className="segmented" role="tablist" aria-label="Preview format">
        <button role="tab" aria-selected={mode === 'ebook'} className={mode === 'ebook' ? 'on' : ''} onClick={() => setMode('ebook')}>
          Ebook
        </button>
        <button role="tab" aria-selected={mode === 'print'} className={mode === 'print' ? 'on' : ''} onClick={() => setMode('print')}>
          Print
        </button>
      </div>
      {mode === 'ebook' ? <EbookPreview book={book} chapter={chapter} session={session} /> : <PrintPreview book={book} chapter={chapter} session={session} />}
    </div>
  );
}

function EbookPreview({ book, chapter, session }: { book: Book; chapter: Chapter; session: BookSession }) {
  const images = useImages(session, chapter.html);
  const doc = useDebounced(ebookPreviewDocument(book, chapter, images), 250);
  return (
    <div className="device">
      {/* Same origin (no scripts) so the book's images, held as object URLs, load. */}
      <iframe title="Ebook preview" sandbox="allow-same-origin" srcDoc={doc} />
    </div>
  );
}

function PrintPreview({ book, chapter, session }: { book: Book; chapter: Chapter; session: BookSession }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [pages, setPages] = useState<number | null>(null);
  const settled = useDebounced(book, 800);
  const [images, setImages] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    let live = true;
    bookImages(settled, session).then((m) => live && setImages(m));
    return () => {
      live = false;
    };
  }, [settled, session]);
  const jobId = useMemo(() => crypto.randomUUID(), [settled, chapter.id]);
  const zoom = Math.min(1, (PANEL_WIDTH - 32) / (TRIMS[settled.theme.trim].w * 96));
  const doc = useMemo(
    () => (images ? printFrameDoc(settled, { jobId, previewZoom: zoom, focusId: chapter.id }, images) : ''),
    [settled, jobId, zoom, chapter.id, images],
  );

  useEffect(() => {
    setPages(null);
    const onMessage = (e: MessageEvent) => {
      if (isPrintMessage(e, frame.current, jobId) && e.data.type === 'ready') setPages(e.data.pages);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [jobId]);

  return (
    <div className="print-preview">
      <p className="hint">{pages === null ? 'Laying out pages…' : `${pages} pages · ${TRIMS[settled.theme.trim].label}`}</p>
      <iframe ref={frame} title="Print preview" sandbox={PRINT_SANDBOX} srcDoc={doc} />
    </div>
  );
}

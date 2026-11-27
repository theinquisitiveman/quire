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

type PrintView = 'scroll' | 'flip';

function PrintPreview({ book, chapter, session }: { book: Book; chapter: Chapter; session: BookSession }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [pages, setPages] = useState<number | null>(null);
  const [view, setView] = useState<PrintView>('scroll');
  const [page, setPage] = useState(1);
  const viewRef = useRef(view);
  viewRef.current = view;
  const pageRef = useRef(page);
  pageRef.current = page;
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
      if (isPrintMessage(e, frame.current, jobId) && e.data.type === 'ready') {
        setPage(pageInView(frame.current));
        setPages(e.data.pages);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [jobId]);

  const go = (n: number) => pages && setPage(Math.max(1, Math.min(pages, n)));
  const goRef = useRef(go);
  goRef.current = go;

  // Follow the reader in the laid-out pages: scrolling updates the page number; in flip view,
  // keys and clicks turn pages, and contents links jump to the linked page.
  useEffect(() => {
    const win = frame.current?.contentWindow;
    const fdoc = frame.current?.contentDocument;
    if (!pages || !win || !fdoc) return;
    const onScroll = () => viewRef.current === 'scroll' && setPage(pageInView(frame.current));
    const onKey = (e: KeyboardEvent) => flipKey(e, viewRef.current, (d) => goRef.current(pageRef.current + d));
    const onClick = (e: MouseEvent) => {
      if (viewRef.current !== 'flip') return;
      const link = (e.target as Element).closest?.('a[href^="#"]');
      const target = link && fdoc.getElementById(link.getAttribute('href')!.slice(1));
      e.preventDefault();
      if (target) goRef.current(pageOf(target));
      else goRef.current(pageRef.current + (e.clientX < win.innerWidth / 2 ? -1 : 1));
    };
    win.addEventListener('scroll', onScroll);
    win.addEventListener('keydown', onKey);
    fdoc.addEventListener('click', onClick);
    return () => {
      win.removeEventListener('scroll', onScroll);
      win.removeEventListener('keydown', onKey);
      fdoc.removeEventListener('click', onClick);
    };
  }, [pages]);

  // Show the current page: in flip view on every turn, in scroll view when switching to it.
  useEffect(() => {
    const fdoc = frame.current?.contentDocument;
    if (!pages || !fdoc) return;
    fdoc.documentElement.classList.toggle('flip', view === 'flip');
    const els = fdoc.querySelectorAll<HTMLElement>('.pagedjs_page');
    els.forEach((el, i) => el.classList.toggle('current', i + 1 === pageRef.current));
    els[pageRef.current - 1]?.scrollIntoView({ block: 'start' });
    // In scroll view the page follows the scrolling, so only a change of view moves it.
  }, [pages, view, view === 'flip' ? page : 0]);

  const flipping = view === 'flip' && pages !== null;
  return (
    <div className="print-preview" onKeyDown={(e) => flipKey(e, view, (d) => go(page + d))}>
      <div className="print-bar">
        <div className="segmented" role="radiogroup" aria-label="Page view">
          {(['scroll', 'flip'] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {v === 'scroll' ? 'Scroll' : 'Flip'}
            </button>
          ))}
        </div>
        {flipping && (
          <div className="pager">
            <button onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous page">‹</button>
            <button onClick={() => go(page + 1)} disabled={page >= pages} aria-label="Next page">›</button>
          </div>
        )}
      </div>
      <p className="hint" aria-live="polite">
        {pages === null ? 'Laying out pages…' : `Page ${page} of ${pages} · ${TRIMS[settled.theme.trim].label}`}
      </p>
      <iframe ref={frame} title="Print preview" sandbox={PRINT_SANDBOX} srcDoc={doc} />
    </div>
  );
}

/** Arrow and page keys turn pages in flip view. */
function flipKey(e: { key: string; preventDefault(): void; defaultPrevented: boolean }, view: PrintView, turn: (delta: number) => void) {
  if (view !== 'flip' || e.defaultPrevented) return;
  const delta = { ArrowLeft: -1, ArrowUp: -1, PageUp: -1, ArrowRight: 1, ArrowDown: 1, PageDown: 1 }[e.key];
  if (!delta) return;
  e.preventDefault();
  turn(delta);
}

/** Page number (from 1) of the laid-out page holding `el`. */
function pageOf(el: Element): number {
  const pageEl = el.closest('.pagedjs_page');
  return pageEl ? Array.prototype.indexOf.call(pageEl.parentElement!.children, pageEl) + 1 : 1;
}

/** The page at the top of the preview frame's view. */
function pageInView(frame: HTMLIFrameElement | null): number {
  const win = frame?.contentWindow;
  const els = frame?.contentDocument?.querySelectorAll('.pagedjs_page');
  if (!win || !els?.length) return 1;
  const i = Array.from(els).findIndex((el) => el.getBoundingClientRect().bottom > win.innerHeight * 0.3);
  return i < 0 ? els.length : i + 1;
}

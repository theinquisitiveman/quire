import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A modal dialog (the native <dialog>, so focus, Escape and the backdrop behave as expected). */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    // Closed by Escape (cancel) or a click on the backdrop. Native "close" events are not used: closing the
    // dialog when it unmounts, or when React remounts it in development, fires one too.
    <dialog ref={ref} className={`modal${wide ? ' wide' : ''}`} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => e.target === ref.current && onClose()}>
      <header>
        <h2>{title}</h2>
        <button className="link" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {children}
    </dialog>
  );
}

/**
 * A text input whose value is committed on Enter or when it loses focus, for values that
 * rename files or move things (a name typed letter by letter should not rename a note each time).
 */
export function CommitInput({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <input {...rest} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(value);
      }} />
  );
}

/** A drop-down menu: a button that opens a list of actions, closed by choosing one, Escape or a click elsewhere. */
export function Menu({ label, title, children, align = 'left', className = '', keepOpen = false }: {
  label: ReactNode;
  title?: string;
  children: ReactNode;
  align?: 'left' | 'right';
  className?: string;
  /** Stay open after a choice (for settings tried one after another). */
  keepOpen?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !d.contains(e.target as Node)) d.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details ref={ref} className={`menu ${className}`}>
      <summary className="button" title={title}>{label}</summary>
      <div className={`menu-pop ${align}`} role="menu" onClick={(e) => {
        if (!keepOpen && (e.target as HTMLElement).closest('button') && ref.current) ref.current.open = false;
      }}>{children}</div>
    </details>
  );
}

/**
 * A handle on the edge of a pane, dragged (or moved with the arrow keys) to change its width.
 * `grows` is the direction that widens the pane; a double-click puts it back to its usual width.
 */
export function Splitter({ label, className, width, range, grows, onWidth }: {
  label: string;
  className: string;
  width: number;
  range: { min: number; max: number; initial: number };
  grows: 'left' | 'right';
  onWidth: (w: number) => void;
}) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const clamp = (w: number) => Math.round(Math.min(range.max, Math.max(range.min, w)));
  const end = () => {
    start.current = null;
    document.body.classList.remove('resizing');
  };
  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} aria-valuemin={range.min} aria-valuemax={range.max}
      tabIndex={0} className={`splitter ${className}`} title={`${label}: drag to resize, double-click to reset`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: width };
        document.body.classList.add('resizing');
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const dx = e.clientX - start.current.x;
        onWidth(clamp(start.current.w + (grows === 'right' ? dx : -dx)));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onWidth(range.initial)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const wider = (e.key === 'ArrowRight') === (grows === 'right');
          onWidth(clamp(width + (wider ? step : -step)));
        }
      }} />
  );
}

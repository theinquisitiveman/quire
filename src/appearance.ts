import { useSyncExternalStore } from 'react';

/** How the app looks: light or dark, the accent colour, and the font text is written in. Kept per device. */
export interface Appearance {
  mode: 'system' | 'light' | 'dark';
  accent: Accent;
  editorFont: 'sans' | 'serif';
  /** Widths of the navigator and the side panel, in pixels, as last dragged. */
  sideWidth: number;
  panelWidth: number;
}

export const SIDE_WIDTH = { min: 180, max: 480, initial: 256 };
export const PANEL_WIDTH = { min: 300, max: 820, initial: 420 };
const width = (v: unknown, r: typeof SIDE_WIDTH) => (typeof v === 'number' && v >= r.min && v <= r.max ? Math.round(v) : r.initial);

export const ACCENTS = { blue: 'Blue', purple: 'Purple', pink: 'Rose', green: 'Green', amber: 'Amber' } as const;
export type Accent = keyof typeof ACCENTS;

const KEY = 'quire.appearance';
const DEFAULT: Appearance = { mode: 'system', accent: 'blue', editorFont: 'sans', sideWidth: SIDE_WIDTH.initial, panelWidth: PANEL_WIDTH.initial };

function read(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>;
    return {
      mode: saved.mode === 'light' || saved.mode === 'dark' ? saved.mode : DEFAULT.mode,
      accent: saved.accent && saved.accent in ACCENTS ? saved.accent : DEFAULT.accent,
      editorFont: saved.editorFont === 'serif' ? 'serif' : DEFAULT.editorFont,
      sideWidth: width(saved.sideWidth, SIDE_WIDTH),
      panelWidth: width(saved.panelWidth, PANEL_WIDTH),
    };
  } catch {
    return DEFAULT;
  }
}

let current = read();
const listeners = new Set<() => void>();

function apply() {
  const root = document.documentElement;
  root.dataset.mode = current.mode;
  root.dataset.accent = current.accent;
  root.dataset.editorFont = current.editorFont;
  root.style.setProperty('--side-w', `${current.sideWidth}px`);
  root.style.setProperty('--panel-w', `${current.panelWidth}px`);
}
apply();

export function setAppearance(patch: Partial<Appearance>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* kept for this session */
  }
  apply();
  listeners.forEach((l) => l());
}

export const useAppearance = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );

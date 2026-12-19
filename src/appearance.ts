import { useSyncExternalStore } from 'react';

/** How the app looks: light or dark, the accent colour, and the font text is written in. Kept per device. */
export interface Appearance {
  mode: 'system' | 'light' | 'dark';
  accent: Accent;
  editorFont: 'sans' | 'serif';
}

export const ACCENTS = { blue: 'Blue', purple: 'Purple', pink: 'Rose', green: 'Green', amber: 'Amber' } as const;
export type Accent = keyof typeof ACCENTS;

const KEY = 'quire.appearance';
const DEFAULT: Appearance = { mode: 'system', accent: 'blue', editorFont: 'sans' };

function read(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>;
    return {
      mode: saved.mode === 'light' || saved.mode === 'dark' ? saved.mode : DEFAULT.mode,
      accent: saved.accent && saved.accent in ACCENTS ? saved.accent : DEFAULT.accent,
      editorFont: saved.editorFont === 'serif' ? 'serif' : DEFAULT.editorFont,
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

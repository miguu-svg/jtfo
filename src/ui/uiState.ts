/**
 * Zustand der Oberfläche, der nichts mit dem Turnier zu tun hat:
 * Farbschema, gewähltes Turnier in Schritt 2, Befehlspalette, Schrittwechsel mit Übergang.
 */
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

type Listener = () => void;

function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set: (v: T) => {
      if (Object.is(v, value)) return;
      value = v;
      listeners.forEach((l) => l());
    },
    subscribe: (l: Listener) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* Farbschema                                                          */
/* ------------------------------------------------------------------ */

export type ThemeChoice = 'system' | 'light' | 'dark';
const THEME_KEY = 'jtfo-turnierplaner:theme';

/**
 * Was die Umgebung vorgibt (z. B. ein einbettender Viewer), bevor die App etwas setzt.
 * Hat das Startskript in index.html die gespeicherte Wahl schon gesetzt, ist das keine Vorgabe der Umgebung.
 */
const hostTheme = (() => {
  if (typeof document === 'undefined') return undefined;
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem('jtfo-turnierplaner:theme');
  } catch {
    /* ohne Speicher */
  }
  return stored === 'light' || stored === 'dark' ? undefined : document.documentElement.dataset.theme;
})();

function readTheme(): ThemeChoice {
  try {
    const t = window.localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch {
    /* ohne Speicher: Systemwahl */
  }
  return 'system';
}

function applyTheme(t: ThemeChoice) {
  const root = document.documentElement;
  if (t === 'system') {
    if (hostTheme) root.dataset.theme = hostTheme;
    else delete root.dataset.theme;
  } else {
    root.dataset.theme = t;
  }
  // Die Browserleiste folgt der Wahl, nicht nur dem System.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const forDark = (m.media || '').includes('dark');
    m.content = t === 'system' ? (forDark ? '#060b14' : '#f1f4f6') : t === 'dark' ? '#060b14' : '#f1f4f6';
  });
}

const theme = store<ThemeChoice>(typeof window !== 'undefined' ? readTheme() : 'system');
if (typeof document !== 'undefined') applyTheme(theme.get());

export function setTheme(t: ThemeChoice) {
  theme.set(t);
  applyTheme(t);
  try {
    if (t === 'system') window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, t);
  } catch {
    /* ohne Speicher weiter */
  }
}

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(theme.subscribe, theme.get, theme.get);
}

/** Ist gerade das dunkle Schema aktiv (egal ob gewählt oder vom System)? */
export function isDark(): boolean {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/* ------------------------------------------------------------------ */
/* Gewähltes Turnier (Schritt 2)                                       */
/* ------------------------------------------------------------------ */

const selected = store<string | null>(null);
export const selectTournament = (id: string | null) => selected.set(id);
export function useSelectedTournament(): string | null {
  return useSyncExternalStore(selected.subscribe, selected.get, selected.get);
}

/* ------------------------------------------------------------------ */
/* Befehlspalette                                                      */
/* ------------------------------------------------------------------ */

const palette = store(false);
export const openPalette = () => palette.set(true);
export const closePalette = () => palette.set(false);
export const togglePalette = () => palette.set(!palette.get());
export function usePaletteOpen(): boolean {
  return useSyncExternalStore(palette.subscribe, palette.get, palette.get);
}

/* ------------------------------------------------------------------ */
/* Bewegung                                                            */
/* ------------------------------------------------------------------ */

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

/**
 * Führt eine Zustandsänderung als Seitenübergang aus (View Transitions API).
 * Ohne Unterstützung oder bei reduzierter Bewegung passiert die Änderung sofort.
 */
export function withTransition(dir: 'fwd' | 'back' | 'none', update: () => void) {
  const doc = document as VTDocument;
  if (dir === 'none' || !doc.startViewTransition || reducedMotion()) {
    update();
    return;
  }
  document.documentElement.dataset.dir = dir;
  const t = doc.startViewTransition(() => {
    flushSync(update);
  });
  t.finished.finally(() => {
    delete document.documentElement.dataset.dir;
  });
}

/* ------------------------------------------------------------------ */
/* Kurzmeldungen                                                       */
/* ------------------------------------------------------------------ */

export interface Toast {
  id: number;
  text: string;
  /** Rückgängig anbieten? Gilt nur für die Datenänderung, zu der die Meldung gehört. */
  undo: boolean;
  /** Wiederholen anbieten (nach einem Rückgängig)? */
  redo: boolean;
  /** Zeitpunkt der Meldung (performance.now) */
  at: number;
}

const toastStore = store<Toast | null>(null);
let toastId = 0;
let toastTimer = 0;
/** Zeitpunkt der letzten Datenänderung (performance.now), -1 = noch keine */
let dataAt = -1;
/** Meldung und Änderung aus demselben Handgriff liegen höchstens so weit auseinander. */
const SAME_GESTURE_MS = 250;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Vom Store bei jeder Datenänderung gerufen. Eine ältere Meldung mit "Rückgängig" verschwindet,
 * damit ihr Knopf nie eine andere Änderung zurücknimmt als die angekündigte.
 */
export function markDataChange() {
  dataAt = now();
  const t = toastStore.get();
  if (t && (t.undo || t.redo) && dataAt - t.at > SAME_GESTURE_MS) {
    window.clearTimeout(toastTimer);
    toastStore.set(null);
  }
}

/**
 * Zeigt eine kurze Meldung in der Fußleiste; sie verschwindet von selbst.
 * "Rückgängig" erscheint nur, wenn die Meldung zu einer Datenänderung aus demselben Handgriff gehört.
 */
export function notify(text: string, undo = true, redo = false) {
  toastId += 1;
  const id = toastId;
  const at = now();
  toastStore.set({ id, text, undo, redo, at });
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastStore.set(null), 6000);
  if (undo && !(dataAt >= 0 && at - dataAt <= SAME_GESTURE_MS)) {
    // Die Änderung kann im selben Handgriff auch erst nach der Meldung kommen; sonst gehört der Knopf zu nichts.
    window.setTimeout(() => {
      const t = toastStore.get();
      if (t && t.id === id && !(dataAt >= at)) toastStore.set({ ...t, undo: false });
    }, 0);
  }
}
/** Meldung nach "Rückgängig" oder "Wiederholen": bietet den jeweiligen Gegenschritt an. */
export function notifyHistory(text: string, offer: 'undo' | 'redo') {
  toastId += 1;
  toastStore.set({ id: toastId, text, undo: offer === 'undo', redo: offer === 'redo', at: now() });
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastStore.set(null), 6000);
}
export const clearToast = () => toastStore.set(null);
/** Solange Zeiger oder Fokus auf der Meldung liegen, bleibt sie stehen. */
export const pauseToast = () => window.clearTimeout(toastTimer);
export const resumeToast = () => {
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastStore.set(null), 4000);
};
export function useToast(): Toast | null {
  return useSyncExternalStore(toastStore.subscribe, toastStore.get, toastStore.get);
}

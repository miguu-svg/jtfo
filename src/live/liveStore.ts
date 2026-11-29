/**
 * Zustand des Live-Modus auf dem Gerät der Turnierleitung:
 * Ist ein Live-Server erreichbar, läuft eine Übertragung, wann ging der letzte Stand raus?
 */
import { useSyncExternalStore } from 'react';
import type { AppState } from '../engine/types';
import { toLiveState } from './snapshot';
import { appBase, drawUrl, helperUrl, liveInfo, loadSession, newPin, newSession, pullInbox, pushLive, reportUrl, saveSession, screenUrl, stopLive, viewerUrl, voteUrl, type InboxItem, type LiveSession } from './sync';
import { cardToken } from './cardToken';

export interface LiveStatus {
  /** null = noch nicht geprüft */
  available: boolean | null;
  /** Adressen, unter denen der Server im WLAN erreichbar ist */
  urls: string[];
  /** Adresse, die im QR-Code steht (kann von der Adresse am Laptop abweichen) */
  publicBase: string;
  session: LiveSession | null;
  phase: 'idle' | 'sending' | 'ok' | 'error';
  lastPush: number | null;
  rev: number | null;
  error: string | null;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let status: LiveStatus = { available: null, urls: [], publicBase: '', session: null, phase: 'idle', lastPush: null, rev: null, error: null };

function set(patch: Partial<LiveStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function useLive(): LiveStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => status,
    () => status,
  );
}

const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';

/** Prüft, ob hinter dieser Seite ein Live-Server steht, und holt eine laufende Übertragung zurück. */
export async function checkLive(): Promise<void> {
  const base = appBase();
  const info = await liveInfo(base);
  // Am Laptop über localhost geöffnet: Handys brauchen die Adresse im WLAN.
  const publicBase = info.ok && isLocalHost(window.location.hostname) && info.urls.length ? info.urls[0] : base;
  const saved = info.ok ? loadSession() : null;
  set({ available: info.ok, urls: info.urls, publicBase, session: saved && saved.base === base ? saved : null });
}

export function setPublicBase(url: string) {
  set({ publicBase: url });
}

export function liveLink(): string {
  return status.session ? viewerUrl({ base: status.publicBase || status.session.base, code: status.session.code }) : '';
}

/** Ziel für Links und QR-Codes: Code der Übertragung unter der Adresse, die Handys erreichen. */
const target = () => (status.session ? { base: status.publicBase || status.session.base, code: status.session.code } : null);
export const liveScreenLink = (): string => {
  const t = target();
  return t ? screenUrl(t) : '';
};
export const liveHelperLink = (): string => {
  const t = target();
  return t ? helperUrl(t) : '';
};
/** Adresse der Abstimmung, mit Spielnummer für die Schiedsrichterkarte; '' ohne laufende Übertragung. */
export const liveVoteLink = (matchNr?: number): string => {
  const t = target();
  return t ? voteUrl(t, matchNr) : '';
};

/** Adresse der Auslosung per Handy; '' ohne laufende Übertragung. */
export const liveDrawLink = (): string => {
  const t = target();
  return t ? drawUrl(t) : '';
};

/** Adresse des Spielberichts für die Schiedsrichterkarte; '' ohne laufende Übertragung. */
export const liveReportLink = (matchId: string, matchNr: number): string => {
  const t = target();
  return t && status.session ? reportUrl(t, matchNr, cardToken(status.session.key, matchId)) : '';
};

/** Neue Helfer-PIN: Die alte gilt ab der nächsten Übertragung nicht mehr. */
export function renewPin(app: AppState): void {
  if (!status.session) return;
  const session = { ...status.session, pin: newPin() };
  saveSession(session);
  set({ session });
  void sendLive(app);
}

let polling = false;
/** Holt Spielstände von Helfern und Stimmen ab; apply übernimmt sie in den Stand. */
export async function pollInbox(apply: (items: InboxItem[]) => void): Promise<void> {
  const session = status.session;
  if (!session || polling) return;
  polling = true;
  try {
    const res = await pullInbox(session);
    if (!res.ok || status.session?.code !== session.code) return;
    if (res.items.length) apply(res.items);
    if (res.seq !== session.seen) {
      const next = { ...status.session, seen: res.seq };
      saveSession(next);
      set({ session: next });
    }
  } finally {
    polling = false;
  }
}

let retryTimer = 0;

/** Sendet den aktuellen Stand. Scheitert es (Funkloch, Drosselung), folgt nach sechs Sekunden ein weiterer Versuch. */
export async function sendLive(app: AppState): Promise<void> {
  const session = status.session;
  if (!session) return;
  window.clearTimeout(retryTimer);
  set({ phase: 'sending' });
  const res = await pushLive(session, toLiveState(app));
  if (status.session?.code !== session.code) return; // inzwischen beendet
  if (res.ok) set({ phase: 'ok', lastPush: res.updatedAt, rev: res.rev, error: null });
  else {
    set({ phase: 'error', error: res.error });
    retryTimer = window.setTimeout(() => sendLive(app), 6000);
  }
}

export async function startLive(app: AppState): Promise<void> {
  const session = newSession(appBase());
  saveSession(session);
  set({ session, phase: 'sending', error: null, lastPush: null, rev: null });
  await sendLive(app);
}

export async function endLive(): Promise<void> {
  const session = status.session;
  window.clearTimeout(retryTimer);
  saveSession(null);
  set({ session: null, phase: 'idle', lastPush: null, rev: null, error: null });
  if (session) await stopLive(session);
}

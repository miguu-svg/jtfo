/**
 * Live-Modus: Abgleich zwischen der App der Turnierleitung und den Handys.
 *
 * Die Turnierleitung schickt ihren Stand unter einem kurzen Code an den Live-Server (pushLive),
 * die Handys holen ihn regelmäßig ab (pullLive). Schreiben darf nur, wer den Schlüssel kennt;
 * der Schlüssel verlässt das Gerät der Turnierleitung nur in dieser einen Kopfzeile.
 */
import { isLiveState, type LiveState } from './snapshot';

export interface LiveSession {
  code: string;
  key: string;
  /** Verzeichnis-URL der App mit abschließendem "/". */
  base: string;
}

export interface LiveEnvelope {
  rev: number;
  updatedAt: number;
  state: LiveState;
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE = /^[2-9A-HJ-NP-Z]{6}$/;
const KEY = /^[0-9a-f]{32}$/;
const STORAGE_KEY = 'jtfo-turnierplaner:live';
const TIMEOUT = 6000;
const MAX_BYTES = 256 * 1024;

const NO_SERVER = 'Hier läuft kein Live-Server.';
const NO_ANSWER = 'Der Live-Server antwortet nicht.';

/** Ursprung und Pfad der App ohne Dateiname, Query und Hash; endet auf "/". */
export function appBase(): string {
  if (typeof location === 'undefined') return 'http://localhost/';
  const u = new URL(location.href);
  const path = u.pathname.endsWith('/') ? u.pathname : u.pathname.slice(0, u.pathname.lastIndexOf('/') + 1);
  return `${u.origin}${path || '/'}`;
}

function randomBytes(n: number): Uint8Array {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return a;
}

/** Neuer Code (6 gut lesbare Zeichen) und neuer Schreibschlüssel. */
export function newSession(base: string = appBase()): LiveSession {
  // 256 ist durch 32 teilbar: jedes Zeichen ist gleich wahrscheinlich
  const code = Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join('');
  const key = Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  return { code, key, base: base.endsWith('/') ? base : `${base}/` };
}

export function viewerUrl(session: Pick<LiveSession, 'base' | 'code'>): string {
  return `${session.base}?live=${session.code}`;
}

/** Liest ?live=CODE aus der Adresse; null, wenn keiner oder ein ungültiger Code dasteht. */
export function liveCodeFromLocation(): string | null {
  if (typeof location === 'undefined') return null;
  const raw = new URLSearchParams(location.search).get('live');
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

/* ------------------------------------------------------------------ */
/* Netz                                                                */
/* ------------------------------------------------------------------ */

interface Answer {
  status: number;
  /** null, wenn keine JSON-Antwort kam (z. B. eine HTML-Seite eines reinen Dateiservers). */
  data: Record<string, unknown> | null;
}

async function request(base: string, path: string, init: RequestInit = {}, timeoutMs = TIMEOUT): Promise<Answer | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(new URL(`api/live/${path}`, base), { ...init, cache: 'no-store', signal: ctrl.signal });
    const type = res.headers.get('content-type') ?? '';
    let data: Record<string, unknown> | null = null;
    if (type.includes('application/json')) {
      try {
        const parsed: unknown = await res.json();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
      } catch {
        data = null;
      }
    }
    return { status: res.status, data };
  } catch {
    return null; // nicht erreichbar oder Zeit abgelaufen
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fragt den Live-Server, ob es ihn gibt und unter welchen Adressen ihn Handys im WLAN erreichen.
 * Damit zeigt der QR-Code nicht auf "localhost", wenn die Turnierleitung die Seite so geöffnet hat.
 */
export async function liveInfo(base: string = appBase(), timeoutMs = 2500): Promise<{ ok: boolean; urls: string[] }> {
  const a = await request(base, '_ping', {}, timeoutMs);
  if (!a || a.status !== 200 || !a.data || a.data.ok !== true || a.data.name !== 'jtfo-live') return { ok: false, urls: [] };
  const urls: string[] = [];
  if (Array.isArray(a.data.urls)) {
    a.data.urls.forEach((u) => {
      if (typeof u !== 'string' || u.length > 200) return;
      try {
        const parsed = new URL(u);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
        urls.push(parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`);
      } catch {
        /* keine Adresse */
      }
    });
  }
  return { ok: true, urls };
}

/** Gibt es unter dieser Adresse einen Live-Server? Ein reiner Dateiserver zählt nicht. */
export async function probeLive(base: string = appBase(), timeoutMs = 2500): Promise<boolean> {
  return (await liveInfo(base, timeoutMs)).ok;
}

function pushError(a: Answer): string {
  if (!a.data) return NO_SERVER;
  if (a.status === 403) return 'Dieser Code gehört zu einem anderen Gerät.';
  if (a.status === 413) return 'Der Turnierstand ist zu groß für den Live-Server.';
  if (a.status === 422 || a.status === 400) return 'Der Live-Server hat den Turnierstand nicht angenommen.';
  if (a.status === 429) return 'Zu viele Änderungen in kurzer Zeit. Der Stand wird gleich erneut gesendet.';
  if (a.status === 401) return 'Der Schlüssel für diesen Code fehlt.';
  return 'Der Live-Server hat einen Fehler gemeldet.';
}

/** Schickt den aktuellen Stand an den Live-Server. */
export async function pushLive(session: LiveSession, state: LiveState): Promise<{ ok: true; rev: number; updatedAt: number } | { ok: false; error: string }> {
  if (!CODE.test(session.code) || !KEY.test(session.key)) return { ok: false, error: 'Der Live-Code ist ungültig. Starte den Live-Modus neu.' };
  const body = JSON.stringify({ state });
  if (new TextEncoder().encode(body).length > MAX_BYTES) return { ok: false, error: 'Der Turnierstand ist zu groß für den Live-Server.' };
  const a = await request(session.base, session.code, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-live-key': session.key }, body });
  if (!a) return { ok: false, error: NO_ANSWER };
  if (a.status === 200 && a.data && typeof a.data.rev === 'number' && typeof a.data.updatedAt === 'number') {
    return { ok: true, rev: a.data.rev, updatedAt: a.data.updatedAt };
  }
  return { ok: false, error: pushError(a) };
}

/** Holt den Stand zu einem Code. Mit sinceRev kommt "unchanged", wenn sich nichts getan hat. */
export async function pullLive(base: string, code: string, sinceRev?: number): Promise<{ status: 'ok'; env: LiveEnvelope } | { status: 'unchanged' } | { status: 'missing' } | { status: 'error'; error: string }> {
  const c = code.trim().toUpperCase();
  if (!CODE.test(c)) return { status: 'missing' };
  const a = await request(base, sinceRev !== undefined && Number.isInteger(sinceRev) ? `${c}?rev=${sinceRev}` : c);
  if (!a) return { status: 'error', error: NO_ANSWER };
  if (!a.data) return { status: 'error', error: NO_SERVER };
  if (a.status === 404) return { status: 'missing' };
  if (a.status !== 200) return { status: 'error', error: 'Der Live-Server hat einen Fehler gemeldet.' };
  if (a.data.unchanged === true) return { status: 'unchanged' };
  const { rev, updatedAt, state } = a.data;
  if (typeof rev !== 'number' || typeof updatedAt !== 'number' || !isLiveState(state)) return { status: 'error', error: 'Der Live-Stand ist beschädigt.' };
  return { status: 'ok', env: { rev, updatedAt, state } };
}

/** Beendet die Übertragung: Der Stand wird vom Live-Server gelöscht. */
export async function stopLive(session: LiveSession): Promise<boolean> {
  if (!CODE.test(session.code)) return false;
  const a = await request(session.base, session.code, { method: 'DELETE', headers: { 'x-live-key': session.key } });
  return !!a && a.status === 200 && a.data?.ok === true;
}

/* ------------------------------------------------------------------ */
/* Sitzung merken                                                      */
/* ------------------------------------------------------------------ */

export function loadSession(): LiveSession | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<LiveSession> | null;
    if (!s || typeof s.code !== 'string' || typeof s.key !== 'string' || typeof s.base !== 'string') return null;
    if (!CODE.test(s.code) || !KEY.test(s.key) || !/^https?:\/\//.test(s.base)) return null;
    return { code: s.code, key: s.key, base: s.base };
  } catch {
    return null;
  }
}

export function saveSession(s: LiveSession | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ohne Speicher weiter */
  }
}

/**
 * Live-Modus: Abgleich zwischen der App der Turnierleitung und den Handys.
 *
 * Die Turnierleitung schickt ihren Stand unter einem kurzen Code an den Live-Server (pushLive),
 * die Handys holen ihn regelmäßig ab (pullLive). Schreiben darf nur, wer den Schlüssel kennt;
 * der Schlüssel verlässt das Gerät der Turnierleitung nur in dieser einen Kopfzeile.
 */
import type { RawResult, Vote } from '../engine/types';
import type { DrawRequest } from '../engine/draw';
import { isLiveState, type LiveState } from './snapshot';

export interface LiveSession {
  code: string;
  key: string;
  /** Verzeichnis-URL der App mit abschließendem "/". */
  base: string;
  /** PIN für Helferinnen und Helfer, die am Feld Spielstände eintragen (6 Ziffern) */
  pin: string;
  /** Nummer des letzten verarbeiteten Eintrags aus dem Eingangskorb */
  seen: number;
}

/** Was Helfer und Abstimmende an die Turnierleitung schicken. */
export type InboxItem =
  | { seq: number; at: number; kind: 'score'; matchId: string; raw: RawResult; final: boolean }
  | { seq: number; at: number; kind: 'vote'; vote: Vote }
  | { seq: number; at: number; kind: 'report'; matchId: string; matchNr: number; token: string; raw: RawResult | null; fairness: (number | null)[]; best: Partial<Record<'player' | 'keeper', { team: number; no: number; name: string }>>; note: string; fairPick?: 0 | 1 | null }
  | DrawRequest;

/** Was der Schiedsrichter über die Karte meldet. */
export interface CardReport {
  matchId: string;
  matchNr: number;
  token: string;
  /** Endstand; null = kein Ergebnis gemeldet */
  raw: RawResult | null;
  fairness: (number | null)[];
  best: Partial<Record<'player' | 'keeper', { team: number; no: number; name: string }>>;
  note: string;
  /** Fair-Play-Mannschaft des Spiels: 0 = erstgenannte, 1 = zweitgenannte, null = keine gewählt */
  fairPick: 0 | 1 | null;
}

/** Welche Seite die Adresse verlangt: Handy-Ansicht, Vollbild, Helfer-Eingabe oder Abstimmung. */
export type Route = { kind: 'live' | 'screen' | 'helper' | 'vote' | 'draw'; code: string; match?: number } | { kind: 'report'; code: string; match: number; token: string } | { kind: 'screen-local' };

export interface LiveEnvelope {
  rev: number;
  updatedAt: number;
  state: LiveState;
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE = /^[2-9A-HJ-NP-Z]{6}$/;
const KEY = /^[0-9a-f]{32}$/;
const PIN = /^[0-9A-Za-z]{4,12}$/;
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
  return { code, key, base: base.endsWith('/') ? base : `${base}/`, pin: newPin(), seen: 0 };
}

/** Sechs Ziffern für den Helfer-Zugang. */
export function newPin(): string {
  // Werte ab 250 verwerfen: so ist jede Ziffer gleich wahrscheinlich
  let out = '';
  while (out.length < 6) {
    randomBytes(12).forEach((b) => {
      if (b < 250 && out.length < 6) out += String(b % 10);
    });
  }
  return out;
}

type Target = Pick<LiveSession, 'base' | 'code'>;

export function viewerUrl(session: Target): string {
  return `${session.base}?live=${session.code}`;
}
/** Vollbild für Beamer oder Fernseher auf einem anderen Gerät. */
export function screenUrl(session: Target): string {
  return `${session.base}?screen=${session.code}`;
}
/** Vollbild auf diesem Gerät (zweiter Bildschirm): liest den Stand direkt aus dem Browser, ohne Live-Server. */
export function localScreenUrl(base: string = appBase()): string {
  return `${base}?screen=local`;
}
/** Eingabe der Spielstände am Feld (fragt nach der Helfer-PIN). */
export function helperUrl(session: Target): string {
  return `${session.base}?helfer=${session.code}`;
}
/** Abstimmung über beste Spielerin / besten Spieler; mit Spielnummer für die Schiedsrichterkarte. */
export function voteUrl(session: Target, matchNr?: number): string {
  return `${session.base}?vote=${session.code}${matchNr ? `&m=${matchNr}` : ''}`;
}

/** Auslosung der Staffeln per Handy. */
export function drawUrl(session: Target): string {
  return `${session.base}?los=${session.code}`;
}

/** Spielbericht von der Schiedsrichterkarte: Code, Spielnummer und Kartenschlüssel. */
export function reportUrl(session: Target, matchNr: number, token: string): string {
  return `${session.base}?bericht=${session.code}&m=${matchNr}&k=${token}`;
}

/** Liest aus der Adresse, welche Sonderansicht gemeint ist; null = der Planer selbst. */
export function routeFromLocation(): Route | null {
  if (typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search);
  if (q.get('screen') === 'local') return { kind: 'screen-local' };
  const rep = q.get('bericht');
  if (rep) {
    const code = rep.trim().toUpperCase();
    const m = Number(q.get('m'));
    const token = (q.get('k') ?? '').trim().toLowerCase();
    if (CODE.test(code) && Number.isInteger(m) && m >= 1 && m <= 400 && /^[0-9a-f]{12}$/.test(token)) return { kind: 'report', code, match: m, token };
  }
  const kinds: [string, 'live' | 'screen' | 'helper' | 'vote' | 'draw'][] = [
    ['live', 'live'],
    ['screen', 'screen'],
    ['helfer', 'helper'],
    ['vote', 'vote'],
    ['los', 'draw'],
  ];
  for (const [param, kind] of kinds) {
    const raw = q.get(param);
    if (!raw) continue;
    const code = raw.trim().toUpperCase();
    if (!CODE.test(code)) continue;
    const m = Number(q.get('m'));
    return kind === 'vote' && Number.isInteger(m) && m >= 1 && m <= 400 ? { kind, code, match: m } : { kind, code };
  }
  return null;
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
  const body = JSON.stringify({ state, helperPin: PIN.test(session.pin) ? session.pin : null });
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
/* Rückkanal: Helfer am Feld und Abstimmung                            */
/* ------------------------------------------------------------------ */

export type PostResult = 'ok' | 'bad_pin' | 'missing' | 'slow' | 'invalid' | 'error';

async function post(base: string, code: string, body: Record<string, unknown>, pin?: string): Promise<PostResult> {
  const c = code.trim().toUpperCase();
  if (!CODE.test(c)) return 'missing';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (pin !== undefined) headers['x-helper-pin'] = pin;
  const a = await request(base, c, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!a || !a.data) return 'error';
  if (a.status === 200 && a.data.ok === true) return 'ok';
  if (a.status === 403) return 'bad_pin';
  if (a.status === 404) return 'missing';
  if (a.status === 429) return 'slow';
  if (a.status === 422 || a.status === 400) return 'invalid';
  return 'error';
}

/** Prüft die Helfer-PIN, ohne etwas zu senden. */
export function helperHello(base: string, code: string, pin: string): Promise<PostResult> {
  return post(base, code, { kind: 'hello' }, pin);
}

/** Helfer meldet einen Spielstand: final = Endstand, sonst Zwischenstand eines laufenden Spiels. */
export function postScore(base: string, code: string, pin: string, score: { matchId: string; raw: RawResult; final: boolean }): Promise<PostResult> {
  return post(base, code, { kind: 'score', ...score }, pin);
}

/** Schickt den Spielbericht von der Schiedsrichterkarte. */
export function postReport(base: string, code: string, report: CardReport): Promise<PostResult> {
  return post(base, code, { kind: 'report', ...report });
}

/** „Los ziehen“ für eine Mannschaft; die Turnierleitung lost die Staffel und veröffentlicht sie. */
export function postDraw(base: string, code: string, draw: { tId: string; team: number; device: string }): Promise<PostResult> {
  return post(base, code, { kind: 'draw', ...draw });
}

/** Gibt eine Stimme ab; dieselbe Kennung (id) ersetzt eine frühere Stimme. */
export function postVote(base: string, code: string, vote: Omit<Vote, 'at'>): Promise<PostResult> {
  return post(base, code, { kind: 'vote', vote });
}

function isInboxItem(x: unknown): x is InboxItem {
  if (!x || typeof x !== 'object') return false;
  const i = x as Record<string, unknown>;
  if (typeof i.seq !== 'number' || typeof i.at !== 'number') return false;
  if (i.kind === 'score') return typeof i.matchId === 'string' && Array.isArray(i.raw) && i.raw.length <= 12 && i.raw.every((v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 999)) && typeof i.final === 'boolean';
  if (i.kind === 'report') {
    return typeof i.matchId === 'string' && typeof i.matchNr === 'number' && typeof i.token === 'string' && (i.raw === null || Array.isArray(i.raw)) && Array.isArray(i.fairness) && !!i.best && typeof i.best === 'object';
  }
  if (i.kind === 'draw') return typeof i.tId === 'string' && typeof i.team === 'number' && Number.isInteger(i.team) && i.team >= 0 && i.team < 12 && typeof i.device === 'string' && i.device.length <= 40;
  if (i.kind === 'vote') {
    const v = i.vote as Record<string, unknown> | null;
    return !!v && typeof v === 'object' && typeof v.id === 'string' && typeof v.tId === 'string' && (v.cat === 'player' || v.cat === 'keeper') && typeof v.team === 'number' && typeof v.no === 'number' && typeof v.at === 'number';
  }
  return false;
}

/** Holt, was seit dem letzten Mal im Eingangskorb gelandet ist (nur die Turnierleitung). */
export async function pullInbox(session: LiveSession): Promise<{ ok: true; seq: number; items: InboxItem[] } | { ok: false }> {
  if (!CODE.test(session.code) || !KEY.test(session.key)) return { ok: false };
  const a = await request(session.base, `${session.code}?inbox=${Math.max(0, Math.floor(session.seen) || 0)}`, { headers: { 'x-live-key': session.key } });
  if (!a || a.status !== 200 || !a.data || typeof a.data.seq !== 'number' || !Array.isArray(a.data.items)) return { ok: false };
  return { ok: true, seq: a.data.seq, items: a.data.items.filter(isInboxItem) };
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
    // ältere Sitzungen kennen noch keine PIN
    return { code: s.code, key: s.key, base: s.base, pin: typeof s.pin === 'string' && PIN.test(s.pin) ? s.pin : newPin(), seen: typeof s.seen === 'number' && s.seen >= 0 ? s.seen : 0 };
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

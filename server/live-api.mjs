/**
 * Live-Modus: die reine API-Logik, ohne Netzwerkbindung.
 *
 * Der kleine Server (live-server.mjs), das Vite-Dev-Plugin und die Tests rufen dieselbe
 * Funktion auf: handle(method, path, headers, bodyText) -> { status, headers, body }.
 *
 *   GET    api/live/_ping          -> { ok, name, v, urls }
 *   PUT    api/live/:code          -> { rev, updatedAt }        Header x-live-key, Body { state }
 *   GET    api/live/:code[?rev=N]  -> { rev, updatedAt, state } oder { unchanged: true, rev }
 *   DELETE api/live/:code          -> { ok: true }              Header x-live-key
 *
 * Gespeichert wird nur der Turnierstand und ein SHA-256-Hash des Schreibschlüssels.
 * Keine Cookies, keine Protokollierung von Inhalten.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

/** Zeichen ohne Verwechslungsgefahr (kein 0/O, 1/I). */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_PATTERN = /^[2-9A-HJ-NP-Z]{6}$/;
const API_MARK = '/api/live/';

/**
 * @typedef {object} LiveApiOptions
 * @property {number} [maxBytes]         größter Body in Bytes (Standard 256 KB)
 * @property {number} [ttlMs]            Verfall nach der letzten Änderung (Standard 24 h)
 * @property {number} [maxCodes]         höchstens so viele Codes gleichzeitig (Standard 200)
 * @property {number} [writesPerMinute]  Schreibzugriffe je Minute und Code (Standard 30)
 * @property {number} [createsPerMinute] neue Codes je Minute insgesamt (Standard 20)
 * @property {string} [dataFile]         optional: Datei, in der der Stand Neustarts überlebt
 * @property {string[]} [urls]           Adressen, unter denen der Server im WLAN erreichbar ist
 * @property {() => number} [now]        Uhr (für Tests)
 * @property {LiveStorage} [storage]     optional: gemeinsamer Speicher (z. B. auf Vercel), sonst im Arbeitsspeicher
 * @property {number} [cdnCacheSeconds]  optional: so lange darf ein CDN Lese-Antworten zwischenspeichern
 */

/**
 * Speicher, den mehrere Server-Instanzen teilen (z. B. Vercel Runtime Cache).
 * @typedef {object} LiveStorage
 * @property {(code: string) => Promise<unknown>} get
 * @property {(code: string, entry: LiveEntry, ttlSeconds: number) => Promise<void>} set
 * @property {(code: string) => Promise<void>} delete
 */

/**
 * @typedef {object} LiveEntry
 * @property {string} keyHash
 * @property {number} rev
 * @property {number} updatedAt
 * @property {unknown} state
 * @property {number[]} writes  Zeitpunkte der letzten Schreibzugriffe (Drosselung)
 */

/** @typedef {{ status: number, headers: Record<string, string>, body: string }} LiveResponse */

const sha256 = (/** @type {string} */ s) => createHash('sha256').update(s, 'utf8').digest('hex');

function sameHash(/** @type {string} */ a, /** @type {string} */ b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** Nur http(s)-Adressen mit abschließendem "/" durchlassen. */
function cleanUrls(/** @type {unknown} */ list) {
  if (!Array.isArray(list)) return [];
  /** @type {string[]} */
  const out = [];
  for (const u of list) {
    if (typeof u !== 'string' || u.length > 200 || !/^https?:\/\/[^\s]+$/i.test(u)) continue;
    out.push(u.endsWith('/') ? u : `${u}/`);
  }
  return out.slice(0, 16);
}

/** Einfache Strukturprüfung; die genaue Prüfung macht die App (isLiveState). */
function plausibleState(/** @type {unknown} */ s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
  const st = /** @type {Record<string, unknown>} */ (s);
  if (st.v !== 1) return false;
  if (!Array.isArray(st.tournaments) || st.tournaments.length > 4) return false;
  if (!st.venue || typeof st.venue !== 'object' || Array.isArray(st.venue)) return false;
  return true;
}

/**
 * @param {LiveApiOptions} [options]
 */
export function createLiveApi(options = {}) {
  const maxBytes = options.maxBytes ?? 256 * 1024;
  const ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000;
  const maxCodes = options.maxCodes ?? 200;
  const writesPerMinute = options.writesPerMinute ?? 30;
  const createsPerMinute = options.createsPerMinute ?? 20;
  const dataFile = options.dataFile;
  const now = options.now ?? Date.now;
  const shared = options.storage ?? null;
  const cdnCacheSeconds = Math.max(0, Math.floor(options.cdnCacheSeconds ?? 0));

  /** @type {Map<string, LiveEntry>} */
  const store = new Map();
  /** @type {number[]} */
  let creates = [];
  let urls = cleanUrls(options.urls);
  /** @type {ReturnType<typeof setTimeout> | null} */
  let saveTimer = null;
  let dirty = false;

  // ---------------------------------------------------------------- Datei
  if (dataFile && existsSync(dataFile)) {
    try {
      const raw = JSON.parse(readFileSync(dataFile, 'utf8'));
      if (raw && typeof raw === 'object' && raw.entries && typeof raw.entries === 'object') {
        for (const [code, e] of Object.entries(raw.entries)) {
          const entry = /** @type {Record<string, unknown>} */ (e);
          if (!CODE_PATTERN.test(code) || !entry || typeof entry.keyHash !== 'string' || typeof entry.rev !== 'number' || typeof entry.updatedAt !== 'number') continue;
          if (!plausibleState(entry.state)) continue;
          store.set(code, { keyHash: entry.keyHash, rev: entry.rev, updatedAt: entry.updatedAt, state: entry.state, writes: [] });
        }
      }
    } catch {
      // unlesbare Datei: leer starten, beim nächsten Speichern wird sie ersetzt
    }
  }

  function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!dataFile || !dirty) return;
    dirty = false;
    /** @type {Record<string, { keyHash: string, rev: number, updatedAt: number, state: unknown }>} */
    const entries = {};
    for (const [code, e] of store) entries[code] = { keyHash: e.keyHash, rev: e.rev, updatedAt: e.updatedAt, state: e.state };
    try {
      const tmp = `${dataFile}.tmp`;
      writeFileSync(tmp, JSON.stringify({ v: 1, entries }));
      renameSync(tmp, dataFile);
    } catch {
      dirty = true; // beim nächsten Schreiben erneut versuchen
    }
  }

  function scheduleSave() {
    if (!dataFile) return;
    dirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flush();
    }, 400);
    if (typeof saveTimer === 'object' && saveTimer && 'unref' in saveTimer) saveTimer.unref();
  }

  // ---------------------------------------------------------------- Pflege
  function prune() {
    const t = now();
    let changed = false;
    for (const [code, e] of store) {
      if (t - e.updatedAt > ttlMs) {
        store.delete(code);
        changed = true;
      }
    }
    if (changed) scheduleSave();
  }

  function evictOldest() {
    let oldest = null;
    let at = Infinity;
    for (const [code, e] of store) {
      if (e.updatedAt < at) {
        at = e.updatedAt;
        oldest = code;
      }
    }
    if (oldest) store.delete(oldest);
  }

  // ---------------------------------------------------------------- Zugriff
  /** @returns {Promise<LiveEntry | null>} */
  async function load(/** @type {string} */ code) {
    if (!shared) {
      prune();
      return store.get(code) ?? null;
    }
    const raw = /** @type {Record<string, unknown> | null} */ (await shared.get(code));
    if (!raw || typeof raw !== 'object' || typeof raw.keyHash !== 'string' || typeof raw.rev !== 'number' || typeof raw.updatedAt !== 'number') return null;
    if (now() - raw.updatedAt > ttlMs) return null;
    return { keyHash: raw.keyHash, rev: raw.rev, updatedAt: raw.updatedAt, state: raw.state, writes: Array.isArray(raw.writes) ? raw.writes.filter((w) => typeof w === 'number') : [] };
  }

  async function save(/** @type {string} */ code, /** @type {LiveEntry} */ entry, /** @type {boolean} */ isNew) {
    if (shared) {
      await shared.set(code, entry, Math.ceil(ttlMs / 1000));
      return;
    }
    if (isNew) {
      while (store.size >= maxCodes) evictOldest();
      store.set(code, entry);
    }
    scheduleSave();
  }

  async function remove(/** @type {string} */ code) {
    if (shared) await shared.delete(code);
    else {
      store.delete(code);
      scheduleSave();
    }
  }

  // ---------------------------------------------------------------- Antworten
  /** @returns {LiveResponse} */
  function json(/** @type {number} */ status, /** @type {unknown} */ data, /** @type {Record<string, string>} */ extra = {}) {
    return { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }, body: JSON.stringify(data) };
  }
  const fail = (/** @type {number} */ status, /** @type {string} */ code, /** @type {string} */ error, /** @type {Record<string, string>} */ extra = {}) => json(status, { error, code }, extra);

  /** Antwort für einen Body, der schon beim Einlesen zu groß war. */
  const tooLarge = () => fail(413, 'too_large', 'Der Turnierstand ist zu groß.');

  /** Gehört dieser Pfad zur Live-API? Funktioniert auch, wenn die App in einem Unterordner liegt. */
  function matches(/** @type {string | undefined} */ path) {
    if (!path) return false;
    const q = path.indexOf('?');
    return (q >= 0 ? path.slice(0, q) : path).includes(API_MARK);
  }

  /** @param {Record<string, unknown>} headers */
  function header(headers, /** @type {string} */ name) {
    if (!headers) return '';
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() !== name) continue;
      const v = headers[k];
      return Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v);
    }
    return '';
  }

  /**
   * @param {string} method
   * @param {string} path                     Pfad samt Query, z. B. "/api/live/ABC234?rev=3"
   * @param {Record<string, unknown>} headers Kopfzeilen (Groß-/Kleinschreibung egal)
   * @param {string} [bodyText]
   * @returns {Promise<LiveResponse>}
   */
  async function handle(method, path, headers, bodyText = '') {
    const q = path.indexOf('?');
    const pathname = q >= 0 ? path.slice(0, q) : path;
    const query = q >= 0 ? path.slice(q + 1) : '';
    const at = pathname.lastIndexOf(API_MARK);
    if (at < 0) return fail(404, 'not_found', 'Diese Adresse gibt es nicht.');
    const rest = pathname.slice(at + API_MARK.length);
    const m = String(method || 'GET').toUpperCase();

    if (rest === '_ping') {
      if (m !== 'GET' && m !== 'HEAD') return fail(405, 'method', 'Diese Anfrage ist hier nicht möglich.', { allow: 'GET' });
      return json(200, { ok: true, name: 'jtfo-live', v: 1, urls });
    }

    if (!CODE_PATTERN.test(rest)) return fail(400, 'bad_code', 'Dieser Code ist ungültig.');
    const code = rest;
    const entry = await load(code);

    if (m === 'GET' || m === 'HEAD') {
      // Viele Handys fragen dasselbe: ein CDN darf die Antwort ein paar Sekunden teilen.
      const cdn = cdnCacheSeconds ? { 'vercel-cdn-cache-control': `max-age=${cdnCacheSeconds}` } : {};
      if (!entry) return fail(404, 'missing', 'Zu diesem Code gibt es keinen Live-Stand.', cdn);
      const since = Number(new URLSearchParams(query).get('rev'));
      if (Number.isInteger(since) && since === entry.rev) return json(200, { unchanged: true, rev: entry.rev }, cdn);
      return json(200, { rev: entry.rev, updatedAt: entry.updatedAt, state: entry.state }, cdn);
    }

    if (m !== 'PUT' && m !== 'DELETE') return fail(405, 'method', 'Diese Anfrage ist hier nicht möglich.', { allow: 'GET, PUT, DELETE' });

    const key = header(headers, 'x-live-key');
    if (key.length < 16 || key.length > 128) return fail(401, 'no_key', 'Der Schlüssel fehlt.');
    const keyHash = sha256(key);

    if (m === 'DELETE') {
      if (!entry) return fail(404, 'missing', 'Zu diesem Code gibt es keinen Live-Stand.');
      if (!sameHash(entry.keyHash, keyHash)) return fail(403, 'forbidden', 'Dieser Code gehört zu einem anderen Gerät.');
      await remove(code);
      return json(200, { ok: true });
    }

    // PUT
    if (Buffer.byteLength(bodyText, 'utf8') > maxBytes) return tooLarge();
    if (entry && !sameHash(entry.keyHash, keyHash)) return fail(403, 'forbidden', 'Dieser Code gehört zu einem anderen Gerät.');

    const t = now();
    if (entry) {
      entry.writes = entry.writes.filter((w) => t - w < 60_000);
      if (entry.writes.length >= writesPerMinute) return fail(429, 'slow_down', 'Zu viele Änderungen in kurzer Zeit.', { 'retry-after': '10' });
    } else {
      creates = creates.filter((w) => t - w < 60_000);
      if (creates.length >= createsPerMinute) return fail(429, 'slow_down', 'Zu viele neue Codes in kurzer Zeit.', { 'retry-after': '30' });
    }

    /** @type {unknown} */
    let parsed;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      return fail(400, 'bad_json', 'Die Anfrage ist nicht lesbar.');
    }
    const state = parsed && typeof parsed === 'object' ? /** @type {Record<string, unknown>} */ (parsed).state : undefined;
    if (!plausibleState(state)) return fail(422, 'bad_state', 'Dieser Turnierstand ist nicht gültig.');

    if (entry) {
      entry.rev += 1;
      entry.updatedAt = t;
      entry.state = state;
      entry.writes.push(t);
      await save(code, entry, false);
      return json(200, { rev: entry.rev, updatedAt: entry.updatedAt });
    }
    creates.push(t);
    await save(code, { keyHash, rev: 1, updatedAt: t, state, writes: [t] }, true);
    return json(200, { rev: 1, updatedAt: t });
  }

  return {
    handle,
    matches,
    tooLarge,
    flush,
    maxBytes,
    /** Adressen nachtragen, sobald der Server weiß, wo er erreichbar ist. */
    setUrls(/** @type {string[]} */ list) {
      urls = cleanUrls(list);
    },
    /** Anzahl aktiver Codes (für Tests und Statusausgabe). */
    get size() {
      return store.size;
    },
  };
}

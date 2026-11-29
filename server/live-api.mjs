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
 * Rückkanal für Helfer am Feld und für die Abstimmung (Eingangskorb):
 *   PUT    api/live/:code          Body zusätzlich { helperPin } setzt oder löscht (null) die Helfer-PIN
 *   POST   api/live/:code          -> { ok, seq }               Body { kind: 'hello' | 'score' | 'vote' | 'report' | 'draw', … }
 *                                                               'report' = Spielbericht von der Schiedsrichterkarte; den Kartenschlüssel prüft die App der Turnierleitung
 *                                                               'hello' und 'score' brauchen den Header x-helper-pin
 *   GET    api/live/:code?inbox=N  -> { seq, items }            Header x-live-key; Einträge nach Nummer N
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
const PIN_PATTERN = /^[0-9A-Za-z]{4,12}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
/** So viele Einträge bleiben im Eingangskorb liegen. */
const INBOX_KEEP = 300;

/**
 * @typedef {object} LiveApiOptions
 * @property {number} [maxBytes]         größter Body in Bytes (Standard 256 KB)
 * @property {number} [ttlMs]            Verfall nach der letzten Änderung (Standard 24 h)
 * @property {number} [maxCodes]         höchstens so viele Codes gleichzeitig (Standard 200)
 * @property {number} [writesPerMinute]  Schreibzugriffe je Minute und Code (Standard 90)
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
 * @property {string} [helperHash]  SHA-256 von Code und Helfer-PIN; fehlt, solange keine PIN gesetzt ist
 */

/**
 * Eingangskorb: was Helfer und Abstimmende geschickt haben, bis die Turnierleitung es abholt.
 * @typedef {{ seq: number, items: Array<Record<string, unknown>> }} LiveInbox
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
  const writesPerMinute = options.writesPerMinute ?? 90;
  const createsPerMinute = options.createsPerMinute ?? 20;
  const dataFile = options.dataFile;
  const now = options.now ?? Date.now;
  const shared = options.storage ?? null;
  const cdnCacheSeconds = Math.max(0, Math.floor(options.cdnCacheSeconds ?? 0));

  /** @type {Map<string, LiveEntry>} */
  const store = new Map();
  /** @type {Map<string, LiveInbox>} */
  const inboxes = new Map();
  /** Fehlversuche mit falscher PIN und Einsendungen je Code (Drosselung, je Instanz) */
  /** @type {Map<string, number[]>} */
  const pinFails = new Map();
  /** @type {Map<string, number[]>} */
  const posts = new Map();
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
        inboxes.delete(code);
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
    if (oldest) {
      store.delete(oldest);
      inboxes.delete(oldest);
    }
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
    /** @type {LiveEntry} */
    const entry = { keyHash: raw.keyHash, rev: raw.rev, updatedAt: raw.updatedAt, state: raw.state, writes: Array.isArray(raw.writes) ? raw.writes.filter((w) => typeof w === 'number') : [] };
    if (typeof raw.helperHash === 'string') entry.helperHash = raw.helperHash;
    return entry;
  }

  // ---------------------------------------------------------------- Eingangskorb
  const inboxKey = (/** @type {string} */ code) => `${code}:inbox`;

  /** @returns {Promise<LiveInbox>} */
  async function loadInbox(/** @type {string} */ code) {
    if (!shared) return inboxes.get(code) ?? { seq: 0, items: [] };
    const raw = /** @type {Record<string, unknown> | null} */ (await shared.get(inboxKey(code)));
    if (!raw || typeof raw !== 'object' || typeof raw.seq !== 'number' || !Array.isArray(raw.items)) return { seq: 0, items: [] };
    return { seq: raw.seq, items: /** @type {Array<Record<string, unknown>>} */ (raw.items) };
  }

  /**
   * Hängt einen Eintrag an und gibt seine Nummer zurück.
   * Im gemeinsamen Speicher gibt es kein atomares Anhängen: Nach dem Schreiben wird nachgelesen
   * und bei einem verlorenen Wettlauf mit einer zweiten Einsendung erneut angehängt.
   * @param {string} code
   * @param {Record<string, unknown>} item
   */
  async function appendInbox(code, item) {
    const mark = `${now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    for (let attempt = 0; attempt < 4; attempt++) {
      const box = await loadInbox(code);
      const seq = box.seq + 1;
      const next = { seq, items: [...box.items, { ...item, seq, mark }].slice(-INBOX_KEEP) };
      if (!shared) {
        inboxes.set(code, next);
        return seq;
      }
      await shared.set(inboxKey(code), /** @type {any} */ (next), Math.ceil(ttlMs / 1000));
      await new Promise((r) => setTimeout(r, 120 + Math.floor(Math.random() * 120)));
      const check = await loadInbox(code);
      const found = check.items.find((i) => i.mark === mark);
      if (found) return /** @type {number} */ (found.seq);
    }
    throw new Error('inbox');
  }

  /** Zählt ein Ereignis und meldet, ob die Grenze je Minute überschritten ist. */
  function tooMany(/** @type {Map<string, number[]>} */ map, /** @type {string} */ code, /** @type {number} */ limit, count = true) {
    const t = now();
    const list = (map.get(code) ?? []).filter((w) => t - w < 60_000);
    const over = list.length >= limit;
    if (count && !over) list.push(t);
    map.set(code, list);
    return over;
  }

  const isScore = (/** @type {unknown} */ v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 999);

  /**
   * Prüft eine Einsendung und liefert den Eintrag für den Eingangskorb (oder null).
   * @param {Record<string, unknown>} msg
   * @param {LiveEntry} entry
   * @returns {Record<string, unknown> | null}
   */
  function inboxItem(msg, entry) {
    if (msg.kind === 'score') {
      if (typeof msg.matchId !== 'string' || msg.matchId.length < 3 || msg.matchId.length > 120) return null;
      if (!Array.isArray(msg.raw) || msg.raw.length > 12 || !msg.raw.every(isScore)) return null;
      return { kind: 'score', at: now(), matchId: msg.matchId, raw: msg.raw, final: msg.final === true };
    }
    if (msg.kind === 'report') {
      const r = /** @type {Record<string, unknown>} */ (msg);
      if (typeof r.matchId !== 'string' || r.matchId.length < 3 || r.matchId.length > 120) return null;
      if (typeof r.token !== 'string' || !/^[0-9a-f]{12}$/.test(r.token)) return null;
      if (!Number.isInteger(r.matchNr) || /** @type {number} */ (r.matchNr) < 1 || /** @type {number} */ (r.matchNr) > 400) return null;
      if (r.raw !== null && !(Array.isArray(r.raw) && r.raw.length <= 12 && r.raw.every(isScore))) return null;
      const note = (/** @type {unknown} */ v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5);
      if (!Array.isArray(r.fairness) || r.fairness.length !== 2 || !r.fairness.every(note)) return null;
      /** @type {Record<string, unknown>} */
      const best = {};
      const picks = r.best && typeof r.best === 'object' ? /** @type {Record<string, unknown>} */ (r.best) : {};
      for (const cat of ['player', 'keeper']) {
        const p = /** @type {Record<string, unknown> | null} */ (picks[cat] ?? null);
        if (p === null) continue;
        if (typeof p !== 'object') return null;
        if (typeof p.team !== 'number' || !Number.isInteger(p.team) || p.team < 0 || p.team > 11) return null;
        if (typeof p.no !== 'number' || !Number.isInteger(p.no) || p.no < 0 || p.no > 99) return null;
        const name = typeof p.name === 'string' ? p.name.slice(0, 60) : '';
        best[cat] = { team: p.team, no: p.no, name };
      }
      const note2 = typeof r.note === 'string' ? r.note.slice(0, 400) : '';
      // Fair-Play-Mannschaft des Spiels: 0, 1 oder keine (fehlt bei älteren Seiten)
      if (r.fairPick !== undefined && r.fairPick !== null && r.fairPick !== 0 && r.fairPick !== 1) return null;
      const fairPick = r.fairPick === 0 || r.fairPick === 1 ? r.fairPick : null;
      return { kind: 'report', at: now(), matchId: r.matchId, matchNr: r.matchNr, token: r.token, raw: r.raw, fairness: r.fairness, best, note: note2, fairPick };
    }
    if (msg.kind === 'draw') {
      // Auslosung per Handy: nur, solange sie offen ist und die Mannschaft noch nicht gezogen hat.
      // Den Zufall zieht die Turnierleitung; der Server prüft nur, damit Doppeltes gar nicht erst ankommt.
      if (typeof msg.tId !== 'string' || !ID_PATTERN.test(msg.tId)) return null;
      if (typeof msg.device !== 'string' || !/^[A-Za-z0-9]{6,32}$/.test(msg.device)) return null;
      const st = /** @type {{ draw?: Record<string, { status?: unknown, teams?: unknown, picks?: unknown }> }} */ (entry.state);
      const d = st.draw && typeof st.draw === 'object' ? st.draw[msg.tId] : undefined;
      if (!d || d.status !== 'open' || !Array.isArray(d.teams)) return null;
      if (typeof msg.team !== 'number' || !Number.isInteger(msg.team) || msg.team < 0 || msg.team >= d.teams.length) return null;
      const picks = Array.isArray(d.picks) ? d.picks : [];
      if (picks.some((p) => p && typeof p === 'object' && /** @type {{ team?: unknown }} */ (p).team === msg.team)) return null;
      return { kind: 'draw', at: now(), tId: msg.tId, team: msg.team, device: msg.device };
    }
    if (msg.kind === 'vote') {
      const v = /** @type {Record<string, unknown>} */ (msg.vote);
      if (!v || typeof v !== 'object') return null;
      if (typeof v.id !== 'string' || !ID_PATTERN.test(v.id) || typeof v.tId !== 'string' || !ID_PATTERN.test(v.tId)) return null;
      if (v.cat !== 'player' && v.cat !== 'keeper') return null;
      const state = /** @type {{ tournaments?: Array<{ id?: unknown, teams?: unknown }> }} */ (entry.state);
      const t = (state.tournaments ?? []).find((x) => x && x.id === v.tId);
      const teams = t && Array.isArray(t.teams) ? t.teams.length : 0;
      if (typeof v.team !== 'number' || !Number.isInteger(v.team) || v.team < 0 || v.team >= teams) return null;
      if (typeof v.no !== 'number' || !Number.isInteger(v.no) || v.no < 0 || v.no > 99) return null;
      /** @type {Record<string, unknown>} */
      const vote = { id: v.id, tId: v.tId, cat: v.cat, team: v.team, no: v.no, at: now() };
      if (typeof v.matchNr === 'number' && Number.isInteger(v.matchNr) && v.matchNr >= 1 && v.matchNr <= 400) vote.matchNr = v.matchNr;
      return { kind: 'vote', at: now(), vote };
    }
    return null;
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
    if (shared) {
      await shared.delete(code);
      await shared.delete(inboxKey(code));
    } else {
      store.delete(code);
      inboxes.delete(code);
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

    const params = new URLSearchParams(query);

    // Eingangskorb abholen: nur die Turnierleitung (Schlüssel)
    if ((m === 'GET' || m === 'HEAD') && params.has('inbox')) {
      if (!entry) return fail(404, 'missing', 'Zu diesem Code gibt es keinen Live-Stand.');
      const key = header(headers, 'x-live-key');
      if (key.length < 16 || key.length > 128) return fail(401, 'no_key', 'Der Schlüssel fehlt.');
      if (!sameHash(entry.keyHash, sha256(key))) return fail(403, 'forbidden', 'Dieser Code gehört zu einem anderen Gerät.');
      const after = Number(params.get('inbox'));
      const box = await loadInbox(code);
      // Ist der Korb neu angelegt worden (Nummern beginnen von vorn), kommt alles.
      const from = Number.isInteger(after) && after >= 0 && after <= box.seq ? after : 0;
      return json(200, { seq: box.seq, items: box.items.filter((i) => typeof i.seq === 'number' && i.seq > from).map(({ mark: _mark, ...rest }) => rest) });
    }

    // Einsendung von Helfern (mit PIN) oder aus der Abstimmung
    if (m === 'POST') {
      if (!entry) return fail(404, 'missing', 'Zu diesem Code gibt es keinen Live-Stand.');
      if (Buffer.byteLength(bodyText, 'utf8') > 4096) return tooLarge();
      /** @type {Record<string, unknown>} */
      let msg;
      try {
        const parsed = JSON.parse(bodyText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape');
        msg = parsed;
      } catch {
        return fail(400, 'bad_json', 'Die Anfrage ist nicht lesbar.');
      }
      if (msg.kind === 'hello' || msg.kind === 'score') {
        if (tooMany(pinFails, code, 10, false)) return fail(429, 'slow_down', 'Zu viele Versuche. Bitte kurz warten.', { 'retry-after': '60' });
        const pin = header(headers, 'x-helper-pin');
        if (!entry.helperHash || !PIN_PATTERN.test(pin) || !sameHash(entry.helperHash, sha256(`${code}:${pin}`))) {
          tooMany(pinFails, code, 10);
          return fail(403, 'bad_pin', 'Diese PIN stimmt nicht.');
        }
        if (msg.kind === 'hello') return json(200, { ok: true });
      }
      const item = inboxItem(msg, entry);
      if (!item) return fail(422, 'bad_message', 'Diese Angaben sind nicht gültig.');
      if (tooMany(posts, code, 240)) return fail(429, 'slow_down', 'Zu viele Einsendungen in kurzer Zeit.', { 'retry-after': '10' });
      const seq = await appendInbox(code, item);
      return json(200, { ok: true, seq });
    }

    if (m === 'GET' || m === 'HEAD') {
      // Viele Handys fragen dasselbe: ein CDN darf die Antwort ein paar Sekunden teilen.
      const cdn = cdnCacheSeconds ? { 'vercel-cdn-cache-control': `max-age=${cdnCacheSeconds}` } : {};
      if (!entry) return fail(404, 'missing', 'Zu diesem Code gibt es keinen Live-Stand.', cdn);
      const since = Number(params.get('rev'));
      if (Number.isInteger(since) && since === entry.rev) return json(200, { unchanged: true, rev: entry.rev }, cdn);
      return json(200, { rev: entry.rev, updatedAt: entry.updatedAt, state: entry.state }, cdn);
    }

    if (m !== 'PUT' && m !== 'DELETE') return fail(405, 'method', 'Diese Anfrage ist hier nicht möglich.', { allow: 'GET, PUT, POST, DELETE' });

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
    // Helfer-PIN: Zeichenkette setzt sie, null löscht sie, ohne Angabe bleibt sie.
    const pinIn = /** @type {Record<string, unknown>} */ (parsed).helperPin;
    if (pinIn !== undefined && pinIn !== null && !(typeof pinIn === 'string' && PIN_PATTERN.test(pinIn))) return fail(422, 'bad_pin', 'Die Helfer-PIN ist nicht gültig.');
    const applyPin = (/** @type {LiveEntry} */ e) => {
      if (typeof pinIn === 'string') e.helperHash = sha256(`${code}:${pinIn}`);
      else if (pinIn === null) delete e.helperHash;
    };

    if (entry) {
      entry.rev += 1;
      entry.updatedAt = t;
      entry.state = state;
      entry.writes.push(t);
      applyPin(entry);
      await save(code, entry, false);
      return json(200, { rev: entry.rev, updatedAt: entry.updatedAt });
    }
    creates.push(t);
    /** @type {LiveEntry} */
    const fresh = { keyHash, rev: 1, updatedAt: t, state, writes: [t] };
    applyPin(fresh);
    await save(code, fresh, true);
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

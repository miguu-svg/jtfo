import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLiveApi } from '../server/live-api.mjs';
import { resolveStatic, startLiveServer } from '../server/live-server.mjs';
import { PRESETS } from '../src/engine/presets';
import { planTournaments, resolvePlan } from '../src/engine/plan';
import { buildSchedule } from '../src/engine/scheduler';
import { simulateResults } from '../src/engine/simulate';
import type { AppState } from '../src/engine/types';
import { fromLiveState, isLiveState, toLiveState, type LiveState } from '../src/live/snapshot';
import { appBase, liveCodeFromLocation, liveInfo, loadSession, newSession, probeLive, pullLive, pushLive, saveSession, stopLive, viewerUrl } from '../src/live/sync';

const KEY = '0123456789abcdef0123456789abcdef';
const OTHER = 'ffffffffffffffffffffffffffffffff';
const sample = (): LiveState => toLiveState((PRESETS.find((p) => p.id === 'basket2') ?? PRESETS[0]).build());
const body = (state: unknown = sample()) => JSON.stringify({ state });
const json = (r: { body: string }) => JSON.parse(r.body) as Record<string, unknown>;

/* ------------------------------------------------------------------ */
/* API-Logik ohne Netz                                                 */
/* ------------------------------------------------------------------ */

describe('Live-API', () => {
  it('meldet sich und nennt nur http(s)-Adressen', async () => {
    const api = createLiveApi({ urls: ['http://192.168.1.23:8787', 'javascript:alert(1)', 'ftp://x/'] });
    const r = await api.handle('GET', '/api/live/_ping', {});
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(json(r)).toEqual({ ok: true, name: 'jtfo-live', v: 1, urls: ['http://192.168.1.23:8787/'] });
    api.setUrls([]);
    expect(json(await api.handle('GET', '/api/live/_ping', {})).urls).toEqual([]);
    expect(api.matches('/turnier/api/live/_ping?x=1')).toBe(true);
    expect(api.matches('/assets/app.js')).toBe(false);
  });

  it('legt an, liest, erkennt Unverändertes und zählt die Fassung hoch', async () => {
    const api = createLiveApi({ now: () => 1000 });
    const put = await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
    expect(put.status).toBe(200);
    expect(json(put)).toEqual({ rev: 1, updatedAt: 1000 });

    const get = await api.handle('GET', '/api/live/ABC234', {});
    expect(get.status).toBe(200);
    expect(json(get).rev).toBe(1);
    expect(isLiveState(json(get).state)).toBe(true);

    expect(json(await api.handle('GET', '/api/live/ABC234?rev=1', {}))).toEqual({ unchanged: true, rev: 1 });
    expect(json(await api.handle('GET', '/api/live/ABC234?rev=0', {})).state).toBeTruthy();

    // Kopfzeile in anderer Schreibweise, App im Unterordner
    const again = await api.handle('PUT', '/halle/api/live/ABC234', { 'X-Live-Key': KEY }, body());
    expect(json(again).rev).toBe(2);
    expect(api.size).toBe(1);
  });

  it('lässt nur das Gerät mit dem Schlüssel schreiben und löschen', async () => {
    const api = createLiveApi();
    await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': OTHER }, body())).status).toBe(403);
    expect((await api.handle('PUT', '/api/live/ABC234', {}, body())).status).toBe(401);
    expect((await api.handle('DELETE', '/api/live/ABC234', { 'x-live-key': OTHER })).status).toBe(403);
    expect((await api.handle('DELETE', '/api/live/ABC234', { 'x-live-key': KEY })).status).toBe(200);
    expect((await api.handle('GET', '/api/live/ABC234', {})).status).toBe(404);
    expect((await api.handle('DELETE', '/api/live/ABC234', { 'x-live-key': KEY })).status).toBe(404);
    // der Schlüssel selbst steht nirgends in einer Antwort
    const r = await api.handle('PUT', '/api/live/XYZ789', { 'x-live-key': KEY }, body());
    expect(r.body).not.toContain(KEY);
  });

  it('weist ungültige Codes, Daten und Methoden ab', async () => {
    const api = createLiveApi({ maxBytes: 600 });
    for (const code of ['abc234', 'ABC23', 'ABC2345', 'ABCDE0', 'ABCDE1', 'ABCDEI', 'ABCDEO', 'AB%20CD', '']) {
      expect((await api.handle('GET', `/api/live/${code}`, {})).status, code).toBe(400);
    }
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, '{nicht json')).status).toBe(400);
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, JSON.stringify({ state: { v: 2, venue: {}, tournaments: [] } }))).status).toBe(422);
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, JSON.stringify({ state: { v: 1, venue: {}, tournaments: [1, 2, 3, 4, 5] } }))).status).toBe(422);
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, JSON.stringify({ kein: 'state' }))).status).toBe(422);
    // zu groß
    const big = await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, JSON.stringify({ state: { v: 1, venue: {}, tournaments: [], pad: 'x'.repeat(700) } }));
    expect(big.status).toBe(413);
    expect(api.tooLarge().status).toBe(413);
    expect((await api.handle('PATCH', '/api/live/ABC234', { 'x-live-key': KEY }, body())).status).toBe(405);
    // POST ist der Rückkanal; ohne laufende Übertragung gibt es nichts, wohin er senden könnte
    expect((await api.handle('POST', '/api/live/ABC234', {}, JSON.stringify({ kind: 'vote' }))).status).toBe(404);
    expect((await api.handle('GET', '/woanders', {})).status).toBe(404);
    expect(api.size).toBe(0);
  });

  it('lässt Einträge nach 24 Stunden verfallen', async () => {
    let t = 0;
    const api = createLiveApi({ now: () => t });
    await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
    t = 23 * 3600_000;
    expect((await api.handle('GET', '/api/live/ABC234', {})).status).toBe(200);
    t = 24 * 3600_000 + 1;
    expect((await api.handle('GET', '/api/live/ABC234', {})).status).toBe(404);
    // der Code ist wieder frei, auch für ein anderes Gerät
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': OTHER }, body())).status).toBe(200);
  });

  it('drosselt zu viele Schreibzugriffe und zu viele neue Codes', async () => {
    let t = 0;
    const api = createLiveApi({ now: () => t, writesPerMinute: 3, createsPerMinute: 2 });
    const put = (code: string) => api.handle('PUT', `/api/live/${code}`, { 'x-live-key': KEY }, body());
    expect((await put('AAAAAA')).status).toBe(200);
    expect((await put('AAAAAA')).status).toBe(200);
    expect((await put('AAAAAA')).status).toBe(200);
    const slow = await put('AAAAAA');
    expect(slow.status).toBe(429);
    expect(slow.headers['retry-after']).toBeTruthy();
    expect((await put('BBBBBB')).status).toBe(200);
    expect((await put('CCCCCC')).status).toBe(429); // dritter neuer Code in derselben Minute
    t = 61_000;
    expect((await put('AAAAAA')).status).toBe(200);
    expect((await put('CCCCCC')).status).toBe(200);
  });

  it('hält höchstens die erlaubte Zahl an Codes und wirft den ältesten raus', async () => {
    let t = 0;
    const api = createLiveApi({ now: () => t, maxCodes: 2, createsPerMinute: 100 });
    const put = (code: string) => api.handle('PUT', `/api/live/${code}`, { 'x-live-key': KEY }, body());
    await put('AAAAAA');
    t = 10;
    await put('BBBBBB');
    t = 20;
    await put('CCCCCC');
    expect(api.size).toBe(2);
    expect((await api.handle('GET', '/api/live/AAAAAA', {})).status).toBe(404);
    expect((await api.handle('GET', '/api/live/CCCCCC', {})).status).toBe(200);
  });

  it('übersteht mit Datei einen Neustart und kennt den Schlüssel weiter', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'jtfo-live-'));
    const file = path.join(dir, 'live.json');
    try {
      const a = createLiveApi({ dataFile: file });
      await a.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
      await a.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
      a.flush();
      expect(existsSync(file)).toBe(true);

      const b = createLiveApi({ dataFile: file });
      expect(json(await b.handle('GET', '/api/live/ABC234', {})).rev).toBe(2);
      expect((await b.handle('PUT', '/api/live/ABC234', { 'x-live-key': OTHER }, body())).status).toBe(403);
      expect(json(await b.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body())).rev).toBe(3);

      writeFileSync(file, '{kaputt');
      expect(createLiveApi({ dataFile: file }).size).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/* ------------------------------------------------------------------ */
/* Momentaufnahme                                                      */
/* ------------------------------------------------------------------ */

describe('Live-Stand', () => {
  it('Rundreise ergibt denselben Zeitplan, dieselben Tabellen und Plätze', () => {
    PRESETS.forEach((p, i) => {
      const state: AppState = p.build();
      state.venue.organizer = 'Frau Lindner, Tel. 0123';
      state.results = { ...simulateResults(state, 7 + i), 'geist:g0:0-1': [3, 1] };
      const live = toLiveState(state);
      expect(live.venue.organizer).toBe('');
      expect(JSON.stringify(live)).not.toContain('Lindner');
      expect(Object.keys(live.results)).not.toContain('geist:g0:0-1');
      expect(isLiveState(live)).toBe(true);

      const wire: unknown = JSON.parse(JSON.stringify(live));
      expect(isLiveState(wire)).toBe(true);
      const back = fromLiveState(wire as LiveState);
      expect(back.step).toBe(0);
      expect(back.pdf).toBeTruthy();

      const plansA = planTournaments(state);
      const plansB = planTournaments(back);
      expect(buildSchedule(back.venue, plansB, back.plan).items).toEqual(buildSchedule(state.venue, plansA, state.plan).items);
      plansA.forEach((tp, k) => {
        const a = resolvePlan(tp, state.results, state.manual[tp.cfg.id]);
        const b = resolvePlan(plansB[k], back.results, back.manual[tp.cfg.id]);
        expect(b.tables).toEqual(a.tables);
        expect(b.places).toEqual(a.places);
        expect(b.played).toBe(a.played);
        expect(a.played, p.id).toBe(a.total);
      });
    });
  });

  it('überträgt Hinweise und Handänderungen am Zeitplan und prüft sie', () => {
    const state = (PRESETS.find((p) => p.id === 'verein8') ?? PRESETS[0]).build();
    const plans = planTournaments(state);
    const base = buildSchedule(state.venue, plans, state.plan);
    const [a] = base.items;
    state.schedEdits = { [a.matchId]: { start: a.start + 20, court: 1 }, 'gibt-es-nicht': { start: 600 } };
    state.notes = [{ id: 'n1', text: ' Finale 15 Minuten später ', at: 1000, pinned: true }];
    const live = toLiveState(state);
    expect(Object.keys(live.schedEdits ?? {})).toEqual([a.matchId]);
    expect(live.notes).toEqual([{ id: 'n1', text: 'Finale 15 Minuten später', at: 1000, pinned: true }]);
    expect(isLiveState(JSON.parse(JSON.stringify(live)))).toBe(true);
    const back = fromLiveState(live);
    expect(back.schedEdits).toEqual(live.schedEdits);
    expect(back.notes).toEqual(live.notes);
    // fremde Daten: zu langer Hinweis, unsinnige Zeit
    expect(isLiveState({ ...live, notes: [{ id: 'n1', text: 'x'.repeat(301), at: 1 }] })).toBe(false);
    expect(isLiveState({ ...live, schedEdits: { [a.matchId]: { start: 99999 } } })).toBe(false);
    expect(isLiveState({ ...live, schedEdits: { [a.matchId]: { court: 9 } } })).toBe(false);
  });

  it('nimmt Entscheide nur für vorhandene Teams mit und lässt leere Ergebnisse weg', () => {
    const state = (PRESETS.find((p) => p.id === 'basket2') ?? PRESETS[0]).build();
    const id = state.tournaments[0].id;
    state.manual = { [id]: { 0: 2, 1: 1, 99: 5 }, fremd: { 0: 1 } };
    state.results = { [`${id}:g0:0-2`]: [null, null], [`${id}:g0:0-4`]: [10, null] };
    const live = toLiveState(state);
    expect(live.manual).toEqual({ [id]: { 0: 2, 1: 1 } });
    expect(Object.keys(live.results)).toEqual([`${id}:g0:0-4`]);
    expect(isLiveState(live)).toBe(true);
  });

  it('lehnt beschädigte oder zu große Daten ab', () => {
    const ok = sample();
    const broken = (change: (s: Record<string, any>) => void) => {
      const copy = JSON.parse(JSON.stringify(ok));
      change(copy);
      return isLiveState(copy);
    };
    expect(isLiveState(ok)).toBe(true);
    expect(isLiveState(null)).toBe(false);
    expect(isLiveState('text')).toBe(false);
    expect(isLiveState({})).toBe(false);
    expect(broken((s) => (s.v = 2))).toBe(false);
    expect(broken((s) => delete s.venue)).toBe(false);
    expect(broken((s) => (s.venue.courts = 99))).toBe(false);
    expect(broken((s) => (s.venue.start = '9 Uhr'))).toBe(false);
    expect(broken((s) => (s.venue.title = 'x'.repeat(81)))).toBe(false);
    expect(broken((s) => (s.venue.setupMin = -5))).toBe(false);
    expect(broken((s) => (s.venue.setupMin = 1000))).toBe(false);
    expect(broken((s) => (s.tournaments = [1, 2, 3, 4, 5].map(() => s.tournaments[0])))).toBe(false);
    expect(broken((s) => (s.tournaments[1].id = s.tournaments[0].id))).toBe(false);
    expect(broken((s) => (s.tournaments[0].id = '<script>'))).toBe(false);
    expect(broken((s) => (s.tournaments[0].sport = 'schach'))).toBe(false);
    expect(broken((s) => (s.tournaments[0].teams = Array.from({ length: 13 }, (_, i) => `T${i}`)))).toBe(false);
    expect(broken((s) => (s.tournaments[0].teams[0] = 'x'.repeat(81)))).toBe(false);
    expect(broken((s) => (s.tournaments[0].teams[0] = 7))).toBe(false);
    expect(broken((s) => (s.tournaments[0].format = 'ko16'))).toBe(false);
    expect(broken((s) => (s.tournaments[0].overrides = { periodMin: 5000 }))).toBe(false);
    expect(broken((s) => (s.tournaments[0].overrides = { unbekannt: 1 }))).toBe(false);
    expect(broken((s) => (s.tournaments[0].overrides = { tiebreakers: ['pts', 'wuerfeln'] }))).toBe(false);
    expect(broken((s) => (s.tournaments[0].courts = [0, 9]))).toBe(false);
    expect(broken((s) => (s.tournaments[0].notBefore = 'mittags'))).toBe(false);
    expect(broken((s) => (s.results = { a: [1000, 2] }))).toBe(false);
    expect(broken((s) => (s.results = { a: [-1, 2] }))).toBe(false);
    expect(broken((s) => (s.results = { a: [1.5, 2] }))).toBe(false);
    expect(broken((s) => (s.results = { a: 'drei zu eins' }))).toBe(false);
    expect(broken((s) => (s.results = { a: Array.from({ length: 13 }, () => 1) }))).toBe(false);
    expect(broken((s) => (s.manual = { [s.tournaments[0].id]: { x: 1 } }))).toBe(false);
    expect(broken((s) => (s.plan.mode = 'chaos'))).toBe(false);
    expect(broken((s) => (s.plan.seed = -1))).toBe(false);
    // erlaubte Abweichungen bleiben gültig
    expect(broken((s) => (s.tournaments[0].overrides = { periodMin: 8, allowDraw: true, tiebreakers: ['pts', 'manual'] }))).toBe(true);
    expect(broken((s) => (s.results = { a: [null, 3, 999] }))).toBe(true);
    expect(broken((s) => (s.tournaments[0].courts = [0, 1]))).toBe(true);
    expect(broken((s) => (s.tournaments[0].notBefore = '11:30'))).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Echter Server                                                       */
/* ------------------------------------------------------------------ */

/** Anfrage mit rohem Pfad – fetch würde ".." schon vor dem Senden auflösen. */
function raw(port: number, rawPath: string, method = 'GET'): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('Live-Server', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jtfo-live-srv-'));
  const dist = path.join(root, 'dist');
  let srv: Awaited<ReturnType<typeof startLiveServer>>;
  let base = '';
  let plain: http.Server;
  let plainBase = '';

  beforeAll(async () => {
    mkdirSync(path.join(dist, 'assets'), { recursive: true });
    writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Test</title><div id="root"></div>');
    writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log("app")');
    writeFileSync(path.join(dist, 'assets', 'app.css'), 'body{margin:0}');
    writeFileSync(path.join(root, 'package.json'), '{"geheim":"nicht ausliefern"}');
    srv = await startLiveServer({ port: 0, host: '127.0.0.1', dir: dist });
    base = `http://127.0.0.1:${srv.port}/`;
    // ein reiner Dateiserver ohne Live-API: antwortet auf alles mit HTML
    plain = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>nur Dateien</title>');
    });
    await new Promise<void>((done) => plain.listen(0, '127.0.0.1', done));
    plainBase = `http://127.0.0.1:${(plain.address() as { port: number }).port}/`;
  });

  afterAll(async () => {
    await srv.close();
    await new Promise<void>((done) => plain.close(() => done()));
    rmSync(root, { recursive: true, force: true });
  });

  it('liefert die App mit passenden Typen und Schutz-Kopfzeilen', async () => {
    const index = await fetch(base);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(index.headers.get('x-content-type-options')).toBe('nosniff');
    expect(index.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await index.text()).toContain('id="root"');
    // die Adresse mit Code ist dieselbe Seite
    expect((await fetch(`${base}?live=ABC234`)).status).toBe(200);

    const js = await fetch(`${base}assets/app.js`);
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect((await fetch(`${base}assets/app.css`)).headers.get('content-type')).toBe('text/css; charset=utf-8');
    expect((await fetch(`${base}gibt-es-nicht.js`)).status).toBe(404);
    expect((await fetch(`${base}assets/`)).status).toBe(404);

    const head = await raw(srv.port, '/assets/app.js', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBe('');
    expect((await raw(srv.port, '/index.html', 'POST')).status).toBe(405);
  });

  it('gibt nichts außerhalb des App-Ordners heraus', async () => {
    const attempts = ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/assets/../../package.json', '/assets/%2e%2e/%2e%2e/package.json', '/..%5cpackage.json', '/%00', '/%E0%A4%A'];
    for (const p of attempts) {
      const r = await raw(srv.port, p);
      expect([400, 404], p).toContain(r.status);
      expect(r.body, p).not.toContain('geheim');
    }
    expect(resolveStatic(dist, '/../package.json')).toEqual({ status: 400 });
    expect(resolveStatic(dist, '/assets/app.js?x=1')).toEqual({ file: path.join(dist, 'assets', 'app.js') });
    expect(resolveStatic(dist, '/')).toEqual({ file: path.join(dist, 'index.html') });
  });

  it('kompletter Ablauf über sync.ts: senden, holen, ändern, beenden', async () => {
    const session = newSession(base);
    expect(session.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(session.key).toMatch(/^[0-9a-f]{32}$/);
    expect(viewerUrl(session)).toBe(`${base}?live=${session.code}`);
    expect(await probeLive(base)).toBe(true);

    expect(await pullLive(base, session.code)).toEqual({ status: 'missing' });

    const state = (PRESETS.find((p) => p.id === 'basket2') ?? PRESETS[0]).build();
    const first = await pushLive(session, toLiveState(state));
    expect(first).toMatchObject({ ok: true, rev: 1 });

    const got = await pullLive(base, session.code.toLowerCase());
    expect(got.status).toBe('ok');
    if (got.status !== 'ok') throw new Error('kein Stand');
    expect(got.env.rev).toBe(1);
    expect(got.env.state.tournaments).toHaveLength(2);
    expect(await pullLive(base, session.code, 1)).toEqual({ status: 'unchanged' });

    // Ergebnis eintragen und erneut senden: Handys bekommen die neue Fassung
    state.results = simulateResults(state, 3);
    const second = await pushLive(session, toLiveState(state));
    expect(second).toMatchObject({ ok: true, rev: 2 });
    const next = await pullLive(base, session.code, 1);
    expect(next.status).toBe('ok');
    if (next.status !== 'ok') throw new Error('kein Stand');
    expect(Object.keys(next.env.state.results).length).toBeGreaterThan(0);
    const tp = planTournaments(fromLiveState(next.env.state))[0];
    expect(resolvePlan(tp, next.env.state.results, next.env.state.manual[tp.cfg.id]).played).toBeGreaterThan(0);

    // ein fremdes Gerät darf weder überschreiben noch beenden
    const intruder = { ...session, key: OTHER };
    expect(await pushLive(intruder, toLiveState(state))).toEqual({ ok: false, error: 'Dieser Code gehört zu einem anderen Gerät.' });
    expect(await stopLive(intruder)).toBe(false);

    expect(await stopLive(session)).toBe(true);
    expect(await pullLive(base, session.code)).toEqual({ status: 'missing' });
    expect(await stopLive(session)).toBe(false);
  });

  it('nennt die Adressen fürs WLAN, damit der QR-Code nicht auf localhost zeigt', async () => {
    const real = await liveInfo(base);
    expect(real.ok).toBe(true);
    expect(real.urls).toEqual(srv.urls);
    real.urls.forEach((u) => expect(u).toMatch(new RegExp(`^http://\\d+\\.\\d+\\.\\d+\\.\\d+:${srv.port}/$`)));

    srv.api.setUrls(['http://192.168.1.23:8787', 'https://turnier.example/halle/', 'javascript:alert(1)', 'ftp://192.168.1.23/']);
    expect(await liveInfo(base)).toEqual({ ok: true, urls: ['http://192.168.1.23:8787/', 'https://turnier.example/halle/'] });
    srv.api.setUrls(srv.urls);
  });

  it('erkennt, wenn kein Live-Server da ist', async () => {
    expect(await probeLive(plainBase)).toBe(false);
    expect(await liveInfo(plainBase)).toEqual({ ok: false, urls: [] });
    expect(await pullLive(plainBase, 'ABC234')).toEqual({ status: 'error', error: 'Hier läuft kein Live-Server.' });
    expect(await pushLive(newSession(plainBase), sample())).toEqual({ ok: false, error: 'Hier läuft kein Live-Server.' });
    // niemand hört auf diesem Port
    const dead = 'http://127.0.0.1:9/';
    expect(await probeLive(dead, 800)).toBe(false);
    expect(await pullLive(dead, 'ABC234')).toEqual({ status: 'error', error: 'Der Live-Server antwortet nicht.' });
    expect(await pushLive(newSession(dead), sample())).toEqual({ ok: false, error: 'Der Live-Server antwortet nicht.' });
  });

  it('lehnt zu große und beschädigte Stände ab', async () => {
    const huge = await fetch(`${base}api/live/HUGE22`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-live-key': KEY }, body: JSON.stringify({ state: { v: 1, venue: {}, tournaments: [], pad: 'x'.repeat(300 * 1024) } }) });
    expect(huge.status).toBe(413);
    expect((await fetch(`${base}api/live/HUGE22`)).status).toBe(404);

    // der Server nimmt nur grob geprüfte Daten an; die App prüft genau und meldet Beschädigtes
    const session = newSession(base);
    const put = await fetch(`${base}api/live/${session.code}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-live-key': session.key }, body: JSON.stringify({ state: { v: 1, venue: {}, tournaments: [] } }) });
    expect(put.status).toBe(200);
    expect(await pullLive(base, session.code)).toEqual({ status: 'error', error: 'Der Live-Stand ist beschädigt.' });
    expect(await stopLive(session)).toBe(true);
  });

  it('meldet verständlich, wenn die App nicht gebaut oder der Port belegt ist', async () => {
    await expect(startLiveServer({ port: 0, host: '127.0.0.1', dir: path.join(root, 'leer') })).rejects.toThrow(/npm run build/);
    await expect(startLiveServer({ port: srv.port, host: '127.0.0.1', dir: dist })).rejects.toThrow(/belegt/);
  });
});

/* ------------------------------------------------------------------ */
/* Adresse und gemerkte Sitzung                                        */
/* ------------------------------------------------------------------ */

describe('Adresse und Sitzung', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('liest Basis und Code aus der Adresse', () => {
    expect(liveCodeFromLocation()).toBeNull(); // ohne Browser
    vi.stubGlobal('location', new URL('http://192.168.1.23:8787/halle/index.html?live=abc234#oben'));
    expect(appBase()).toBe('http://192.168.1.23:8787/halle/');
    expect(liveCodeFromLocation()).toBe('ABC234');
    expect(newSession().base).toBe('http://192.168.1.23:8787/halle/');
    vi.stubGlobal('location', new URL('http://localhost:8787/?live=ABCDE0'));
    expect(appBase()).toBe('http://localhost:8787/');
    expect(liveCodeFromLocation()).toBeNull(); // 0 gehört nicht zum Alphabet
    vi.stubGlobal('location', new URL('http://localhost:8787/'));
    expect(liveCodeFromLocation()).toBeNull();
    expect(newSession('http://x.test/app').base).toBe('http://x.test/app/');
  });

  it('merkt sich die Sitzung und verwirft Beschädigtes', () => {
    expect(loadSession()).toBeNull(); // ohne Speicher
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    const s = newSession('http://192.168.1.23:8787/');
    saveSession(s);
    expect(loadSession()).toEqual(s);
    mem.set('jtfo-turnierplaner:live', JSON.stringify({ ...s, code: 'kaputt' }));
    expect(loadSession()).toBeNull();
    mem.set('jtfo-turnierplaner:live', '{nicht json');
    expect(loadSession()).toBeNull();
    saveSession(s);
    saveSession(null);
    expect(mem.size).toBe(0);
  });

  it('erzeugt gut verteilte, eindeutige Codes', () => {
    const codes = new Set(Array.from({ length: 500 }, () => newSession('http://x.test/').code));
    expect(codes.size).toBeGreaterThan(495);
    codes.forEach((c) => expect(c).toMatch(/^[2-9A-HJ-NP-Z]{6}$/));
  });
});

/* ------------------------------------------------------------------ */
/* Gemeinsamer Speicher (Vercel Runtime Cache)                         */
/* ------------------------------------------------------------------ */

describe('Live-API mit gemeinsamem Speicher', () => {
  /** Speicher wie der Runtime Cache: asynchron, mit Lebensdauer, Werte als Kopie (JSON). */
  function fakeStorage() {
    const data = new Map<string, string>();
    const ttls = new Map<string, number>();
    return {
      data,
      ttls,
      get: async (code: string) => (data.has(code) ? JSON.parse(data.get(code) as string) : null),
      set: async (code: string, entry: unknown, ttl: number) => {
        data.set(code, JSON.stringify(entry));
        ttls.set(code, ttl);
      },
      delete: async (code: string) => {
        data.delete(code);
      },
    };
  }

  it('teilt den Stand zwischen zwei Instanzen und nutzt die Lebensdauer', async () => {
    const storage = fakeStorage();
    const a = createLiveApi({ storage });
    const b = createLiveApi({ storage });
    expect((await a.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body())).status).toBe(200);
    expect(storage.ttls.get('ABC234')).toBe(24 * 3600);
    const got = await b.handle('GET', '/api/live/ABC234', {});
    expect(json(got).rev).toBe(1);
    expect(json(await b.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body())).rev).toBe(2);
    expect(json(await a.handle('GET', '/api/live/ABC234?rev=2', {}))).toEqual({ unchanged: true, rev: 2 });
    expect((await b.handle('PUT', '/api/live/ABC234', { 'x-live-key': OTHER }, body())).status).toBe(403);
    expect((await a.handle('DELETE', '/api/live/ABC234', { 'x-live-key': KEY })).status).toBe(200);
    expect((await b.handle('GET', '/api/live/ABC234', {})).status).toBe(404);
    expect(storage.data.size).toBe(0);
  });

  it('wertet abgelaufene oder kaputte Einträge als fehlend und drosselt über Instanzen hinweg', async () => {
    const storage = fakeStorage();
    let t = 0;
    const a = createLiveApi({ storage, now: () => t, writesPerMinute: 2 });
    const b = createLiveApi({ storage, now: () => t, writesPerMinute: 2 });
    await a.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
    await b.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
    expect((await a.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body())).status).toBe(429);
    t = 24 * 3600_000 + 1;
    expect((await b.handle('GET', '/api/live/ABC234', {})).status).toBe(404);
    storage.data.set('XYZ789', '{"kaputt":true}');
    expect((await a.handle('GET', '/api/live/XYZ789', {})).status).toBe(404);
  });

  it('erlaubt dem CDN kurzes Zwischenspeichern nur beim Lesen', async () => {
    const api = createLiveApi({ storage: fakeStorage(), cdnCacheSeconds: 4 });
    const put = await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, body());
    expect(put.headers['vercel-cdn-cache-control']).toBeUndefined();
    const get = await api.handle('GET', '/api/live/ABC234', {});
    expect(get.headers['vercel-cdn-cache-control']).toBe('max-age=4');
    expect(get.headers['cache-control']).toBe('no-store');
    expect((await api.handle('GET', '/api/live/_ping', {})).headers['vercel-cdn-cache-control']).toBeUndefined();
  });
});

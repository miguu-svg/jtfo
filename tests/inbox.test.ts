import { describe, expect, it } from 'vitest';
import { createLiveApi } from '../server/live-api.mjs';
import { PRESETS } from '../src/engine/presets';
import { planTournaments, runningText } from '../src/engine/plan';
import { applyInbox, hasKeeper, tallyVotes } from '../src/live/inbox';
import { fromLiveState, isLiveState, toLiveState } from '../src/live/snapshot';
import type { InboxItem } from '../src/live/sync';
import type { AppState } from '../src/engine/types';

const KEY = '0123456789abcdef0123456789abcdef';
const OTHER = 'ffffffffffffffffffffffffffffffff';
const PIN = '482913';
const base = (): AppState => (PRESETS.find((p) => p.id === 'basket2') ?? PRESETS[0]).build();
const put = (api: ReturnType<typeof createLiveApi>, state: AppState, helperPin: string | null | undefined = PIN, code = 'ABC234') =>
  api.handle('PUT', `/api/live/${code}`, { 'x-live-key': KEY }, JSON.stringify(helperPin === undefined ? { state: toLiveState(state) } : { state: toLiveState(state), helperPin }));
const post = (api: ReturnType<typeof createLiveApi>, body: unknown, pin?: string, code = 'ABC234') => api.handle('POST', `/api/live/${code}`, pin === undefined ? {} : { 'x-helper-pin': pin }, JSON.stringify(body));
const json = (r: { body: string }) => JSON.parse(r.body) as Record<string, any>;

describe('Rückkanal der Live-API', () => {
  it('nimmt Spielstände nur mit der Helfer-PIN an', async () => {
    const api = createLiveApi();
    const state = base();
    const matchId = planTournaments(state)[0].structure.matches[0].id;
    await put(api, state);

    expect((await post(api, { kind: 'hello' }, PIN)).status).toBe(200);
    expect((await post(api, { kind: 'hello' }, '000000')).status).toBe(403);
    expect((await post(api, { kind: 'hello' })).status).toBe(403);
    expect((await post(api, { kind: 'score', matchId, raw: [3, 2], final: false }, '111111')).status).toBe(403);

    const ok = await post(api, { kind: 'score', matchId, raw: [3, 2], final: false }, PIN);
    expect(ok.status).toBe(200);
    expect(json(ok)).toEqual({ ok: true, seq: 1 });
    expect((await post(api, { kind: 'score', matchId, raw: [3, 'x'], final: false }, PIN)).status).toBe(422);
    expect((await post(api, { kind: 'score', matchId, raw: [1000, 0], final: false }, PIN)).status).toBe(422);
    expect((await post(api, { kind: 'unbekannt' })).status).toBe(422);
    expect((await post(api, '"kein objekt"')).status).toBe(400);
  });

  it('gibt den Eingangskorb nur der Turnierleitung und nur das Neue', async () => {
    const api = createLiveApi();
    const state = base();
    const matchId = planTournaments(state)[0].structure.matches[0].id;
    await put(api, state);
    await post(api, { kind: 'score', matchId, raw: [1, 0], final: false }, PIN);
    await post(api, { kind: 'score', matchId, raw: [2, 0], final: true }, PIN);
    await post(api, { kind: 'vote', vote: { id: 'dev1-m1-player', tId: state.tournaments[0].id, cat: 'player', team: 1, no: 7, matchNr: 1 } });

    expect((await api.handle('GET', '/api/live/ABC234?inbox=0', {})).status).toBe(401);
    expect((await api.handle('GET', '/api/live/ABC234?inbox=0', { 'x-live-key': OTHER })).status).toBe(403);
    const all = await api.handle('GET', '/api/live/ABC234?inbox=0', { 'x-live-key': KEY });
    expect(all.status).toBe(200);
    expect(all.headers['vercel-cdn-cache-control']).toBeUndefined();
    expect(json(all).seq).toBe(3);
    expect(json(all).items.map((i: any) => i.kind)).toEqual(['score', 'score', 'vote']);
    expect(json(all).items[0].mark).toBeUndefined();
    expect(json(all).items[2].vote).toMatchObject({ id: 'dev1-m1-player', team: 1, no: 7, matchNr: 1 });

    expect(json(await api.handle('GET', '/api/live/ABC234?inbox=2', { 'x-live-key': KEY })).items).toHaveLength(1);
    expect(json(await api.handle('GET', '/api/live/ABC234?inbox=3', { 'x-live-key': KEY })).items).toHaveLength(0);
    // Zählt der Korb nach einem Verlust neu, kommt wieder alles
    expect(json(await api.handle('GET', '/api/live/ABC234?inbox=99', { 'x-live-key': KEY })).items).toHaveLength(3);
    // der normale Lesezugriff bleibt, wie er war
    expect(isLiveState(json(await api.handle('GET', '/api/live/ABC234', {})).state)).toBe(true);
  });

  it('prüft Stimmen gegen den Stand und braucht dafür keine PIN', async () => {
    const api = createLiveApi();
    const state = base();
    const tId = state.tournaments[0].id;
    await put(api, state);
    const vote = (v: Record<string, unknown>) => post(api, { kind: 'vote', vote: { id: 'd-1', tId, cat: 'player', team: 0, no: 9, ...v } });
    expect((await vote({})).status).toBe(200);
    expect((await vote({ team: 99 })).status).toBe(422);
    expect((await vote({ no: 100 })).status).toBe(422);
    expect((await vote({ cat: 'trainer' })).status).toBe(422);
    expect((await vote({ tId: 'gibt-es-nicht' })).status).toBe(422);
    expect((await vote({ id: 'mit leerzeichen' })).status).toBe(422);
  });

  it('löscht, ändert und behält die PIN und bremst Rateversuche', async () => {
    const api = createLiveApi();
    const state = base();
    await put(api, state, PIN);
    await put(api, state, undefined); // ohne Angabe bleibt sie
    expect((await post(api, { kind: 'hello' }, PIN)).status).toBe(200);
    await put(api, state, '777777');
    expect((await post(api, { kind: 'hello' }, PIN)).status).toBe(403);
    expect((await post(api, { kind: 'hello' }, '777777')).status).toBe(200);
    await put(api, state, null);
    expect((await post(api, { kind: 'hello' }, '777777')).status).toBe(403);
    expect((await api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, JSON.stringify({ state: toLiveState(state), helperPin: '12' }))).status).toBe(422);

    await put(api, state, PIN);
    for (let i = 0; i < 12; i++) await post(api, { kind: 'hello' }, '000000');
    const blocked = await post(api, { kind: 'hello' }, PIN);
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeTruthy();
  });

  it('hängt im gemeinsamen Speicher auch bei gleichzeitigen Einsendungen nichts ab', async () => {
    const data = new Map<string, string>();
    const storage = {
      get: async (k: string) => (data.has(k) ? JSON.parse(data.get(k) as string) : null),
      set: async (k: string, v: unknown) => {
        await new Promise((r) => setTimeout(r, 5));
        data.set(k, JSON.stringify(v));
      },
      delete: async (k: string) => {
        data.delete(k);
      },
    };
    const a = createLiveApi({ storage });
    const b = createLiveApi({ storage });
    const state = base();
    const tId = state.tournaments[0].id;
    await put(a, state);
    const send = (api: typeof a, n: number) => post(api, { kind: 'vote', vote: { id: `dev-${n}`, tId, cat: 'player', team: 0, no: n } });
    const res = await Promise.all([send(a, 1), send(b, 2), send(a, 3), send(b, 4)]);
    expect(res.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const box = json(await a.handle('GET', '/api/live/ABC234?inbox=0', { 'x-live-key': KEY }));
    expect(box.items.map((i: any) => i.vote.no).sort()).toEqual([1, 2, 3, 4]);
    // Ende der Übertragung räumt auch den Korb ab
    await b.handle('DELETE', '/api/live/ABC234', { 'x-live-key': KEY });
    expect(data.size).toBe(0);
  });
});

describe('Eingangskorb anwenden', () => {
  const state = base();
  const tp = planTournaments(state)[0];
  const [m1, m2] = tp.structure.matches;
  const score = (seq: number, matchId: string, raw: number[], final: boolean): InboxItem => ({ seq, at: seq, kind: 'score', matchId, raw, final });
  const vote = (seq: number, id: string, team: number, no: number, cat: 'player' | 'keeper' = 'player'): InboxItem => ({ seq, at: seq, kind: 'vote', vote: { id, tId: tp.cfg.id, cat, team, no, at: seq } });

  it('macht aus Zwischenständen laufende Spiele und aus Endständen Ergebnisse', () => {
    let s = applyInbox(state, [score(1, m1.id, [4, 2], false)]);
    expect(s.running?.[m1.id]).toEqual([4, 2]);
    expect(s.results[m1.id]).toBeUndefined();
    expect(runningText(tp, s.running?.[m1.id])).toBe('4:2');

    s = applyInbox(s, [score(3, m1.id, [9, 6], true), score(2, m1.id, [8, 6], false)]);
    expect(s.results[m1.id]).toEqual([9, 6]);
    expect(s.running?.[m1.id]).toBeUndefined();

    // wieder geöffnet: Ergebnis zurück, Spiel läuft wieder
    s = applyInbox(s, [score(4, m1.id, [9, 7], false)]);
    expect(s.results[m1.id]).toBeUndefined();
    expect(s.running?.[m1.id]).toEqual([9, 7]);

    // der Zwischenstand reist zum Handy mit, zählt dort aber nicht als Ergebnis
    const back = fromLiveState(toLiveState(s));
    expect(back.running?.[m1.id]).toEqual([9, 7]);
    expect(back.results[m1.id]).toBeUndefined();
  });

  it('ignoriert Unbekanntes und lässt den Stand dann unverändert', () => {
    expect(applyInbox(state, [])).toBe(state);
    expect(applyInbox(state, [score(1, 'gibt:es:nicht', [1, 0], true)])).toBe(state);
    expect(applyInbox(state, [vote(1, 'x', 99, 1)])).toBe(state);
    expect(m2).toBeTruthy();
  });

  it('zählt je Gerät und Spiel eine Stimme und wertet aus', () => {
    const s = applyInbox(state, [vote(1, 'a-m1-player', 0, 7), vote(2, 'b-m1-player', 0, 7), vote(3, 'c-m1-player', 1, 4), vote(4, 'a-m1-player', 1, 4), vote(5, 'a-m1-keeper', 0, 1, 'keeper')]);
    expect(s.votes).toHaveLength(4);
    expect(tallyVotes(s.votes, tp.cfg.id, 'player')).toEqual([
      { team: 1, no: 4, count: 2 },
      { team: 0, no: 7, count: 1 },
    ]);
    expect(tallyVotes(s.votes, tp.cfg.id, 'keeper')).toEqual([{ team: 0, no: 1, count: 1 }]);
    expect(tallyVotes(undefined, tp.cfg.id, 'player')).toEqual([]);
    expect(hasKeeper('handball')).toBe(true);
    expect(hasKeeper('fussball')).toBe(true);
    expect(hasKeeper('volleyball')).toBe(false);
  });
});

describe('Spielbericht von der Schiedsrichterkarte', () => {
  const KEY2 = '0123456789abcdef0123456789abcdef';
  it('übernimmt nur Berichte mit passendem Kartenschlüssel', async () => {
    const { cardToken } = await import('../src/live/cardToken');
    const s = PRESETS.find((p) => p.id === 'verein8')!.build();
    const tp = planTournaments(s)[0];
    const m = tp.structure.matches[0];
    const base = { seq: 1, at: 5, kind: 'report' as const, matchId: m.id, matchNr: 1, raw: [2, 1], fairness: [1, 3], best: { player: { team: m.a as number, no: 10, name: 'Lea' }, keeper: { team: m.b as number, no: 1, name: '' } }, note: 'Verletzung Nr. 7' };
    // ohne Schlüssel, mit falschem Schlüssel: nichts
    expect(applyInbox(s, [{ ...base, token: cardToken(KEY2, m.id) }])).toBe(s);
    expect(applyInbox(s, [{ ...base, token: 'aaaaaaaaaaaa' }], KEY2)).toBe(s);
    // Schlüssel einer anderen Karte: nichts
    expect(applyInbox(s, [{ ...base, token: cardToken(KEY2, tp.structure.matches[1].id) }], KEY2)).toBe(s);
    const out = applyInbox(s, [{ ...base, token: cardToken(KEY2, m.id) }], KEY2);
    expect(out.results[m.id]).toEqual([2, 1]);
    expect(out.fairness?.[m.id]).toEqual([1, 3]);
    expect(out.cardNotes?.[m.id]).toBe('Verletzung Nr. 7');
    expect(out.votes?.map((v) => `${v.id}:${v.team}:${v.no}`).sort()).toEqual([`karte-m1-keeper:${m.b}:1`, `karte-m1-player:${m.a}:10`]);
    // ein zweiter Bericht ersetzt den ersten
    const again = applyInbox(out, [{ ...base, seq: 2, raw: [3, 1], fairness: [2, null], best: {}, note: '', token: cardToken(KEY2, m.id) }], KEY2);
    expect(again.results[m.id]).toEqual([3, 1]);
    expect(again.fairness?.[m.id]).toEqual([2, null]);
    expect(again.cardNotes?.[m.id]).toBeUndefined();
    // der zweite Bericht nennt keine Besten mehr: die Stimmen dieser Karte entfallen
    expect(again.votes).toHaveLength(0);
  });

  it('übernimmt die Fair-Play-Mannschaft aus dem Spielbericht und nimmt sie mit einem neuen Bericht zurück', async () => {
    const { cardToken } = await import('../src/live/cardToken');
    const s = PRESETS.find((p) => p.id === 'verein8')!.build();
    const m = planTournaments(s)[0].structure.matches[0];
    const base = { seq: 1, at: 5, kind: 'report' as const, matchId: m.id, matchNr: 1, raw: [2, 1], fairness: [1, 3], best: {}, note: '', token: cardToken(KEY2, m.id) };
    const out = applyInbox(s, [{ ...base, fairPick: 1 as const }], KEY2);
    expect(out.fairPick?.[m.id]).toBe(1);
    // neuer Bericht ohne Wahl (oder von einer älteren Seite ohne das Feld): Wahl entfällt
    expect(applyInbox(out, [{ ...base, seq: 2, fairPick: null }], KEY2).fairPick?.[m.id]).toBeUndefined();
    expect(applyInbox(out, [{ ...base, seq: 3 }], KEY2).fairPick?.[m.id]).toBeUndefined();
  });

  it('nimmt Berichte am Server ohne PIN an und prüft nur die Form', async () => {
    const api = createLiveApi();
    const state = base();
    const id = planTournaments(state)[0].structure.matches[0].id;
    await put(api, state);
    const rep = (r: Record<string, unknown>) => post(api, { kind: 'report', matchId: id, matchNr: 1, token: 'abcdef012345', raw: [1, 0], fairness: [1, 2], best: {}, note: '', ...r });
    expect((await rep({})).status).toBe(200);
    expect((await rep({ token: 'kurz' })).status).toBe(422);
    expect((await rep({ fairness: [0, 2] })).status).toBe(422);
    expect((await rep({ best: { player: { team: 3, no: 100 } } })).status).toBe(422);
    expect((await rep({ raw: null })).status).toBe(200);
    expect((await rep({ fairPick: 2 })).status).toBe(422);
    expect((await rep({ fairPick: 'a' })).status).toBe(422);
    expect((await rep({ fairPick: 0 })).status).toBe(200);
    const box = json(await api.handle('GET', '/api/live/ABC234?inbox=0', { 'x-live-key': KEY }));
    const reports = box.items.filter((i: any) => i.kind === 'report');
    expect(reports).toHaveLength(3);
    expect(reports.map((i: any) => i.fairPick)).toEqual([null, null, 0]);
  });
});

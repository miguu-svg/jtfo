import { describe, expect, it } from 'vitest';
import { createLiveApi } from '../server/live-api.mjs';
import { PRESETS } from '../src/engine/presets';
import { planTournaments } from '../src/engine/plan';
import { activeDraw, applyDrawRequests, cryptoRandom, drawOrder, drawRest, drawTeam, freeSlots, groupCapacity, groupMembers, isComplete, newDraw, pickGroup, undoLastPick, undrawn, withDraw, type DrawRequest } from '../src/engine/draw';
import type { AppState, DrawState } from '../src/engine/types';
import { fromLiveState, isLiveState, toLiveState } from '../src/live/snapshot';
import { applyInbox } from '../src/live/inbox';
import { initialStore, storeReducer } from '../src/state/store';

const KEY = '0123456789abcdef0123456789abcdef';
const json = (r: { body: string }) => JSON.parse(r.body) as Record<string, unknown>;
const base = (): AppState => (PRESETS.find((p) => p.id === 'verein8') as (typeof PRESETS)[number]).build();
const teams = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`);
/** Vorhersagbarer Zufall für Tests */
function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const req = (tId: string, team: number, seqNo: number, device = 'Geraet0001'): DrawRequest => ({ seq: seqNo, at: 1000 + seqNo, kind: 'draw', tId, team, device });

describe('Auslosung: Losfunktion', () => {
  it('verteilt gleichmäßig: A bekommt bei ungerader Zahl den Platz mehr', () => {
    expect(groupCapacity(8)).toEqual([4, 4]);
    expect(groupCapacity(7)).toEqual([4, 3]);
    expect(groupCapacity(6, 3)).toEqual([2, 2, 2]);
  });

  it('bleibt bei jedem Zufall ausgewogen', () => {
    for (let n = 4; n <= 12; n++) {
      for (let seed = 1; seed <= 40; seed++) {
        const rand = lcg(seed * 97 + n);
        let d = newDraw(teams(n), 0);
        // Mannschaften ziehen in zufälliger Reihenfolge, einzeln
        const order = teams(n).map((_, i) => i).sort(() => rand() - 0.5);
        order.forEach((team) => {
          const next = drawTeam(d, team, rand(), { at: 1, by: 'handy' });
          expect(next).not.toBeNull();
          d = next as DrawState;
          const sizes = groupMembers(d).map((m) => m.length);
          const cap = groupCapacity(n);
          sizes.forEach((s, g) => expect(s).toBeLessThanOrEqual(cap[g]));
        });
        expect(isComplete(d)).toBe(true);
        expect(groupMembers(d).map((m) => m.length)).toEqual(groupCapacity(n));
      }
    }
  });

  it('ist eine faire Urne: freie Plätze bestimmen die Wahrscheinlichkeit', () => {
    let d = newDraw(teams(7), 0);
    // leere Urne 4:3 -> r unter 4/7 heißt A
    expect(pickGroup(d, 0)).toBe(0);
    expect(pickGroup(d, 3.99 / 7)).toBe(0);
    expect(pickGroup(d, 4.01 / 7)).toBe(1);
    expect(pickGroup(d, 0.999999)).toBe(1);
    // A voll -> nur noch B
    [0, 1, 2, 3].forEach((t) => (d = drawTeam(d, t, 0, { at: 1, by: 'handy' }) as DrawState));
    expect(freeSlots(d)).toEqual([0, 3]);
    expect(pickGroup(d, 0)).toBe(1);
    // crypto-Zufall liegt in [0, 1)
    for (let i = 0; i < 200; i++) {
      const r = cryptoRandom();
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
    }
  });

  it('lässt keine Mannschaft zweimal ziehen und nichts in einer geschlossenen Auslosung', () => {
    const d = newDraw(teams(6), 0);
    const one = drawTeam(d, 2, 0.1, { at: 1, by: 'handy', device: 'abc123' }) as DrawState;
    expect(one.picks).toEqual([{ team: 2, group: 0, at: 1, by: 'handy', device: 'abc123' }]);
    expect(drawTeam(one, 2, 0.9, { at: 2, by: 'handy' })).toBeNull();
    expect(drawTeam(one, 6, 0.5, { at: 2, by: 'handy' })).toBeNull();
    expect(drawTeam(one, -1, 0.5, { at: 2, by: 'handy' })).toBeNull();
    expect(drawTeam({ ...one, status: 'closed' }, 3, 0.5, { at: 2, by: 'handy' })).toBeNull();
  });

  it('nimmt die letzte Ziehung zurück und lost den Rest zu', () => {
    let d = newDraw(teams(8), 0);
    d = drawTeam(d, 5, 0.1, { at: 1, by: 'handy' }) as DrawState;
    d = drawTeam(d, 1, 0.9, { at: 2, by: 'handy' }) as DrawState;
    expect(undoLastPick(d).picks.map((p) => p.team)).toEqual([5]);
    expect(undrawn(undoLastPick(d))).toEqual([0, 1, 2, 3, 4, 6, 7]);
    const full = drawRest(d, lcg(7), 99);
    expect(isComplete(full)).toBe(true);
    expect(full.picks.slice(0, 2)).toEqual(d.picks);
    expect(full.picks.slice(2).every((p) => p.by === 'leitung' && p.at === 99)).toBe(true);
    expect(groupMembers(full).map((m) => m.length)).toEqual([4, 4]);
    expect(drawRest({ ...d, status: 'closed' }, lcg(1), 5)).toEqual({ ...d, status: 'closed' });
  });

  it('ergibt eine Reihenfolge, aus der der Spielplan genau die gelosten Staffeln bildet', () => {
    for (const n of [6, 7, 8, 11, 12]) {
      const d = drawRest(newDraw(teams(n), 0), lcg(n), 1);
      const order = drawOrder(d) as string[];
      expect(order).toHaveLength(n);
      expect(new Set(order).size).toBe(n);
      const s = base();
      const t = { ...s.tournaments[0], teams: order, format: 'groups_sf' as const };
      const tp = planTournaments({ ...s, tournaments: [t] })[0];
      const planned = tp.structure.groups.map((g) => g.map((i) => order[i]).sort());
      const drawn = groupMembers(d).map((g) => g.map((i) => d.teams[i]).sort());
      expect(planned).toEqual(drawn);
    }
    expect(drawOrder(newDraw(teams(4), 0))).toBeNull();
  });
});

describe('Auslosung: Zustand und Rückkanal', () => {
  it('stellt die Mannschaften um, sobald alle gezogen haben, und zurück, wenn eine Ziehung fällt', () => {
    const s = base();
    const tId = s.tournaments[0].id;
    const before = s.tournaments[0].teams.slice();
    let d = newDraw(before, 0);
    let st = withDraw(s, tId, d);
    expect(st.tournaments[0].teams).toEqual(before);
    d = drawRest(d, lcg(3), 1);
    st = withDraw(st, tId, d);
    expect(st.tournaments[0].teams).toEqual(drawOrder(d));
    st = withDraw(st, tId, undoLastPick(d));
    expect(st.tournaments[0].teams).toEqual(before);
    // Entfernen einer fertigen Auslosung behält die geloste Reihenfolge
    st = withDraw(withDraw(st, tId, d), tId, null);
    expect(st.tournaments[0].teams).toEqual(drawOrder(d));
    expect(st.draw?.[tId]).toBeUndefined();
  });

  it('übernimmt Ziehungen der Handys, ignoriert Doppeltes und Geschlossenes', () => {
    const s = base();
    const tId = s.tournaments[0].id;
    let st = withDraw(s, tId, newDraw(s.tournaments[0].teams, 0));
    const items = [req(tId, 3, 2), req(tId, 3, 3, 'Anderes0001'), req(tId, 0, 1), req('gibtsnicht', 1, 4)];
    st = applyDrawRequests(st, items, [0.1, 0.9, 0.5, 0.5]);
    const d = st.draw?.[tId] as DrawState;
    // nach Eingangsnummer: erst Mannschaft 0 (Zufall 0.1 -> A), dann 3 (0.9 -> B)
    expect(d.picks.map((p) => [p.team, p.group, p.by, p.device])).toEqual([
      [0, 0, 'handy', 'Geraet0001'],
      [3, 1, 'handy', 'Geraet0001'],
    ]);
    const closed = withDraw(st, tId, { ...d, status: 'closed' });
    expect(applyDrawRequests(closed, [req(tId, 5, 9)], [0.2])).toEqual(closed);
    // applyInbox lässt Ziehungen in Ruhe (und stürzt nicht ab)
    expect(applyInbox(st, [req(tId, 5, 9)])).toBe(st);
  });

  it('geht über den Reducer mit Rückgängig-Beschriftung und fällt beim Entfernen des Turniers weg', () => {
    const s = base();
    const tId = s.tournaments[0].id;
    const d = newDraw(s.tournaments[0].teams, 5);
    const st = storeReducer(initialStore(s), { action: { type: 'draw', tId, next: d, label: 'Auslosung geöffnet' }, at: 1 });
    expect(st.present.draw?.[tId]).toEqual(d);
    expect(st.past.map((e) => e.label)).toEqual(['Auslosung geöffnet']);
    const back = storeReducer(st, { action: { type: 'undo' }, at: 2 });
    expect(back.present.draw?.[tId]).toBeUndefined();
    const gone = storeReducer(st, { action: { type: 'removeTournament', id: tId }, at: 3 });
    expect(gone.present.draw?.[tId]).toBeUndefined();
  });

  it('überträgt die Auslosung ohne Gerätekennungen und prüft sie beim Empfang', () => {
    const s = base();
    const tId = s.tournaments[0].id;
    let d = newDraw(s.tournaments[0].teams, 5);
    d = drawTeam(d, 1, 0.3, { at: 6, by: 'handy', device: 'Geheim1234' }) as DrawState;
    const live = toLiveState(withDraw(s, tId, d));
    expect(live.draw?.[tId].picks).toEqual([{ team: 1, group: 0, at: 6, by: 'handy' }]);
    expect(JSON.stringify(live)).not.toContain('Geheim1234');
    expect(isLiveState(live)).toBe(true);
    expect(fromLiveState(live).draw?.[tId].picks).toHaveLength(1);
    expect(activeDraw(fromLiveState(live))?.tId).toBe(tId);
    // ohne Auslosung bleibt der Stand wie bisher
    expect('draw' in toLiveState(s)).toBe(false);

    const bad = (patch: Partial<DrawState>) => isLiveState({ ...live, draw: { [tId]: { ...live.draw?.[tId], ...patch } } });
    expect(bad({ status: 'weird' as never })).toBe(false);
    expect(bad({ picks: [{ team: 1, group: 0, at: 6, by: 'handy' }, { team: 1, group: 1, at: 7, by: 'handy' }] })).toBe(false);
    expect(bad({ picks: [{ team: 99, group: 0, at: 6, by: 'handy' }] })).toBe(false);
    expect(bad({ picks: [{ team: 1, group: 5, at: 6, by: 'handy' }] })).toBe(false);
    expect(isLiveState({ ...live, draw: { fremd: live.draw?.[tId] } })).toBe(false);
  });
});

describe('Auslosung: Live-API', () => {
  const put = async (api: ReturnType<typeof createLiveApi>, state: AppState) => api.handle('PUT', '/api/live/ABC234', { 'x-live-key': KEY }, JSON.stringify({ state: toLiveState(state) }));
  const draw = (api: ReturnType<typeof createLiveApi>, body: Record<string, unknown>) => api.handle('POST', '/api/live/ABC234', {}, JSON.stringify({ kind: 'draw', ...body }));

  it('nimmt Ziehungen nur bei offener Auslosung und für ungeloste Mannschaften an', async () => {
    const api = createLiveApi({ now: () => 5000 });
    const s = base();
    const tId = s.tournaments[0].id;
    await put(api, s);
    // ohne Auslosung
    expect((await draw(api, { tId, team: 1, device: 'Geraet0001' })).status).toBe(422);

    let d = drawTeam(newDraw(s.tournaments[0].teams, 0), 2, 0.1, { at: 1, by: 'handy' }) as DrawState;
    await put(api, withDraw(s, tId, d));
    const ok = await draw(api, { tId, team: 1, device: 'Geraet0001' });
    expect(ok.status).toBe(200);
    expect((await draw(api, { tId, team: 2, device: 'Geraet0001' })).status).toBe(422); // schon gezogen
    expect((await draw(api, { tId, team: 8, device: 'Geraet0001' })).status).toBe(422); // gibt es nicht
    expect((await draw(api, { tId, team: 1.5, device: 'Geraet0001' })).status).toBe(422);
    expect((await draw(api, { tId, team: 3, device: 'x' })).status).toBe(422); // Kennung zu kurz
    expect((await draw(api, { tId: '../x', team: 3, device: 'Geraet0001' })).status).toBe(422);

    const box = json(await api.handle('GET', '/api/live/ABC234?inbox=0', { 'x-live-key': KEY }));
    expect(box.items).toEqual([{ seq: 1, kind: 'draw', at: 5000, tId, team: 1, device: 'Geraet0001' }]);

    d = { ...d, status: 'closed' };
    await put(api, withDraw(s, tId, d));
    expect((await draw(api, { tId, team: 4, device: 'Geraet0001' })).status).toBe(422);
  });
});

import { describe, expect, it } from 'vitest';
import { PRESETS } from '../src/engine/presets';
import { planTournaments, resolvePlan } from '../src/engine/plan';
import { fairTableFor, fairest, fmtAvg } from '../src/engine/fairness';
import { initialStore, storeReducer, type Action } from '../src/state/store';

const preset = (id: string) => (PRESETS.find((p) => p.id === id) ?? PRESETS[0]).build();

describe('Fair-Play-Wertung', () => {
  it('rechnet Durchschnitte, Plätze und die fairste Mannschaft', () => {
    const s = preset('verein8');
    const tp = planTournaments(s)[0];
    const [m1, m2] = tp.structure.matches.filter((m) => m.phase === 'group');
    const fairness = { [m1.id]: [1, 3], [m2.id]: [2, 1] };
    const res = resolvePlan(tp, s.results, s.manual[tp.cfg.id]);
    const rows = fairTableFor(tp, fairness, res);
    const byTeam = new Map(rows.map((r) => [r.team, r]));
    expect(byTeam.get(m1.a as number)?.avg).toBe(1);
    expect(byTeam.get(m1.b as number)?.avg).toBe(3);
    expect(fairest(rows).map((r) => r.team).sort()).toEqual([m1.a, m2.b].sort());
    expect(fairest(rows).every((r) => r.rank === 1)).toBe(true);
    expect(rows.filter((r) => r.rated === 0).every((r) => r.rank === null && r.avg === null)).toBe(true);
    expect(fmtAvg(1.333)).toBe('1,3');
    expect(fmtAvg(null)).toBe('–');
  });

  it('wertet Spiele ohne feste Paarung und ungültige Noten nicht', () => {
    const s = preset('basket2');
    const tp = planTournaments(s)[0];
    const ko = tp.structure.matches.find((m) => m.phase === 'ko')!;
    const g = tp.structure.matches.find((m) => m.phase === 'group')!;
    const res = resolvePlan(tp, {}, undefined);
    const rows = fairTableFor(tp, { [ko.id]: [1, 1], [g.id]: [7, null] }, res);
    expect(rows.every((r) => r.rated === 0)).toBe(true);
    expect(fairest(rows)).toEqual([]);
  });

  it('speichert Noten mit Rückgängig und räumt beim Leeren auf', () => {
    const s = preset('verein8');
    const id = planTournaments(s)[0].structure.matches[0].id;
    const play = (st: ReturnType<typeof initialStore>, actions: Action[]) => actions.reduce((acc, action, i) => storeReducer(acc, { action, at: 1_000_000 + i * 5000 }), st);
    let st = play(initialStore(s), [{ type: 'fairness', matchId: id, side: 0, value: 2 }, { type: 'fairness', matchId: id, side: 1, value: 9 }]);
    expect(st.present.fairness?.[id]).toEqual([2, 5]);
    expect(st.past.map((e) => e.label)).toEqual(['Fairness', 'Fairness']);
    st = play(st, [{ type: 'undo' }]);
    expect(st.present.fairness?.[id]).toEqual([2, null]);
    st = play(st, [{ type: 'fairness', matchId: id, side: 0, value: null }]);
    expect(st.present.fairness?.[id]).toBeUndefined();
    st = play(st, [{ type: 'fairness', matchId: id, side: 0, value: 1 }, { type: 'clearResults' }]);
    expect(st.present.fairness).toEqual({});
  });
});

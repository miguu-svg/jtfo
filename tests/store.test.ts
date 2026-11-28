import { describe, expect, it } from 'vitest';
import { initialStore, storeReducer, type Action, type Store } from '../src/state/store';
import { PRESETS, defaultState } from '../src/engine/presets';
import { planTournaments } from '../src/engine/plan';

/** Spielt Aktionen mit Zeitabständen ab (Standard: 5 s, also nie zusammengefasst). */
function play(st: Store, steps: Array<Action | [Action, number]>, start = 1_000_000): Store {
  let at = start;
  return steps.reduce<Store>((acc, s) => {
    const [action, gap] = Array.isArray(s) ? s : [s, 5000];
    at += gap;
    return storeReducer(acc, { action, at });
  }, st);
}

const preset = (id: string) => (PRESETS.find((p) => p.id === id) ?? PRESETS[0]).build();

describe('Rückgängig und Wiederholen', () => {
  it('nimmt nur die letzte Änderung zurück, nicht alles seit dem Laden (Befund 1)', () => {
    const loaded = preset('handball1');
    const t = loaded.tournaments[0];
    const matchId = planTournaments(loaded)[0].structure.matches[0].id;
    const teams = t.teams.slice();
    teams[0] = 'Meine Schule';

    let st = play(initialStore(defaultState()), [
      { type: 'load', state: loaded },
      { type: 'tournament', id: t.id, patch: { teams } },
      { type: 'step', step: 3 },
      { type: 'result', matchId, index: 0, value: 2 },
    ]);
    expect(st.past.map((e) => e.label)).toEqual(['Beispiel geladen', 'Mannschaften', 'Ergebnis']);

    st = play(st, [{ type: 'undo' }]);
    expect(st.present.results[matchId]).toBeUndefined();
    expect(st.present.tournaments[0].teams[0]).toBe('Meine Schule');
    expect(st.present.tournaments[0].sport).toBe(t.sport);
    expect(st.present.step).toBe(3);

    st = play(st, [{ type: 'undo' }]);
    expect(st.present.tournaments[0].teams[0]).toBe(t.teams[0]);
    expect(st.present.tournaments[0].id).toBe(t.id);
  });

  it('fasst Tippen im selben Feld zusammen, getrennte Felder nicht', () => {
    const base = defaultState();
    const t = base.tournaments[0];
    const name = (v: string): Action => ({ type: 'tournament', id: t.id, patch: { teams: [v, ...t.teams.slice(1)] } });
    let st = play(initialStore(base), [[name('A'), 5000], [name('Ab'), 200], [name('Abc'), 300]]);
    expect(st.past).toHaveLength(1);
    expect(st.present.tournaments[0].teams[0]).toBe('Abc');

    // Pause: neuer Schritt
    st = play(st, [[name('Abcd'), 5000]], 2_000_000);
    expect(st.past).toHaveLength(2);

    // anderes Feld sofort danach: eigener Schritt
    const other = st.present.tournaments[0].teams.slice();
    other[1] = 'Zweite';
    st = play(st, [[{ type: 'tournament', id: t.id, patch: { teams: other } }, 100]], 3_000_000);
    expect(st.past).toHaveLength(3);

    st = play(st, [{ type: 'undo' }, { type: 'undo' }, { type: 'undo' }]);
    expect(st.present.tournaments[0].teams).toEqual(t.teams);
    expect(st.past).toHaveLength(0);
  });

  it('behandelt mehrere geänderte Namen (Auslosen, Platzhalter) immer als eigenen Schritt', () => {
    const base = defaultState();
    const t = base.tournaments[0];
    const shuffled = t.teams.slice().reverse();
    const st = play(initialStore(base), [
      [{ type: 'tournament', id: t.id, patch: { teams: shuffled } }, 100],
      [{ type: 'tournament', id: t.id, patch: { teams: t.teams } }, 100],
    ]);
    expect(st.past).toHaveLength(2);
  });

  it('stellt mit Wiederholen wieder her und verwirft den Weg nach vorn bei einer neuen Änderung', () => {
    const base = defaultState();
    let st = play(initialStore(base), [{ type: 'courts', n: 3 }, { type: 'plan', patch: { mode: base.plan.mode === 'parallel' ? 'staggered' : 'parallel' } }]);
    const mode = st.present.plan.mode;
    st = play(st, [{ type: 'undo' }]);
    expect(st.present.plan.mode).toBe(base.plan.mode);
    expect(st.future.map((e) => e.label)).toEqual(['Planung']);

    st = play(st, [{ type: 'redo' }]);
    expect(st.present.plan.mode).toBe(mode);
    expect(st.future).toHaveLength(0);
    expect(st.past).toHaveLength(2);

    st = play(st, [{ type: 'undo' }, { type: 'courts', n: 4 }]);
    expect(st.future).toHaveLength(0);
    expect(st.present.venue.courts).toBe(4);
  });

  it('legt für den Schrittwechsel und für wirkungslose Aktionen keinen Schritt an', () => {
    const base = defaultState();
    const st = play(initialStore(base), [
      { type: 'step', step: 2 },
      { type: 'plan', patch: { mode: base.plan.mode } },
      { type: 'courts', n: base.venue.courts },
      { type: 'undo' },
      { type: 'redo' },
    ]);
    expect(st.past).toHaveLength(0);
    expect(st.future).toHaveLength(0);
    expect(st.present.step).toBe(2);
  });

  it('macht den Wechsel der Sportart samt verlorener Ergebnisse rückgängig (Befund 13)', () => {
    const base = defaultState();
    const t = base.tournaments[0];
    const matchId = planTournaments(base)[0].structure.matches[0].id;
    const sport = t.sport === 'handball' ? 'fussball' : 'handball';
    let st = play(initialStore(base), [
      { type: 'result', matchId, index: 0, value: 12 },
      { type: 'tournament', id: t.id, patch: { sport } },
    ]);
    expect(Object.keys(st.present.results)).toHaveLength(0);
    st = play(st, [{ type: 'undo' }]);
    expect(st.present.tournaments[0].sport).toBe(t.sport);
    expect(st.present.results[matchId]?.[0]).toBe(12);
  });
});

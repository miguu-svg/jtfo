import { describe, expect, it } from 'vitest';
import { PRESETS } from '../src/engine/presets';
import { planTournaments, resolvePlan } from '../src/engine/plan';
import { buildSchedule } from '../src/engine/scheduler';
import { applySchedEdits, editFor, freeCourt, schedConflicts, scheduleWithEdits } from '../src/engine/schedEdits';
import { planRows } from '../src/engine/view';
import { simulateResults } from '../src/engine/simulate';
import { initialStore, storeReducer, type Action } from '../src/state/store';
import type { AppState } from '../src/engine/types';

const preset = (id: string) => (PRESETS.find((p) => p.id === id) ?? PRESETS[0]).build();

function setup(id = 'verein8') {
  const s = preset(id);
  const plans = planTournaments(s);
  const base = buildSchedule(s.venue, plans, s.plan);
  return { s, plans, base };
}

describe('Zeitplan von Hand ändern', () => {
  it('lässt den Plan ohne Änderung unverändert', () => {
    const { s, plans, base } = setup();
    expect(applySchedEdits(s.venue, plans, base, undefined)).toBe(base);
    expect(applySchedEdits(s.venue, plans, base, {})).toBe(base);
    expect(applySchedEdits(s.venue, plans, base, { 'gibt-es-nicht': { start: 600 } })).toBe(base);
    // Änderung auf denselben Wert ist keine Änderung
    const it0 = base.items[0];
    expect(applySchedEdits(s.venue, plans, base, { [it0.matchId]: { court: it0.court, start: it0.start } })).toBe(base);
  });

  it('verlegt ein Spiel mit gleicher Dauer und behält die Spielnummern', () => {
    const { s, plans, base } = setup();
    const first = base.items[0];
    const last = base.items[base.items.length - 1];
    const target = last.slotEnd + 10;
    const out = applySchedEdits(s.venue, plans, base, { [first.matchId]: { start: target, court: 1 } });
    const moved = out.byId[first.matchId];
    expect(moved.start).toBe(target);
    expect(moved.court).toBe(1);
    expect(moved.end - moved.start).toBe(first.end - first.start);
    expect(moved.slotEnd - moved.end).toBe(first.slotEnd - first.end);
    expect(out.edited).toEqual([first.matchId]);
    // neu sortiert: das verlegte Spiel steht jetzt am Ende
    expect(out.items[out.items.length - 1].matchId).toBe(first.matchId);
    expect(out.endOfPlay).toBe(moved.end);
    // Nummer wie im errechneten Plan
    const rows = planRows(s.venue, plans, out);
    expect(rows.find((r) => r.m.id === first.matchId)?.nr).toBe(1);
    expect(rows[rows.length - 1].nr).toBe(1);
    expect(new Set(rows.map((r) => r.nr)).size).toBe(rows.length);
  });

  it('übergeht unbrauchbare Angaben', () => {
    const { s, plans, base } = setup();
    const it0 = base.items[0];
    const out = applySchedEdits(s.venue, plans, base, { [it0.matchId]: { court: 7, start: -5 } });
    expect(out).toBe(base);
    const half = applySchedEdits(s.venue, plans, base, { [it0.matchId]: { court: 99, start: it0.start + 30 } });
    expect(half.byId[it0.matchId].court).toBe(it0.court);
    expect(half.byId[it0.matchId].start).toBe(it0.start + 30);
  });

  it('meldet ein doppelt belegtes Feld und eine Mannschaft in zwei Spielen', () => {
    const { s, plans, base } = setup();
    const [a] = base.items;
    // ein anderes Spiel derselben Mannschaft auf dasselbe Feld zur selben Zeit
    const tp = plans[0];
    const ma = tp.structure.matches.find((m) => m.id === a.matchId)!;
    const other = tp.structure.matches.find((m) => m.id !== ma.id && m.phase === 'group' && (m.a === ma.a || m.b === ma.a || m.a === ma.b || m.b === ma.b))!;
    const out = applySchedEdits(s.venue, plans, base, { [other.id]: { court: a.court, start: a.start } });
    const c = schedConflicts(s.venue, plans, out);
    expect(c.some((x) => x.severity === 'bad' && x.text.includes('überschneiden sich'))).toBe(true);
    expect(c.some((x) => x.severity === 'bad' && x.text.includes('gleichzeitig'))).toBe(true);
    expect(c.every((x) => x.matchIds.includes(other.id))).toBe(true);
    // ohne Handänderung keine Meldung
    expect(schedConflicts(s.venue, plans, base)).toEqual([]);
  });

  it('meldet ein Finale vor seinen Halbfinals und erlaubt Platz 3 und Finale parallel', () => {
    const { s, plans, base } = setup();
    const tp = plans[0];
    const fin = tp.structure.matches.find((m) => m.isFinal)!;
    const p3 = tp.structure.matches.find((m) => m.koId === 'P3')!;
    expect(fin && p3).toBeTruthy();
    const fItem = base.byId[fin.id];
    const p3Item = base.byId[p3.id];
    const early = applySchedEdits(s.venue, plans, base, { [fin.id]: { start: base.items[0].start } });
    expect(schedConflicts(s.venue, plans, early).some((x) => x.severity === 'bad' && x.text.includes('bevor'))).toBe(true);

    // Platz 3 zur Zeit des Finales auf das freie Feld
    const court = freeCourt(s.venue, tp, base, p3Item, fItem.start);
    expect(court).not.toBeNull();
    expect(court).not.toBe(fItem.court);
    const par = applySchedEdits(s.venue, plans, base, { [p3.id]: { start: fItem.start, court: court as number } });
    expect(par.byId[p3.id].start).toBe(par.byId[fin.id].start);
    expect(schedConflicts(s.venue, plans, par).filter((x) => x.severity === 'bad')).toEqual([]);
    expect(par.endOfPlay).toBeLessThanOrEqual(base.endOfPlay);
  });

  it('prüft Paarungen der Finalrunde, sobald sie feststehen', () => {
    const { s, plans, base } = setup();
    const st: AppState = { ...s, results: simulateResults(s, 7) };
    const resolved = plans.map((tp) => resolvePlan(tp, st.results, st.manual[tp.cfg.id]));
    const tp = plans[0];
    const fin = tp.structure.matches.find((m) => m.isFinal)!;
    const p3 = tp.structure.matches.find((m) => m.koId === 'P3')!;
    // Finale und Spiel um Platz 3 auf dieselbe Zeit, verschiedene Felder: keine Mannschaft doppelt
    const fItem = base.byId[fin.id];
    const other = fItem.court === 0 ? 1 : 0;
    const out = applySchedEdits(s.venue, plans, base, { [p3.id]: { start: fItem.start, court: other } });
    expect(schedConflicts(s.venue, plans, out, resolved).some((x) => x.text.includes('gleichzeitig'))).toBe(false);
  });

  it('beschreibt Änderungen nur mit den abweichenden Angaben', () => {
    const { base } = setup();
    const it0 = base.items[0];
    expect(editFor(it0, it0.court, it0.start)).toBeNull();
    expect(editFor(it0, it0.court, it0.start + 5)).toEqual({ start: it0.start + 5 });
    expect(editFor(it0, it0.court + 1, it0.start)).toEqual({ court: it0.court + 1 });
  });

  it('rechnet mit dem Stand aus dem Zustand', () => {
    const { s, plans, base } = setup();
    const it0 = base.items[0];
    const out = scheduleWithEdits(s.venue, plans, { plan: s.plan, schedEdits: { [it0.matchId]: { start: it0.start + 15 } } });
    expect(out.byId[it0.matchId].start).toBe(it0.start + 15);
  });
});

describe('Zeitplan, Hinweise und Fair-Play-Wahl im Zustand', () => {
  const run = (s: AppState, actions: Action[]) => actions.reduce((st, action, i) => storeReducer(st, { action, at: i * 5000 }), initialStore(s));

  it('setzt und entfernt Änderungen mit Rückgängig', () => {
    const { s, base } = setup();
    const id = base.items[0].matchId;
    let st = run(s, [{ type: 'schedEdit', set: { [id]: { start: 700 } }, label: 'Spiel verlegt' }]);
    expect(st.present.schedEdits?.[id]).toEqual({ start: 700 });
    expect(st.past[st.past.length - 1].label).toBe('Spiel verlegt');
    st = storeReducer(st, { action: { type: 'schedEdit', set: { [id]: null }, label: 'Änderung zurückgesetzt' }, at: 99999 });
    expect(st.present.schedEdits?.[id]).toBeUndefined();
    st = storeReducer(st, { action: { type: 'undo' }, at: 100000 });
    expect(st.present.schedEdits?.[id]).toEqual({ start: 700 });
    st = storeReducer(st, { action: { type: 'resetSchedEdits' }, at: 110000 });
    expect(st.present.schedEdits).toEqual({});
  });

  it('legt Hinweise an, ändert, heftet an und löscht sie', () => {
    const { s } = setup();
    let st = run(s, [{ type: 'note', note: { id: 'n1', text: '  Finale 15 Minuten später  ', at: 1 } }]);
    expect(st.present.notes).toEqual([{ id: 'n1', text: 'Finale 15 Minuten später', at: 1 }]);
    st = storeReducer(st, { action: { type: 'note', note: { id: 'n1', text: 'Finale 20 Minuten später', at: 1, pinned: true } }, at: 50000 });
    expect(st.present.notes?.[0]).toMatchObject({ text: 'Finale 20 Minuten später', pinned: true });
    st = storeReducer(st, { action: { type: 'removeNote', id: 'n1' }, at: 60000 });
    expect(st.present.notes).toEqual([]);
    // leerer Text legt nichts an
    st = storeReducer(st, { action: { type: 'note', note: { id: 'n2', text: '   ', at: 2 } }, at: 70000 });
    expect(st.present.notes).toEqual([]);
  });

  it('speichert die Fair-Play-Mannschaft je Spiel und räumt beim Leeren auf', () => {
    const { s, base } = setup();
    const id = base.items[0].matchId;
    let st = run(s, [{ type: 'fairPick', matchId: id, value: 1 }]);
    expect(st.present.fairPick?.[id]).toBe(1);
    st = storeReducer(st, { action: { type: 'fairPick', matchId: id, value: null }, at: 50000 });
    expect(st.present.fairPick?.[id]).toBeUndefined();
    st = storeReducer(st, { action: { type: 'fairPick', matchId: id, value: 0 }, at: 60000 });
    st = storeReducer(st, { action: { type: 'clearResults' }, at: 70000 });
    expect(st.present.fairPick).toEqual({});
  });

  it('kennt sechs Schritte', () => {
    const { s } = setup();
    expect(run(s, [{ type: 'step', step: 5 }]).present.step).toBe(5);
    expect(run(s, [{ type: 'step', step: 9 }]).present.step).toBe(5);
  });
});

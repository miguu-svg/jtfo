/**
 * Beispieldaten der Startseite: mit der echten Engine aus den Beispielen des Planers gerechnet.
 * Alles hier ist erfunden (Schulnamen, Ergebnisse) und dient nur der Anschauung.
 */
import type { AppState, ScheduleResult, Suggestion, TournamentPlan } from '../../engine/types';
import { PRESETS } from '../../engine/presets';
import { planTournaments, resolvePlan, type Resolved } from '../../engine/plan';
import { buildSchedule } from '../../engine/scheduler';
import { planRows, type PlanRow } from '../../engine/view';
import { simulateResults } from '../../engine/simulate';
import { smartCheck } from '../../engine/smartcheck';

export interface Sample {
  state: AppState;
  plans: TournamentPlan[];
  schedule: ScheduleResult;
  rows: PlanRow[];
  resolved: Resolved[];
}

const build = (id: string): AppState => (PRESETS.find((p) => p.id === id) ?? PRESETS[0]).build();

export function compute(state: AppState): Sample {
  const plans = planTournaments(state);
  const schedule = buildSchedule(state.venue, plans, state.plan);
  const resolved = plans.map((tp) => resolvePlan(tp, state.results, state.manual[tp.cfg.id]));
  return { state, plans, schedule, rows: planRows(state.venue, plans, schedule, resolved), resolved };
}

function once<T>(fn: () => T): () => T {
  let v: T | undefined;
  let done = false;
  return () => {
    if (!done) {
      v = fn();
      done = true;
    }
    return v as T;
  };
}

/** Basketball: U14 männlich mit 6 Teams und U12 weiblich mit 3 Teams auf zwei Feldern, ohne Ergebnisse. */
export const basket = once(() => compute(build('basket2')));

/** Derselbe Tag mit den ersten k Ergebnissen (in zeitlicher Reihenfolge). */
export const basketSteps = once(() => {
  const base = basket();
  const all = simulateResults(base.state, 7);
  const order = base.rows.map((r) => r.m.id);
  return Array.from({ length: order.length + 1 }, (_, k) => {
    const results: AppState['results'] = {};
    order.slice(0, k).forEach((id) => {
      if (all[id]) results[id] = all[id];
    });
    return compute({ ...base.state, results });
  });
});

/** Vier Volleyball-Turniere auf drei Feldern. */
export const volley = once(() => compute(build('volley4')));

/** Handball auf einem Feld: Der Tag ist zu kurz; der Smart-Check rechnet einen Ausweg vor. */
export const conflict = once((): { before: Sample; after: Sample; suggestion: Suggestion | null } => {
  const state = build('handball1');
  const before = compute(state);
  const report = smartCheck(state);
  const suggestion = report.suggestions.find((s) => s.fits && !s.deviates) ?? report.suggestions.find((s) => s.fits) ?? report.suggestions[0] ?? null;
  const after = suggestion ? compute(suggestion.apply(state)) : before;
  return { before, after, suggestion };
});

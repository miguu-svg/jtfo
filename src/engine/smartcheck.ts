/**
 * Smart-Check: prüft den Plan und rechnet Auswege durch.
 *
 * Kein Sprachmodell, keine Cloud: Jeder Vorschlag ist eine konkrete Änderung am Zustand,
 * die durch echtes Neuplanen bewertet wird. Angezeigt wird nur, was nachweislich wirkt –
 * mit neuem Ende, gesparten Minuten und dem Hinweis, ob ein Wert aus der Ausschreibung einer Vorlage berührt wird.
 */
import type {
  AppState,
  Finding,
  ParamKey,
  PlanOptions,
  RuleParams,
  ScheduleResult,
  SmartCheckReport,
  Suggestion,
  TournamentCfg,
  TournamentPlan,
} from './types';
import { countMatches } from './formats';
import { planTournaments, teamName } from './plan';
import { allowedCourts, buildSchedule, dayFrame, slotMinutes, spanOf, validateSchedule } from './scheduler';
import { fmtDur, fmtTime, rng, toMin } from './time';

/* ------------------------------------------------------------------ */
/* Hilfen                                                              */
/* ------------------------------------------------------------------ */

function evaluate(state: AppState): { plans: TournamentPlan[]; schedule: ScheduleResult } {
  const plans = planTournaments(state);
  return { plans, schedule: buildSchedule(state.venue, plans, state.plan) };
}

function patchTournament(s: AppState, id: string, fn: (c: TournamentCfg) => TournamentCfg): AppState {
  return { ...s, tournaments: s.tournaments.map((c) => (c.id === id ? fn(c) : c)) };
}

function withOverrides(c: TournamentCfg, o: Partial<RuleParams>): TournamentCfg {
  return { ...c, overrides: { ...c.overrides, ...o } };
}

function withoutOverrides(c: TournamentCfg, keys: ParamKey[]): TournamentCfg {
  const overrides: Partial<RuleParams> = { ...c.overrides };
  keys.forEach((k) => delete overrides[k]);
  return { ...c, overrides };
}

/** Eindeutige Kurzbezeichnungen der Turniere ("U14 m", bei Dopplung mit Sportart). */
function tournamentNames(plans: TournamentPlan[]): Record<string, string> {
  const out: Record<string, string> = {};
  const count = (fn: (tp: TournamentPlan) => string) => {
    const m = new Map<string, number>();
    plans.forEach((tp) => m.set(fn(tp), (m.get(fn(tp)) ?? 0) + 1));
    return m;
  };
  const shorts = count((tp) => tp.short);
  const longs = count((tp) => `${tp.rules.sport.name} ${tp.short}`);
  plans.forEach((tp) => {
    const long = `${tp.rules.sport.name} ${tp.short}`;
    if (shorts.get(tp.short) === 1) out[tp.cfg.id] = tp.short;
    else if (longs.get(long) === 1) out[tp.cfg.id] = long;
    else out[tp.cfg.id] = `Turnier ${tp.index + 1} (${tp.short})`;
  });
  return out;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Uhrzeit; nach Mitternacht mit Hinweis, damit "02:54" nicht wie früher Morgen aussieht. */
const clock = (min: number) => (min >= 24 * 60 ? `${fmtTime(min)} am Folgetag` : fmtTime(min));
const ceil5 = (n: number) => Math.ceil(n / 5) * 5;

function maxTeamWait(s: ScheduleResult): number {
  let m = 0;
  s.teamStats.forEach((t) => {
    if (t.maxWait > m) m = t.maxWait;
  });
  return m;
}

/* ------------------------------------------------------------------ */
/* Optimierung der Reihenfolge                                         */
/* ------------------------------------------------------------------ */

const WEIGHT_SETS: [number, number, number][] = [
  [1, 1, 1],
  [1, 2, 1],
  [2, 1, 1],
  [1, 1, 2],
  [0.5, 2, 0.5],
  [1, 0.5, 2],
  [2, 2, 0],
  [0, 1, 2],
];
const LOOKAHEADS = [0, 5, 10, 15];

/**
 * Sucht bei unveränderten Regeln eine bessere Spielreihenfolge.
 * Variiert Gewichte, Vorausschau und Zufallsstart; deterministisch für gleiche Eingaben.
 */
export function optimizePlan(
  state: AppState,
  iterations = 150,
): { plan: PlanOptions; before: ScheduleResult; after: ScheduleResult; improved: boolean } {
  const plans = planTournaments(state);
  const before = buildSchedule(state.venue, plans, state.plan);
  let best = before;
  let bestPlan: PlanOptions = state.plan;
  let total = 0;
  plans.forEach((tp) => (total += tp.structure.matches.length));
  const r = rng(((plans.length * 2654435761) ^ (total * 40503) ^ 0x9e3779b1) >>> 0);
  const fixed: PlanOptions[] = [];
  LOOKAHEADS.forEach((lookahead) => {
    WEIGHT_SETS.forEach(([wRound, wWait, wBalance]) => {
      fixed.push({ mode: state.plan.mode, seed: 0, lookahead, wRound, wWait, wBalance });
    });
  });
  const n = Math.max(1, Math.floor(iterations));
  for (let i = 0; i < n; i++) {
    const opt: PlanOptions =
      i < fixed.length
        ? fixed[i]
        : {
            mode: state.plan.mode,
            seed: 1 + Math.floor(r() * 1e6),
            lookahead: LOOKAHEADS[Math.floor(r() * LOOKAHEADS.length)],
            wRound: Math.round(r() * 20) / 10,
            wWait: Math.round(r() * 20) / 10,
            wBalance: Math.round(r() * 20) / 10,
          };
    const s = buildSchedule(state.venue, plans, opt);
    if (s.cost < best.cost - 1e-6) {
      best = s;
      bestPlan = opt;
    }
  }
  return { plan: bestPlan, before, after: best, improved: best.cost < before.cost - 1e-6 };
}

/* ------------------------------------------------------------------ */
/* Kandidaten                                                          */
/* ------------------------------------------------------------------ */

interface Candidate {
  id: string;
  title: string;
  detail: string;
  /** Eingriffstiefe: klein = mild. */
  mild: number;
  deviates: boolean;
  /** Ändert den Tagesrahmen statt des Plans. */
  frame?: boolean;
  apply: (s: AppState) => AppState;
}

const TIME_KEYS: ParamKey[] = ['periodMin', 'koPeriodMin', 'breakMin', 'estMatchMin', 'estKoMatchMin', 'changeoverMin', 'minRestMin', 'setPoints', 'setsToWin'];

function periodCandidate(tp: TournamentPlan, name: string, value: number): Candidate {
  const p = tp.rules.params;
  const id = tp.cfg.id;
  const both = p.koPeriodMin <= p.periodMin;
  const x = p.periods === 1 ? '' : `${p.periods} x `;
  return {
    id: `period:${id}`,
    title: `${name}: Spielzeit ${x}${value} statt ${x}${p.periodMin} min`,
    detail: both ? 'Gilt für alle Spiele des Turniers.' : 'Gilt für die Vorrunde; die Finalrunde bleibt unverändert.',
    mild: 6,
    deviates: tp.rules.meta.periodMin.source === 'broschuere',
    apply: (s) => patchTournament(s, id, (c) => withOverrides(c, both ? { periodMin: value, koPeriodMin: value } : { periodMin: value })),
  };
}

function candidates(state: AppState, plans: TournamentPlan[]): Candidate[] {
  const out: Candidate[] = [];
  const venue = state.venue;
  const names = tournamentNames(plans);
  const nCourts = Math.max(0, Math.floor(venue.courts));

  if (plans.length > 1 && state.plan.mode === 'staggered') {
    out.push({
      id: 'mode',
      title: 'Turniere ineinander verzahnen',
      detail: 'Die Turniere laufen gleichzeitig statt nacheinander und teilen sich die Felder.',
      mild: 1,
      deviates: false,
      apply: (s) => ({ ...s, plan: { ...s.plan, mode: 'parallel' } }),
    });
  }
  if (venue.bufferMin > 0) {
    out.push({
      id: 'buffer',
      title: 'Zusätzlichen Puffer nach jedem Spiel streichen',
      detail: `Bisher ${venue.bufferMin} min Puffer zusätzlich zur Wechselzeit.`,
      mild: 2,
      deviates: false,
      apply: (s) => ({ ...s, venue: { ...s.venue, bufferMin: 0 } }),
    });
  }
  if (venue.reserveMin > 0) {
    out.push({
      id: 'reserve',
      title: 'Tagesreserve auflösen',
      detail: `Die ${venue.reserveMin} min Reserve vor der Siegerehrung werden zur Spielzeit.`,
      mild: 2,
      deviates: false,
      frame: true,
      apply: (s) => ({ ...s, venue: { ...s.venue, reserveMin: 0 } }),
    });
  }

  plans.forEach((tp) => {
    const s = tp.structure;
    if (s.matches.length === 0) return;
    const id = tp.cfg.id;
    const name = names[id];
    const p = tp.rules.params;
    const meta = tp.rules.meta;
    const n = tp.cfg.teams.length;
    const hasKo = s.matches.some((m) => m.phase === 'ko');
    const span = spanOf(tp, venue);
    const allowed = allowedCourts(tp, venue);

    if (tp.cfg.courts && tp.cfg.courts.length > 0 && allowed.length < nCourts) {
      out.push({
        id: `courts:${id}`,
        title: `${name}: alle Felder freigeben`,
        detail: `Bisher ${plural(allowed.length, 'Feld', 'Felder')} von ${nCourts}.`,
        mild: 1,
        deviates: false,
        apply: (st) => patchTournament(st, id, (c) => ({ ...c, courts: null })),
      });
    }
    if (span > 1) {
      out.push({
        id: `span:${id}`,
        title: `${name}: auf Querfeldern spielen`,
        detail: `Ein Spiel belegt ein Feld statt ${span}. So laufen mehrere Spiele gleichzeitig.`,
        mild: 2,
        deviates: meta.courtSpan.source === 'broschuere',
        apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { courtSpan: 1 })),
      });
    }
    if (p.changeoverMin > 2) {
      const v = Math.max(2, p.changeoverMin - 2);
      out.push({
        id: `change:${id}`,
        title: `${name}: Wechselzeit ${v} statt ${p.changeoverMin} min`,
        detail: 'Die nächsten Mannschaften stehen beim Abpfiff schon am Feld bereit.',
        mild: 2,
        deviates: meta.changeoverMin.source === 'broschuere',
        apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { changeoverMin: v })),
      });
    }
    if (p.minRestMin > 5) {
      const v = Math.max(5, Math.round(p.minRestMin / 2));
      out.push({
        id: `rest:${id}`,
        title: `${name}: Mindestpause ${v} statt ${p.minRestMin} min`,
        detail: 'Mannschaften dürfen früher wieder antreten.',
        mild: 3,
        deviates: meta.minRestMin.source === 'broschuere',
        apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { minRestMin: v })),
      });
    }

    // Spielmodus
    if (s.format === 'rr' && n >= 6) {
      const now = s.matches.length;
      const then = countMatches(n, 'groups_sf', tp.cfg.place3, tp.cfg.placement);
      out.push({
        id: `format:${id}`,
        title: `${name}: zwei Staffeln mit Halbfinale`,
        detail: tp.rules.ruleset.document ? `${then} statt ${now} Spiele. So sieht es die Broschüre ab sechs Mannschaften vor (Abschnitt 2).` : `${then} statt ${now} Spiele. Bei sechs und mehr Mannschaften üblich: zwei Staffeln, danach Halbfinals.`,
        mild: 3,
        deviates: false,
        apply: (st) => patchTournament(st, id, (c) => ({ ...c, format: 'groups_sf' })),
      });
    }
    if (s.format === 'rr2') {
      out.push({
        id: `format:${id}`,
        title: `${name}: ohne Rückrunde spielen`,
        detail: `${countMatches(n, 'rr', tp.cfg.place3, tp.cfg.placement)} statt ${s.matches.length} Spiele.`,
        mild: 4,
        deviates: false,
        apply: (st) => patchTournament(st, id, (c) => ({ ...c, format: 'rr' })),
      });
    }
    if (tp.cfg.placement && s.matches.some((m) => m.koId && /^P\d+$/.test(m.koId) && m.koId !== 'P3')) {
      out.push({
        id: `placement:${id}`,
        title: `${name}: Platzierungsspiele ab Platz 5 streichen`,
        detail: 'Die Dritten beider Staffeln teilen sich Platz 5, die Vierten Platz 7 und so weiter.',
        mild: 4,
        deviates: false,
        apply: (st) => patchTournament(st, id, (c) => ({ ...c, placement: false })),
      });
    }
    if (tp.cfg.place3 && s.matches.some((m) => m.koId === 'P3')) {
      out.push({
        id: `place3:${id}`,
        title: `${name}: Spiel um Platz 3 streichen`,
        detail: s.format === 'groups_sf' ? 'Beide Halbfinalverlierer belegen Platz 3.' : 'Beide Staffelzweiten belegen Platz 3.',
        mild: 5,
        deviates: false,
        apply: (st) => patchTournament(st, id, (c) => ({ ...c, place3: false })),
      });
    }
    if (s.format === 'groups_sf') {
      const then = countMatches(n, 'groups_cross', tp.cfg.place3, tp.cfg.placement);
      if (then < s.matches.length) {
        out.push({
          id: `cross:${id}`,
          title: `${name}: Finale der Staffelsieger ohne Halbfinale`,
          detail: tp.rules.ruleset.document ? `${then} statt ${s.matches.length} Spiele. Die Broschüre sieht Halbfinalspiele vor (Abschnitt 2).` : `${then} statt ${s.matches.length} Spiele. Die Staffelzweiten haben dann keine Chance mehr auf den Titel.`,
          mild: 7,
          deviates: !!tp.rules.ruleset.document,
          apply: (st) => patchTournament(st, id, (c) => ({ ...c, format: 'groups_cross' })),
        });
      }
    }

    // Spielzeit
    if (p.periods > 0) {
      const x = p.periods === 1 ? '' : `${p.periods} x `;
      if (hasKo && p.koPeriodMin > p.periodMin) {
        out.push({
          id: `ko:${id}`,
          title: `${name}: Finalrunde ${x}${p.periodMin} statt ${x}${p.koPeriodMin} min`,
          detail: 'Halbfinale, Platzierungsspiele und Finale dauern so lang wie die Vorrunde.',
          mild: 4,
          deviates: meta.koPeriodMin.source === 'broschuere',
          apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { koPeriodMin: p.periodMin })),
        });
      }
      if (p.periodMin > 5) out.push(periodCandidate(tp, name, Math.max(5, p.periodMin - 2)));
    } else {
      if (tp.rules.sport.id === 'volleyball' && p.setPoints >= 25) {
        const sp = p.setPoints - 5;
        const est = Math.max(10, Math.round(p.estMatchMin * 0.8));
        out.push({
          id: `sets:${id}`,
          title: `${name}: Vorrundensätze bis ${sp} statt ${p.setPoints}`,
          detail: tp.rules.ruleset.document
            ? `Die Broschüre erlaubt der Wettkampfleitung, die ersten beiden Sätze der Vorrunde um 5 Punkte zu kürzen (2.17). Eingeplant werden ${est} statt ${p.estMatchMin} min je Spiel.`
            : `Kürzere Sätze in der Vorrunde sparen Zeit. Eingeplant werden ${est} statt ${p.estMatchMin} min je Spiel.`,
          mild: 3,
          deviates: false,
          apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { setPoints: sp, estMatchMin: est })),
        });
      } else if (tp.rules.sport.scoring === 'agg' && p.estMatchMin > 30) {
        const est = Math.max(30, p.estMatchMin - 10);
        const estKo = Math.max(est, p.estKoMatchMin - 10);
        out.push({
          id: `est:${id}`,
          title: `${name}: ${est} statt ${p.estMatchMin} min je Begegnung einplanen`,
          detail: 'Gelingt, wenn je Begegnung ein Badmintonfeld mehr parallel bespielt wird.',
          mild: 5,
          deviates: meta.estMatchMin.source === 'broschuere',
          apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { estMatchMin: est, estKoMatchMin: estKo })),
        });
      } else if (tp.rules.sport.scoring === 'sets' && p.setsToWin > 1) {
        const est = Math.max(10, Math.round(p.estMatchMin * 0.5));
        const estKo = Math.max(10, Math.round(p.estKoMatchMin * 0.5));
        out.push({
          id: `sets1:${id}`,
          title: `${name}: ein Gewinnsatz statt ${p.setsToWin}`,
          detail: `Eingeplant werden ${est} statt ${p.estMatchMin} min je Spiel.`,
          mild: 8,
          deviates: meta.setsToWin.source === 'broschuere',
          apply: (st) => patchTournament(st, id, (c) => withOverrides(c, { setsToWin: 1, estMatchMin: est, estKoMatchMin: estKo })),
        });
      }
    }
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Bewertung                                                           */
/* ------------------------------------------------------------------ */

function fitsWindow(s: ScheduleResult): boolean {
  return s.overrun === 0 && s.unscheduled.length === 0;
}

function helps(base: ScheduleResult, next: ScheduleResult): boolean {
  if (next.unscheduled.length !== base.unscheduled.length) return next.unscheduled.length < base.unscheduled.length;
  return next.overrun < base.overrun || next.endOfPlay < base.endOfPlay;
}

function effectText(base: ScheduleResult, next: ScheduleResult): string {
  const parts: string[] = [];
  if (next.unscheduled.length < base.unscheduled.length && next.unscheduled.length === 0) parts.push('Alle Spiele finden ein Feld');
  if (next.endOfPlay !== base.endOfPlay) parts.push(`Ende ${clock(next.endOfPlay)} statt ${clock(base.endOfPlay)}`);
  else parts.push(`Ende bleibt ${clock(next.endOfPlay)}`);
  if (fitsWindow(next)) parts.push('passt ins Zeitfenster');
  else if (next.overrun > 0) parts.push(`noch ${fmtDur(next.overrun)} zu lang`);
  return parts.join(', ');
}

function toSuggestion(c: Candidate, base: ScheduleResult, next: ScheduleResult, effect?: string): Suggestion {
  return {
    id: c.id,
    title: c.title,
    detail: c.detail,
    effect: effect ?? effectText(base, next),
    fits: fitsWindow(next),
    saves: Math.max(0, base.endOfPlay - next.endOfPlay, base.overrun - next.overrun),
    deviates: c.deviates,
    apply: c.apply,
  };
}

const sortSuggestions = (a: Suggestion, b: Suggestion) =>
  Number(a.deviates) - Number(b.deviates) || Number(b.fits) - Number(a.fits) || b.saves - a.saves || a.title.localeCompare(b.title, 'de');

/* ------------------------------------------------------------------ */
/* Smart-Check                                                         */
/* ------------------------------------------------------------------ */

export function smartCheck(state: AppState): SmartCheckReport {
  const { plans, schedule } = evaluate(state);
  const venue = state.venue;
  const frame = dayFrame(venue);
  const names = tournamentNames(plans);
  const findings: Finding[] = [];
  const violations = validateSchedule(venue, plans, schedule);
  const totalMatches = plans.reduce((n, tp) => n + tp.structure.matches.length, 0);
  const nCourts = Math.max(0, Math.floor(venue.courts));

  /* --- Eingaben ---------------------------------------------------- */
  if (plans.length === 0) {
    findings.push({ id: 'none', severity: 'error', title: 'Noch kein Turnier angelegt', detail: 'Mindestens ein Turnier mit zwei Mannschaften wird gebraucht.' });
  }
  if (nCourts < 1) {
    findings.push({ id: 'courts', severity: 'error', title: 'Kein Feld vorhanden', detail: 'Der Spielort braucht mindestens ein Feld.' });
  }
  if (frame.latestEnd <= frame.firstStart) {
    findings.push({
      id: 'frame',
      severity: 'error',
      title: 'Im Tagesrahmen bleibt keine Spielzeit',
      detail: `Erstes Spiel frühestens ${fmtTime(frame.firstStart)}, spätestes Spielende ${fmtTime(frame.latestEnd)}.`,
    });
  }
  plans.forEach((tp) => {
    const id = tp.cfg.id;
    const name = names[id];
    const teams = tp.cfg.teams;
    if (teams.length < 2) {
      findings.push({ id: `teams:${id}`, severity: 'error', tId: id, title: `${name}: zu wenige Mannschaften`, detail: 'Ein Turnier braucht mindestens zwei Mannschaften.' });
    }
    const seen = new Map<string, number>();
    const dup = new Set<string>();
    const empty: number[] = [];
    teams.forEach((t, i) => {
      const key = (t ?? '').trim().toLowerCase();
      if (!key) {
        empty.push(i);
        return;
      }
      if (seen.has(key)) dup.add((t ?? '').trim());
      seen.set(key, i);
    });
    if (dup.size > 0) {
      findings.push({
        id: `dup:${id}`,
        severity: 'error',
        tId: id,
        title: `${name}: Mannschaftsname doppelt`,
        detail: `${Array.from(dup).join(', ')} kommt mehrfach vor. Jede Mannschaft braucht einen eigenen Namen, sonst lassen sich Plan und Tabelle nicht lesen.`,
      });
    }
    if (empty.length > 0) {
      findings.push({
        id: `empty:${id}`,
        severity: 'warn',
        tId: id,
        title: `${name}: ${plural(empty.length, 'Mannschaftsname fehlt', 'Mannschaftsnamen fehlen')}`,
        detail: `Im Plan ${empty.length === 1 ? 'steht dafür' : 'stehen dafür'} ${empty.map((i) => teamName(tp, i)).join(', ')}.`,
      });
    }
    if (tp.structure.matches.length > 0 && tp.structure.matches.every((m) => schedule.unscheduled.includes(m.id))) {
      const span = spanOf(tp, venue);
      findings.push({
        id: `nofield:${id}`,
        severity: 'error',
        tId: id,
        title: `${name}: kein passendes Feld`,
        detail:
          span > 1
            ? `Ein Spiel braucht ${span} nebeneinanderliegende freigegebene Felder. Die gibt es an diesem Spielort nicht.`
            : 'Für dieses Turnier ist kein Feld freigegeben.',
      });
    }
  });

  /* --- Zeitfenster ------------------------------------------------- */
  if (totalMatches > 0 && schedule.items.length > 0) {
    if (schedule.overrun > 0) {
      findings.push({
        id: 'fit',
        severity: 'error',
        title: `Der Plan ist ${fmtDur(schedule.overrun)} zu lang`,
        detail: `Das letzte Spiel endet um ${clock(schedule.endOfPlay)}. Spätestes Spielende ist ${fmtTime(frame.latestEnd)}, damit Siegerehrung${venue.teardownMin > 0 ? ' und Abbau' : ''} bis ${fmtTime(frame.hallEnd)} passen.`,
      });
    } else if (schedule.unscheduled.length === 0) {
      const spare = frame.latestEnd - schedule.endOfPlay;
      findings.push({
        id: 'fit',
        severity: 'ok',
        title: `Alle ${totalMatches} Spiele passen in die verfügbare Zeit`,
        detail: `Erstes Spiel ${fmtTime(schedule.items[0].start)}, letztes Spielende ${fmtTime(schedule.endOfPlay)}. ${spare > 0 ? `Bis zum spätesten Spielende um ${fmtTime(frame.latestEnd)} bleiben ${fmtDur(spare)} Luft.` : 'Damit ist die verfügbare Zeit genau ausgeschöpft.'}`,
      });
    }
  }
  if (schedule.overrun > 0 && nCourts > 0) {
    let need = 0;
    plans.forEach((tp) => {
      const span = spanOf(tp, venue);
      tp.structure.matches.forEach((m) => {
        need += slotMinutes(tp, m.phase === 'ko', venue).slot * span;
      });
    });
    const have = Math.max(0, frame.latestEnd - frame.firstStart) * nCourts;
    if (need > have) {
      findings.push({
        id: 'capacity',
        severity: 'warn',
        title: 'Die Spiele brauchen mehr Zeit, als die Felder haben',
        detail: `Alle Spiele brauchen zusammen ${fmtDur(need)} auf den Feldern, Wechselzeiten eingerechnet. Vorhanden sind ${fmtDur(have)} (${plural(nCourts, 'Feld', 'Felder')}, ${fmtTime(frame.firstStart)} bis ${fmtTime(frame.latestEnd)}). Eine andere Reihenfolge allein löst das nicht.`,
      });
    }
  }
  violations.forEach((v, i) => {
    // fehlende Felder sind oben bereits je Turnier erklärt
    if (/nicht eingeplant/.test(v) && findings.some((f) => f.id.startsWith('nofield:'))) return;
    findings.push({ id: `violation:${i}`, severity: 'error', title: 'Planungskonflikt', detail: v });
  });
  if (totalMatches > 0 && violations.length === 0 && schedule.items.length > 0) {
    findings.push({
      id: 'hard',
      severity: 'ok',
      title: 'Keine Doppelbelegung',
      detail: 'Kein Feld und keine Mannschaft ist doppelt eingeplant; alle Mindestpausen sind eingehalten.',
    });
  }

  /* --- je Turnier -------------------------------------------------- */
  plans.forEach((tp) => {
    const id = tp.cfg.id;
    const name = names[id];
    const w = schedule.windows[id];
    if (!w) return;
    const play = slotMinutes(tp, false, venue).play;
    const stats = schedule.teamStats.filter((s) => s.tId === id && s.games > 1);
    let worst = stats[0];
    stats.forEach((s) => {
      if (s.maxWait > worst.maxWait) worst = s;
    });
    const limit = Math.max(60, 3 * play);

    // Lücke zwischen Vorrunde und Finalrunde
    let groupEnd = -Infinity;
    let koStart = Infinity;
    tp.structure.matches.forEach((m) => {
      const it = schedule.byId[m.id];
      if (!it) return;
      if (m.phase === 'group') groupEnd = Math.max(groupEnd, it.end);
      else koStart = Math.min(koStart, it.start);
    });
    const koGap = Number.isFinite(groupEnd) && Number.isFinite(koStart) ? koStart - groupEnd : 0;

    const waitText = worst
      ? `Längste Wartezeit zwischen zwei Spielen: ${fmtDur(worst.maxWait)} (${teamName(tp, worst.team)}).`
      : 'Jede Mannschaft hat in der Vorrunde ein Spiel.';
    const long = (worst && worst.maxWait > limit) || koGap > limit;
    findings.push({
      id: `window:${id}`,
      severity: long ? 'warn' : 'info',
      tId: id,
      title: long
        ? `${name}: lange Wartezeit`
        : `${name}: ${fmtTime(w.start)} bis ${fmtTime(w.end)}`,
      detail:
        `${plural(w.games, 'Spiel', 'Spiele')} zwischen ${fmtTime(w.start)} und ${fmtTime(w.end)}. ${waitText}` +
        (koGap > limit ? ` Zwischen Vorrunde und Finalrunde liegen ${fmtDur(koGap)}.` : ''),
    });

    if (tp.rules.ruleset.document && tp.cfg.teams.length >= 6 && (tp.structure.format === 'rr' || tp.structure.format === 'rr2')) {
      findings.push({
        id: `format:${id}`,
        severity: 'info',
        tId: id,
        title: `${name}: Modus weicht vom Standard der Broschüre ab`,
        detail: 'Ab sechs Mannschaften sieht die Broschüre zwei Staffeln mit Halbfinalspielen vor (Abschnitt 2). Für Kreisfinals entscheidet die Koordination über den Modus.',
      });
    }
    if (tp.rules.deviations.length > 0) {
      const touchesBrochure = tp.rules.deviations.some((d) => tp.rules.meta[d.key].source === 'broschuere');
      findings.push({
        id: `dev:${id}`,
        severity: touchesBrochure ? 'warn' : 'info',
        tId: id,
        title: `${name}: ${plural(tp.rules.deviations.length, 'Regelwert angepasst', 'Regelwerte angepasst')}`,
        detail:
          tp.rules.deviations.map((d) => (d.key === 'tiebreakers' ? `${d.label} geändert` : `${d.label}: ${d.to} statt ${d.from}`)).join('; ') +
          (touchesBrochure ? `. Darunter sind Werte, die die Vorlage „${tp.rules.ruleset.name}“ festlegt.` : '.'),
      });
    }
    if (tp.rules.customClass && !tp.rules.ruleset.freeClasses) {
      findings.push({
        id: `class:${id}`,
        severity: 'info',
        tId: id,
        title: `${name}: Klasse nicht in der Broschüre`,
        detail: `Klasse ${tp.cfg.classId.trim() || 'ohne Namen'} ist in der Broschüre 2026/27 für ${tp.rules.sport.name} nicht ausgeschrieben; es gelten die Standardwerte der Sportart.`,
      });
    }
  });

  if (schedule.items.length > 0 && nCourts > 0) {
    const names2 = schedule.courtLoad.map((l, c) => `${venue.courtNames?.[c] || `Feld ${c + 1}`} ${Math.round(l * 100)} %`);
    findings.push({
      id: 'load',
      severity: 'info',
      title: 'Auslastung der Felder',
      detail: `${names2.join(', ')} zwischen ${fmtTime(schedule.firstStart)} und ${fmtTime(schedule.endOfPlay)}.`,
    });
  }

  // Grün gibt es nur, wenn der Plan passt und keine Eingabe fehlerhaft ist.
  const fits = fitsWindow(schedule) && violations.length === 0 && totalMatches > 0 && !findings.some((f) => f.severity === 'error');

  /* --- Vorschläge -------------------------------------------------- */
  const suggestions: Suggestion[] = [];
  if (totalMatches === 0 || nCourts < 1) return { fits, findings, suggestions };

  const needsFix = !fitsWindow(schedule);

  if (needsFix) {
    const cands = candidates(state, plans);
    const singles: Suggestion[] = [];
    const useless = new Set<string>();

    cands.forEach((c) => {
      let cand = c;
      let next = evaluate(c.apply(state)).schedule;
      if (c.id.startsWith('period:') && !fitsWindow(next)) {
        // kleinste Kürzung suchen, mit der es passt
        const tp = plans.find((t) => `period:${t.cfg.id}` === c.id);
        if (tp) {
          for (let v = tp.rules.params.periodMin - 3; v >= 5; v--) {
            const alt = periodCandidate(tp, names[tp.cfg.id], v);
            const s2 = evaluate(alt.apply(state)).schedule;
            if (fitsWindow(s2)) {
              cand = alt;
              next = s2;
              break;
            }
          }
        }
      } else if (c.id.startsWith('period:')) {
        // passt schon mit 2 min weniger: reicht auch 1 min?
        const tp = plans.find((t) => `period:${t.cfg.id}` === c.id);
        if (tp && tp.rules.params.periodMin - 1 > 5) {
          const alt = periodCandidate(tp, names[tp.cfg.id], tp.rules.params.periodMin - 1);
          const s2 = evaluate(alt.apply(state)).schedule;
          if (fitsWindow(s2)) {
            cand = alt;
            next = s2;
          }
        }
      }
      if (helps(schedule, next)) singles.push(toSuggestion(cand, schedule, next));
      else useless.add(c.id);
    });

    // bessere Reihenfolge bei gleichen Regeln
    const opt = optimizePlan(state, 40);
    if (opt.improved && helps(schedule, opt.after)) {
      const plan = opt.plan;
      singles.push(
        toSuggestion(
          {
            id: 'optimize',
            title: 'Reihenfolge der Spiele optimieren',
            detail: 'Gleiche Regeln, gleiche Spiele, andere Reihenfolge.',
            mild: 0,
            deviates: false,
            apply: (s) => ({ ...s, plan: { ...plan } }),
          },
          schedule,
          opt.after,
        ),
      );
    }

    // Tagesrahmen: genau die fehlenden Minuten
    const mandatory: Suggestion[] = [];
    if (schedule.overrun > 0) {
      const need = ceil5(schedule.overrun);
      const hallStart = toMin(venue.start);
      const hallEnd = toMin(venue.end);
      if (hallStart - need >= 6 * 60) {
        const st = { ...state, venue: { ...venue, start: fmtTime(hallStart - need) } };
        const next = evaluate(st).schedule;
        if (helps(schedule, next)) {
          mandatory.push(
            toSuggestion(
              {
                id: 'start',
                title: `Beginn um ${need} min vorziehen`,
                detail: `Spielort ab ${fmtTime(hallStart - need)} statt ${venue.start} nutzen. Das erste Spiel beginnt um ${fmtTime(frame.firstStart - need)}.`,
                mild: 9,
                deviates: false,
                frame: true,
                apply: (s) => ({ ...s, venue: { ...s.venue, start: fmtTime(toMin(s.venue.start) - need) } }),
              },
              schedule,
              next,
            ),
          );
        }
      }
      if (hallEnd + need <= 23 * 60) {
        const st = { ...state, venue: { ...venue, end: fmtTime(hallEnd + need) } };
        const next = evaluate(st).schedule;
        if (next.overrun < schedule.overrun) {
          mandatory.push(
            toSuggestion(
              {
                id: 'end',
                title: `Ende um ${need} min verlängern`,
                detail: `Spielort bis ${fmtTime(hallEnd + need)} statt ${venue.end} nutzen. Die Spiele bleiben, wie sie sind.`,
                mild: 9,
                deviates: false,
                frame: true,
                apply: (s) => ({ ...s, venue: { ...s.venue, end: fmtTime(toMin(s.venue.end) + need) } }),
              },
              schedule,
              next,
              `Spätestes Spielende ${fmtTime(next.latestEnd)} statt ${fmtTime(schedule.latestEnd)}, ${fitsWindow(next) ? 'passt ins Zeitfenster' : `noch ${fmtDur(next.overrun)} zu lang`}`,
            ),
          );
        }
      }
    }

    // Kombination der mildesten Schritte, bis es passt: erst alles ohne Regelabweichung
    if (schedule.overrun > 0 && !singles.some((s) => s.fits && !s.deviates)) {
      let cur = state;
      let curS = schedule;
      let steps: Candidate[] = [];
      const skip = new Set(useless);
      for (let i = 0; i < 12 && !fitsWindow(curS); i++) {
        const list = candidates(cur, planTournaments(cur))
          .filter((c) => !c.frame && !skip.has(c.id))
          .sort((a, b) => Number(a.deviates) - Number(b.deviates) || a.mild - b.mild);
        let took = false;
        for (const c of list) {
          const nextState = c.apply(cur);
          const next = evaluate(nextState).schedule;
          if (helps(curS, next)) {
            cur = nextState;
            curS = next;
            steps.push(c);
            took = true;
            break;
          }
          skip.add(c.id);
        }
        if (!took) break;
      }
      // Rückwärts aufräumen: Schritte weglassen, ohne die es auch passt (mildeste zuerst)
      if (fitsWindow(curS)) {
        for (let i = 0; i < steps.length && steps.length > 1; ) {
          const rest = steps.filter((_, k) => k !== i);
          const trial = evaluate(rest.reduce((acc, step) => step.apply(acc), state)).schedule;
          if (fitsWindow(trial)) {
            steps = rest;
            curS = trial;
          } else {
            i++;
          }
        }
      }
      // Nur zeigen, wenn die Kombination das Problem löst oder fast löst; sonst erklärt der Befund zur Feldzeit die Lage.
      if (steps.length >= 2 && (fitsWindow(curS) || curS.overrun <= schedule.overrun * 0.25)) {
        const applied = steps.slice();
        mandatory.push(
          toSuggestion(
            {
              id: 'combo',
              title: 'Kleinste Eingriffe kombinieren',
              detail: `${applied.length} Schritte: ${applied.map((s) => s.title).join('; ')}.`,
              mild: 5,
              deviates: applied.some((s) => s.deviates),
              apply: (s) => applied.reduce((acc, step) => step.apply(acc), s),
            },
            schedule,
            curS,
          ),
        );
      }
    }

    // Auswahl: was passt, zuerst; Kleinstwirkungen fallen weg. Anzeige: ohne Regelabweichung zuerst.
    const floor = schedule.overrun > 0 ? Math.max(3, Math.min(15, Math.ceil(schedule.overrun * 0.1))) : 0;
    const worth = singles.filter((s) => s.fits || s.saves >= floor || schedule.unscheduled.length > 0);
    worth.sort((a, b) => Number(b.fits) - Number(a.fits) || Number(a.deviates) - Number(b.deviates) || b.saves - a.saves || a.title.localeCompare(b.title, 'de'));
    const room = Math.max(0, 8 - mandatory.length);
    suggestions.push(...worth.slice(0, room), ...mandatory);
    suggestions.sort(sortSuggestions);
  } else {
    // Der Plan passt: nur zeigen, was ihn spürbar besser macht.
    const opt = optimizePlan(state, 40);
    if (opt.improved) {
      const waitBefore = maxTeamWait(schedule);
      const waitAfter = maxTeamWait(opt.after);
      const earlier = schedule.endOfPlay - opt.after.endOfPlay;
      if (fitsWindow(opt.after) && (earlier >= 5 || waitBefore - waitAfter >= 5)) {
        const plan = opt.plan;
        const parts: string[] = [];
        if (earlier > 0) parts.push(`Ende ${fmtTime(opt.after.endOfPlay)} statt ${fmtTime(schedule.endOfPlay)}`);
        if (waitAfter !== waitBefore) parts.push(`längste Wartezeit ${fmtDur(waitAfter)} statt ${fmtDur(waitBefore)}`);
        suggestions.push({
          id: 'optimize',
          title: 'Reihenfolge der Spiele optimieren',
          detail: 'Gleiche Regeln, gleiche Spiele, andere Reihenfolge.',
          effect: parts.join(', ') || 'gleichmäßigere Pausen',
          fits: true,
          saves: Math.max(0, earlier),
          deviates: false,
          apply: (s) => ({ ...s, plan: { ...plan } }),
        });
      }
    }
    plans.forEach((tp) => {
      const id = tp.cfg.id;
      const keys = tp.rules.deviations.map((d) => d.key).filter((k) => TIME_KEYS.includes(k));
      if (keys.length === 0) return;
      const restored = patchTournament(state, id, (c) => withoutOverrides(c, keys));
      const next = evaluate(restored).schedule;
      if (!fitsWindow(next) || next.endOfPlay <= schedule.endOfPlay) return;
      const labels = tp.rules.deviations.filter((d) => keys.includes(d.key)).map((d) => `${d.label} ${d.from} statt ${d.to}`);
      suggestions.push({
        id: `restore:${id}`,
        title: `${names[id]}: Standardwerte wiederherstellen`,
        detail: `Die Zeit reicht auch ohne Kürzung: ${labels.join('; ')}.`,
        effect: `Ende ${fmtTime(next.endOfPlay)} statt ${fmtTime(schedule.endOfPlay)}, passt weiterhin ins Zeitfenster`,
        fits: true,
        saves: 0,
        deviates: false,
        apply: (s) => patchTournament(s, id, (c) => withoutOverrides(c, keys)),
      });
    });
  }

  return { fits, findings, suggestions };
}

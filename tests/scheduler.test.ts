import { describe, expect, it } from 'vitest';
import { jtNorm } from '../src/engine/core/standings-core.js';
import { availableFormats } from '../src/engine/formats';
import { planTournaments, resolvePlan } from '../src/engine/plan';
import { DEFAULT_PDF, DEFAULT_PLAN, PRESETS, courtNames, defaultVenue, newTournament } from '../src/engine/presets';
import { SPORT_ORDER, coreScoring, matchMinutes } from '../src/engine/rules';
import { buildSchedule, dayFrame, scheduleState, slotMinutes, validateSchedule } from '../src/engine/scheduler';
import { simulateResults } from '../src/engine/simulate';
import { optimizePlan, smartCheck } from '../src/engine/smartcheck';
import { rng, toMin } from '../src/engine/time';
import type { AppState, FormatId, PlanOptions, ScheduleItem, ScheduleResult, TournamentPlan, Venue } from '../src/engine/types';

const preset = (id: string): AppState => PRESETS.find((p) => p.id === id)!.build();

/** Unabhängige Nachrechnung aller harten Bedingungen – ohne validateSchedule. */
function recheck(venue: Venue, plans: TournamentPlan[], s: ScheduleResult, opts: PlanOptions): string[] {
  const errs: string[] = [];
  const first = toMin(venue.start) + venue.setupMin + venue.openingMin;
  const occupied: { c: number; a: number; b: number; id: string }[] = [];
  let prevTournamentEnd = -Infinity;

  plans.forEach((tp) => {
    const p = tp.rules.params;
    const span = Math.max(1, Math.min(venue.courts, p.courtSpan));
    const allowed = tp.cfg.courts && tp.cfg.courts.length ? tp.cfg.courts.filter((c) => c < venue.courts) : Array.from({ length: venue.courts }, (_, i) => i);
    const start = Math.max(first, tp.cfg.notBefore ? toMin(tp.cfg.notBefore) : 0);
    const teamGames: ScheduleItem[][] = tp.cfg.teams.map(() => []);
    const roundStarts: Record<string, number[]> = {};
    let tStart = Infinity;
    let tEnd = -Infinity;
    let finalStart = -1;
    let othersEnd = -Infinity;

    tp.structure.matches.forEach((m) => {
      const it = s.byId[m.id];
      if (!it) {
        errs.push(`fehlt: ${m.id}`);
        return;
      }
      const play = Math.max(1, matchMinutes(p, m.phase === 'ko'));
      if (it.end - it.start !== play) errs.push(`Dauer: ${m.id}`);
      if (it.slotEnd - it.start !== play + p.changeoverMin + venue.bufferMin) errs.push(`Slot: ${m.id}`);
      if (it.span !== span) errs.push(`Span: ${m.id}`);
      if (it.start < start) errs.push(`zu früh: ${m.id}`);
      for (let k = 0; k < span; k++) {
        if (!allowed.includes(it.court + k)) errs.push(`Feld nicht erlaubt: ${m.id}`);
        occupied.push({ c: it.court + k, a: it.start, b: it.slotEnd, id: m.id });
      }
      tStart = Math.min(tStart, it.start);
      tEnd = Math.max(tEnd, it.end);
      if (m.phase === 'group') {
        teamGames[m.a!].push(it);
        teamGames[m.b!].push(it);
        (roundStarts[`${m.group}:${m.round}`] ??= []).push(it.start);
      } else {
        m.deps.forEach((d) => {
          const dep = s.byId[d];
          if (!dep) errs.push(`Vorgänger fehlt: ${m.id}`);
          else if (it.start < dep.end + p.minRestMin) errs.push(`Vorgänger nicht beendet: ${m.id}`);
        });
      }
      if (m.isFinal) finalStart = it.start;
      else othersEnd = Math.max(othersEnd, it.end);
    });

    if (finalStart >= 0 && finalStart < othersEnd) errs.push(`Finale nicht zuletzt: ${tp.cfg.id}`);
    teamGames.forEach((list, team) => {
      list.sort((x, y) => x.start - y.start);
      for (let i = 1; i < list.length; i++) {
        if (list[i].start - list[i - 1].end < p.minRestMin) errs.push(`Pause: ${tp.cfg.id} Team ${team}`);
      }
    });
    tp.structure.groups.forEach((_, g) => {
      for (let r = 1; roundStarts[`${g}:${r}`]; r++) {
        const prev = roundStarts[`${g}:${r - 1}`];
        if (prev && Math.min(...roundStarts[`${g}:${r}`]) < Math.max(...prev)) errs.push(`Runde: ${tp.cfg.id} g${g} r${r}`);
      }
    });
    if (opts.mode === 'staggered' && Number.isFinite(tStart)) {
      if (tStart < prevTournamentEnd) errs.push(`gestaffelt: ${tp.cfg.id} beginnt zu früh`);
      prevTournamentEnd = Math.max(prevTournamentEnd, tEnd);
    }
  });

  occupied.sort((x, y) => x.c - y.c || x.a - y.a);
  for (let i = 1; i < occupied.length; i++) {
    const p = occupied[i - 1];
    const q = occupied[i];
    if (p.c === q.c && q.a < p.b) errs.push(`Feld ${p.c} doppelt: ${p.id} / ${q.id}`);
  }
  return errs;
}

describe('Tagesrahmen', () => {
  it('folgt dem Rahmenzeitplan der Broschüre', () => {
    const f = dayFrame(defaultVenue());
    expect(f.hallStart).toBe(9 * 60 + 30);
    expect(f.firstStart).toBe(10 * 60 + 10);
    expect(f.ceremonyStart).toBe(15 * 60 + 45);
    expect(f.latestEnd).toBe(15 * 60 + 45);
    expect(f.hallEnd).toBe(16 * 60);
  });
  it('Spielzeit und Feldbelegung', () => {
    const s = preset('handball1');
    const tp = planTournaments(s)[0];
    expect(slotMinutes(tp, false, s.venue)).toEqual({ play: 22, slot: 25 });
    expect(slotMinutes(tp, true, s.venue)).toEqual({ play: 32, slot: 35 });
    expect(slotMinutes(tp, false, { ...s.venue, bufferMin: 2 })).toEqual({ play: 22, slot: 27 });
  });
});

describe('Presets', () => {
  PRESETS.forEach((p) => {
    it(`${p.id}: alle Spiele eingeplant, keine harte Bedingung verletzt`, () => {
      const state = p.build();
      const { plans, schedule } = scheduleState(state);
      const total = plans.reduce((n, tp) => n + tp.structure.matches.length, 0);
      expect(schedule.unscheduled).toEqual([]);
      expect(schedule.items).toHaveLength(total);
      expect(validateSchedule(state.venue, plans, schedule)).toEqual([]);
      expect(recheck(state.venue, plans, schedule, state.plan)).toEqual([]);
    });
  });

  it('basket2 passt, beide Turniere laufen ineinander', () => {
    const state = preset('basket2');
    const { plans, schedule } = scheduleState(state);
    expect(schedule.overrun).toBe(0);
    const [a, b] = plans.map((tp) => schedule.windows[tp.cfg.id]);
    expect(a.start < b.end && b.start < a.end).toBe(true);
    // tatsächlich gleichzeitig auf zwei Feldern
    const parallel = schedule.items.some((x) => schedule.items.some((y) => x.tId !== y.tId && x.start < y.end && y.start < x.end));
    expect(parallel).toBe(true);
    expect(smartCheck(state).fits).toBe(true);
  });

  it('ein Feld, zwei Turniere: beide kommen abwechselnd dran', () => {
    const state = preset('handball1');
    const { schedule } = scheduleState(state);
    const firstFive = schedule.items.slice(0, 5).map((it) => it.tId);
    expect(new Set(firstFive).size).toBe(2);
    let longestRun = 1;
    let run = 1;
    for (let i = 1; i < 6; i++) {
      run = schedule.items[i].tId === schedule.items[i - 1].tId ? run + 1 : 1;
      longestRun = Math.max(longestRun, run);
    }
    expect(longestRun).toBeLessThanOrEqual(2);
  });

  it('handball1 passt nicht; der Smart-Check findet einen Ausweg, der wirklich passt', () => {
    const state = preset('handball1');
    const { schedule } = scheduleState(state);
    expect(schedule.overrun).toBeGreaterThan(0);
    const report = smartCheck(state);
    expect(report.fits).toBe(false);
    expect(report.findings.some((f) => f.severity === 'error')).toBe(true);
    const fitting = report.suggestions.filter((s) => s.fits);
    expect(fitting.length).toBeGreaterThan(0);
    expect(report.suggestions.length).toBeLessThanOrEqual(8);
    report.suggestions.forEach((sug) => {
      const next = sug.apply(state);
      expect(next).not.toBe(state);
      const after = scheduleState(next).schedule;
      // die versprochene Wirkung tritt ein
      expect(after.overrun === 0 && after.unscheduled.length === 0).toBe(sug.fits);
      expect(after.overrun).toBeLessThan(schedule.overrun);
    });
    // apply ist rein
    expect(scheduleState(state).schedule.overrun).toBe(schedule.overrun);
    // ohne Regelabweichung zuerst
    const firstDev = report.suggestions.findIndex((s) => s.deviates);
    if (firstDev >= 0) expect(report.suggestions.slice(firstDev).every((s) => s.deviates)).toBe(true);
  });

  it('Hinweis auf frei benannte Klasse und Staffelregel', () => {
    const state = preset('basket2');
    const report = smartCheck(state);
    expect(report.findings.some((f) => /U12/.test(f.detail) && /nicht ausgeschrieben/.test(f.detail))).toBe(true);
    const rr = { ...state, tournaments: state.tournaments.map((t, i) => (i === 0 ? { ...t, format: 'rr' as FormatId } : t)) };
    expect(smartCheck(rr).findings.some((f) => /zwei Staffeln/.test(f.detail))).toBe(true);
  });

  it('meldet doppelte Teamnamen und zu wenige Teams', () => {
    const state = preset('basket2');
    const dup = { ...state, tournaments: state.tournaments.map((t, i) => (i === 0 ? { ...t, teams: ['A', 'a ', 'B', 'C'] } : { ...t, teams: ['X'] })) };
    const r = smartCheck(dup);
    expect(r.findings.filter((f) => f.severity === 'error').length).toBeGreaterThanOrEqual(2);
    expect(r.fits).toBe(false);
  });
});

describe('Eigenschaften über Zufallskonfigurationen', () => {
  it('keine Überschneidungen, Mindestpausen, Rundenfolge, Finale zuletzt', () => {
    const r = rng(20262027);
    const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)];
    let runs = 0;
    let matches = 0;
    for (let i = 0; i < 400; i++) {
      const courts = 1 + Math.floor(r() * 4);
      const nT = 1 + Math.floor(r() * 4);
      const venue: Venue = { ...defaultVenue(), courts, courtNames: courtNames(courts), bufferMin: pick([0, 0, 2]), reserveMin: pick([0, 10]) };
      const tournaments = Array.from({ length: nT }, () => {
        const sport = pick(SPORT_ORDER);
        const n = 2 + Math.floor(r() * 11);
        const span = Math.min(courts, pick([1, 1, 1, 2]));
        // erlaubte Felder: alle oder ein zusammenhängender Bereich, in den ein Spiel passt
        let allowed: number[] | null = null;
        if (r() < 0.35) {
          const len = span + Math.floor(r() * (courts - span + 1));
          const from = Math.floor(r() * (courts - len + 1));
          allowed = Array.from({ length: len }, (_, k) => from + k);
        }
        return newTournament(sport, pick(['U14', 'U16', 'U12']), pick(['m', 'w']), n, {
          format: pick(['auto', ...availableFormats(n)] as FormatId[]),
          place3: r() < 0.6,
          placement: r() < 0.5,
          overrides: { courtSpan: span, ...(r() < 0.3 ? { minRestMin: pick([0, 5, 20]) } : {}) },
          courts: allowed,
          notBefore: r() < 0.15 ? pick(['11:00', '12:30']) : null,
        });
      });
      const plan: PlanOptions = {
        mode: r() < 0.3 ? 'staggered' : 'parallel',
        seed: r() < 0.5 ? 0 : 1 + Math.floor(r() * 1000),
        lookahead: pick([0, 5, 10, 15]),
        wRound: r() * 2,
        wWait: r() * 2,
        wBalance: r() * 2,
      };
      const plans = planTournaments({ tournaments });
      const s = buildSchedule(venue, plans, plan);
      const total = plans.reduce((n, tp) => n + tp.structure.matches.length, 0);
      expect(s.unscheduled).toEqual([]);
      expect(s.items).toHaveLength(total);
      expect(recheck(venue, plans, s, plan)).toEqual([]);
      expect(validateSchedule(venue, plans, s)).toEqual([]);
      expect(s.overrun).toBe(Math.max(0, s.endOfPlay - s.latestEnd));
      s.courtLoad.forEach((l) => expect(l >= 0 && l <= 1).toBe(true));
      // gleiche Eingabe, gleicher Plan
      expect(buildSchedule(venue, plans, plan).items).toEqual(s.items);
      runs += 1;
      matches += total;
    }
    expect(runs).toBe(400);
    expect(matches).toBeGreaterThan(5000);
  });

  it('nicht platzierbare Spiele werden gemeldet statt verschoben', () => {
    const venue: Venue = { ...defaultVenue(), courts: 3, courtNames: courtNames(3) };
    // braucht zwei Nachbarfelder, freigegeben sind aber nur Feld 1 und Feld 3
    const t = newTournament('handball', 'U14', 'm', 4, { overrides: { courtSpan: 2 }, courts: [0, 2] });
    const ok = newTournament('volleyball', 'U14', 'w', 3);
    const state: AppState = { v: 1, step: 0, venue, tournaments: [t, ok], results: {}, manual: {}, plan: { ...DEFAULT_PLAN }, pdf: { ...DEFAULT_PDF } };
    const { plans, schedule } = scheduleState(state);
    expect(schedule.unscheduled).toHaveLength(plans[0].structure.matches.length);
    expect(schedule.items).toHaveLength(plans[1].structure.matches.length);
    expect(validateSchedule(venue, plans, schedule).length).toBeGreaterThan(0);
    const report = smartCheck(state);
    expect(report.fits).toBe(false);
    const fix = report.suggestions.find((s) => s.fits);
    expect(fix).toBeTruthy();
    expect(scheduleState(fix!.apply(state)).schedule.unscheduled).toEqual([]);
  });

  it('gestaffelt: das zweite Turnier beginnt nach dem ersten', () => {
    const state = preset('basket2');
    const st = { ...state, plan: { ...state.plan, mode: 'staggered' as const } };
    const { plans, schedule } = scheduleState(st);
    expect(schedule.windows[plans[1].cfg.id].start).toBeGreaterThanOrEqual(schedule.windows[plans[0].cfg.id].end);
    expect(scheduleState(state).schedule.endOfPlay).toBeLessThan(schedule.endOfPlay);
  });
});

describe('Optimierung', () => {
  it('ist deterministisch und nie schlechter als der Ausgangsplan', () => {
    PRESETS.forEach((p) => {
      const state = p.build();
      const a = optimizePlan(state, 60);
      const b = optimizePlan(state, 60);
      expect(a.plan).toEqual(b.plan);
      expect(a.after.items).toEqual(b.after.items);
      expect(a.after.cost).toBeLessThanOrEqual(a.before.cost);
      expect(a.improved).toBe(a.after.cost < a.before.cost - 1e-6);
      const plans = planTournaments(state);
      expect(validateSchedule(state.venue, plans, a.after)).toEqual([]);
      expect(recheck(state.venue, plans, a.after, a.plan)).toEqual([]);
    });
  });

  it('smartCheck ist deterministisch und schnell genug für die Eingabe', () => {
    const venue: Venue = { ...defaultVenue(), courts: 2, courtNames: courtNames(2) };
    const tournaments = [
      newTournament('handball', 'U14', 'm', 8),
      newTournament('basketball', 'U15', 'w', 8),
      newTournament('fussball', 'U15', 'm', 8),
      newTournament('volleyball', 'U16', 'w', 8),
    ];
    const state: AppState = { v: 1, step: 0, venue, tournaments, results: {}, manual: {}, plan: { ...DEFAULT_PLAN }, pdf: { ...DEFAULT_PDF } };
    smartCheck(state); // aufwärmen
    const t0 = performance.now();
    const a = smartCheck(state);
    const ms = performance.now() - t0;
    const b = smartCheck(state);
    expect(a.findings).toEqual(b.findings);
    expect(a.suggestions.map((s) => [s.id, s.title, s.effect, s.fits, s.saves])).toEqual(b.suggestions.map((s) => [s.id, s.title, s.effect, s.fits, s.saves]));
    // 64 Spiele auf zwei Feldern sprengen jeden Tag: Der Check sagt das und rechnet trotzdem Entlastung vor.
    expect(a.fits).toBe(false);
    expect(a.findings.some((f) => f.id === 'capacity')).toBe(true);
    expect(a.suggestions.length).toBeGreaterThan(0);
    expect(a.suggestions.length).toBeLessThanOrEqual(8);
    console.log(`smartCheck 4 x 8 Teams: ${ms.toFixed(1)} ms, ${a.suggestions.length} Vorschläge`);
    expect(ms).toBeLessThan(150);
  });

  it('jeder Vorschlag hält, was er verspricht (Zufallskonfigurationen)', () => {
    const r = rng(1809);
    const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)];
    let checked = 0;
    let withFix = 0;
    let over = 0;
    for (let i = 0; i < 60; i++) {
      const courts = 1 + Math.floor(r() * 3);
      const venue: Venue = { ...defaultVenue(), courts, courtNames: courtNames(courts), end: pick(['13:00', '14:30', '16:00']), reserveMin: pick([0, 0, 10]) };
      const tournaments = Array.from({ length: 1 + Math.floor(r() * 3) }, () => {
        const n = 3 + Math.floor(r() * 6);
        return newTournament(pick(SPORT_ORDER), pick(['U14', 'U16']), pick(['m', 'w']), n, {
          format: pick(['auto', 'auto', ...availableFormats(n)] as FormatId[]),
          placement: r() < 0.5,
          overrides: r() < 0.3 ? { courtSpan: Math.min(courts, 2) } : {},
        });
      });
      const state: AppState = {
        v: 1,
        step: 0,
        venue,
        tournaments,
        results: {},
        manual: {},
        plan: { ...DEFAULT_PLAN, mode: r() < 0.25 ? 'staggered' : 'parallel' },
        pdf: { ...DEFAULT_PDF },
      };
      const snapshot = JSON.stringify(state);
      const base = scheduleState(state).schedule;
      const report = smartCheck(state);
      expect(report.fits).toBe(base.overrun === 0);
      expect(report.suggestions.length).toBeLessThanOrEqual(8);
      if (base.overrun > 0) {
        over += 1;
        if (report.suggestions.some((s) => s.fits)) withFix += 1;
      }
      report.suggestions.forEach((sug) => {
        const next = sug.apply(state);
        const { plans, schedule } = scheduleState(next);
        expect(schedule.overrun === 0 && schedule.unscheduled.length === 0, `${sug.id}: ${sug.title}`).toBe(sug.fits);
        expect(validateSchedule(next.venue, plans, schedule)).toEqual([]);
        if (base.overrun > 0) expect(schedule.overrun, sug.title).toBeLessThan(base.overrun);
        expect(sug.title.length).toBeGreaterThan(5);
        expect(/!/.test(sug.title + sug.detail + sug.effect)).toBe(false);
        checked += 1;
      });
      // apply ist rein
      expect(JSON.stringify(state)).toBe(snapshot);
    }
    expect(over).toBeGreaterThan(10);
    expect(checked).toBeGreaterThan(40);
    // Viele Zufallstage sind hoffnungslos überbucht; die Mehrheit der zu langen Pläne bekommt trotzdem einen Ausweg
    expect(withFix / over).toBeGreaterThan(0.5);
  });

  it('gekürzte Werte: Vorschlag, die Standardwerte wiederherzustellen, wenn die Zeit reicht', () => {
    const state = preset('basket2');
    const cut = { ...state, tournaments: state.tournaments.map((t) => ({ ...t, overrides: { periodMin: 6, koPeriodMin: 6 } })) };
    const r = smartCheck(cut);
    expect(r.fits).toBe(true);
    const restore = r.suggestions.find((s) => s.id.startsWith('restore:'));
    expect(restore).toBeTruthy();
    const after = restore!.apply(cut);
    expect(scheduleState(after).schedule.overrun).toBe(0);
    expect(after.tournaments.some((t) => t.overrides.periodMin === undefined)).toBe(true);
  });
});

describe('Ergebnis-Simulation', () => {
  it('füllt jedes Spiel regelkonform; jedes Turnier ist vollständig auflösbar', () => {
    const states: AppState[] = PRESETS.map((p) => p.build());
    // dazu alle Sportarten mit Staffeln und Platzierungsspielen
    SPORT_ORDER.forEach((sport) => {
      const base = preset('basket2');
      states.push({ ...base, tournaments: [newTournament(sport, 'U14', 'm', 7, { placement: true }), newTournament(sport, 'U14', 'w', 5, { format: 'groups_cross' })] });
    });
    states.forEach((state) => {
      [1, 2, 3, 99].forEach((seed) => {
        const results = simulateResults(state, seed);
        expect(simulateResults(state, seed)).toEqual(results);
        planTournaments(state).forEach((tp) => {
          const sc = coreScoring(tp.rules);
          tp.structure.matches.forEach((m) => {
            const raw = results[m.id];
            expect(raw, m.id).toBeTruthy();
            expect(jtNorm(sc, raw, m.phase === 'ko'), `${tp.label} ${m.id} ${JSON.stringify(raw)}`).not.toBeNull();
          });
          const res = resolvePlan(tp, results, null);
          expect(res.done.every(Boolean)).toBe(true);
          const tied = res.tables.some((rows) => rows.some((row) => row.tied));
          if (!tied) {
            expect(res.played).toBe(res.total);
            expect(res.places.every((p) => p.t >= 0)).toBe(true);
            expect(new Set(res.places.map((p) => p.t)).size).toBe(tp.cfg.teams.length);
          }
        });
      });
    });
  });

  it('Volleyball-Sätze enden mit zwei Punkten Abstand', () => {
    const state = preset('volley4');
    const results = simulateResults(state, 7);
    planTournaments(state).forEach((tp) => {
      tp.structure.matches.forEach((m) => {
        const raw = results[m.id];
        for (let i = 0; i + 1 < raw.length; i += 2) {
          const x = raw[i];
          const y = raw[i + 1];
          if (x == null || y == null) continue;
          const target = i === 4 ? 15 : 25;
          expect(Math.max(x, y)).toBeGreaterThanOrEqual(target);
          expect(Math.abs(x - y)).toBeGreaterThanOrEqual(2);
          if (Math.max(x, y) > target) expect(Math.abs(x - y)).toBe(2);
        }
      });
    });
  });
});

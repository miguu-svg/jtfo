/**
 * Mehr-Turnier-Belegung einer Halle.
 *
 * Verfahren: Listenplanung. In jedem Schritt wird für jedes startbereite Spiel der früheste
 * mögliche Beginn auf einem erlaubten Feld berechnet; das früheste Spiel wird gesetzt.
 * Liegen mehrere Spiele (fast) gleich früh, entscheidet eine Priorität aus Wartezeit der
 * Teams, Rundentreue und Abwechslung der Turniere. Dadurch greifen die Turniere ineinander,
 * ohne dass ein Feld oder eine Mannschaft doppelt belegt wird.
 *
 * Harte Bedingungen (siehe validateSchedule):
 *   - ein Feld ist bis zum Ende der Wechselzeit belegt, ein Spiel belegt `span` Nachbarfelder
 *   - Mindestpause je Mannschaft zwischen Spielende und nächstem Spielbeginn
 *   - Runde r+1 einer Staffel beginnt nicht vor Runde r
 *   - Finalrundenspiele beginnen erst nach ihren Vorgängern plus Mindestpause
 *   - das Finale ist das letzte Spiel seines Turniers
 */
import type { AppState, MatchDef, PlanOptions, ScheduleItem, ScheduleResult, TeamStat, TournamentPlan, Venue } from './types';
import { planTournaments } from './plan';
import { matchMinutes } from './rules';
import { rng, toMin } from './time';

export interface DayFrame {
  hallStart: number;
  firstStart: number;
  latestEnd: number;
  ceremonyStart: number;
  hallEnd: number;
}

const nn = (v: number | undefined | null): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function dayFrame(venue: Venue): DayFrame {
  const hallStart = toMin(venue.start);
  const hallEnd = toMin(venue.end);
  const firstStart = hallStart + nn(venue.setupMin) + nn(venue.openingMin);
  const ceremonyStart = hallEnd - nn(venue.teardownMin) - nn(venue.ceremonyMin);
  const latestEnd = ceremonyStart - nn(venue.reserveMin);
  return { hallStart, firstStart, latestEnd, ceremonyStart, hallEnd };
}

/** Spielzeit und Feldbelegung eines Spiels in Minuten. */
export function slotMinutes(tp: TournamentPlan, ko: boolean, venue: Venue): { play: number; slot: number } {
  const p = tp.rules.params;
  const play = Math.max(1, Math.round(matchMinutes(p, ko)));
  return { play, slot: play + nn(p.changeoverMin) + nn(venue.bufferMin) };
}

/** Wie viele Nachbarfelder ein Spiel dieses Turniers belegt. */
export function spanOf(tp: TournamentPlan, venue: Venue): number {
  const courts = Math.max(1, Math.floor(nn(venue.courts)));
  return Math.max(1, Math.min(courts, Math.round(nn(tp.rules.params.courtSpan)) || 1));
}

/** Erlaubte Felder eines Turniers (null oder leer = alle). */
export function allowedCourts(tp: TournamentPlan, venue: Venue): number[] {
  const n = Math.max(0, Math.floor(nn(venue.courts)));
  const all = Array.from({ length: n }, (_, i) => i);
  const sel = tp.cfg.courts ? Array.from(new Set(tp.cfg.courts)).filter((c) => Number.isInteger(c) && c >= 0 && c < n) : [];
  return sel.length ? sel.sort((a, b) => a - b) : all;
}

/** Mögliche erste Felder, ab denen `span` erlaubte Nachbarfelder frei wählbar sind. */
function courtWindows(tp: TournamentPlan, venue: Venue): number[] {
  const allowed = new Set(allowedCourts(tp, venue));
  const span = spanOf(tp, venue);
  const n = Math.max(0, Math.floor(nn(venue.courts)));
  const out: number[] = [];
  for (let c = 0; c + span <= n; c++) {
    let ok = true;
    for (let k = 0; k < span; k++) if (!allowed.has(c + k)) ok = false;
    if (ok) out.push(c);
  }
  return out;
}

function tournamentStart(tp: TournamentPlan, frame: DayFrame): number {
  const nb = tp.cfg.notBefore ? toMin(tp.cfg.notBefore) : 0;
  return Math.max(frame.firstStart, nb);
}

interface TInfo {
  tp: TournamentPlan;
  idx: number;
  span: number;
  windows: number[];
  start: number;
  minRest: number;
  g: { play: number; slot: number };
  k: { play: number; slot: number };
  pending: number;
  total: number;
  lastSeq: number;
  maxEnd: number;
  /** [Staffel][Runde] -> noch nicht eingeplante Spiele */
  roundsLeft: number[][];
  /** [Staffel][Runde] -> spätester Beginn der eingeplanten Spiele */
  roundStart: number[][];
  groupRounds: number;
  roundCount: number;
  teamFree: number[];
  teamLast: number[];
}

interface Pending {
  m: MatchDef;
  T: TInfo;
  order: number;
}

export function buildSchedule(venue: Venue, plans: TournamentPlan[], opts: PlanOptions): ScheduleResult {
  const frame = dayFrame(venue);
  const nCourts = Math.max(0, Math.floor(nn(venue.courts)));
  const courtFree: number[] = new Array(nCourts).fill(frame.firstStart);
  const rand = opts.seed > 0 ? rng(opts.seed) : null;
  const lookahead = Math.max(0, nn(opts.lookahead));
  const wRound = Number.isFinite(opts.wRound) ? opts.wRound : 1;
  const wWait = Number.isFinite(opts.wWait) ? opts.wWait : 1;
  const wBalance = Number.isFinite(opts.wBalance) ? opts.wBalance : 1;
  const staggered = opts.mode === 'staggered';
  const nT = Math.max(1, plans.length);

  const items: ScheduleItem[] = [];
  const byId: Record<string, ScheduleItem> = {};
  const unscheduled: string[] = [];
  const dropped = new Set<string>();
  let pending: Pending[] = [];

  const infos: TInfo[] = plans.map((tp, idx) => {
    const matches = tp.structure.matches;
    const nGroups = tp.structure.groups.length;
    const roundsLeft: number[][] = Array.from({ length: nGroups }, () => []);
    let groupRounds = 0;
    let koRounds = 0;
    matches.forEach((m) => {
      if (m.phase === 'group') {
        const row = roundsLeft[m.group] ?? (roundsLeft[m.group] = []);
        while (row.length <= m.round) row.push(0);
        row[m.round] += 1;
        groupRounds = Math.max(groupRounds, m.round + 1);
      } else {
        koRounds = Math.max(koRounds, m.round + 1);
      }
    });
    const start = tournamentStart(tp, frame);
    const nTeams = tp.cfg.teams.length;
    return {
      tp,
      idx,
      span: spanOf(tp, venue),
      windows: courtWindows(tp, venue),
      start,
      minRest: nn(tp.rules.params.minRestMin),
      g: slotMinutes(tp, false, venue),
      k: slotMinutes(tp, true, venue),
      pending: 0,
      total: matches.length,
      lastSeq: -nT,
      maxEnd: start,
      roundsLeft,
      roundStart: roundsLeft.map((r) => r.map(() => start)),
      groupRounds,
      roundCount: Math.max(1, groupRounds + koRounds),
      teamFree: new Array(nTeams).fill(start),
      teamLast: new Array(nTeams).fill(-1),
    };
  });

  let order = 0;
  infos.forEach((T) => {
    T.tp.structure.matches.forEach((m) => {
      if (T.windows.length === 0) {
        unscheduled.push(m.id);
        dropped.add(m.id);
      } else {
        pending.push({ m, T, order: order++ });
        T.pending += 1;
      }
    });
  });

  /** Frühester Beginn nach Regeln (ohne Feld) oder null, wenn das Spiel noch nicht an der Reihe ist. */
  const readyAt = (p: Pending): number | null => {
    const { m, T } = p;
    let r = T.start;
    if (staggered) {
      for (let i = 0; i < T.idx; i++) {
        if (infos[i].pending > 0) return null;
        if (infos[i].total > 0 && infos[i].windows.length > 0) r = Math.max(r, infos[i].maxEnd);
      }
    }
    if (m.phase === 'group') {
      const left = T.roundsLeft[m.group];
      if (m.round > 0) {
        for (let q = 0; q < m.round; q++) if (left[q] > 0) return null;
        r = Math.max(r, T.roundStart[m.group][m.round - 1]);
      }
      r = Math.max(r, T.teamFree[m.a as number], T.teamFree[m.b as number]);
    } else {
      for (const dep of m.deps) {
        const it = byId[dep];
        if (!it) {
          if (dropped.has(dep)) continue;
          return null;
        }
        r = Math.max(r, it.end + T.minRest);
      }
      if (m.isFinal) {
        if (T.pending > 1) return null;
        r = Math.max(r, T.maxEnd);
      }
    }
    return r;
  };

  let seq = 0;
  while (pending.length > 0) {
    let best: { p: Pending; start: number; court: number; prio: number } | null = null;
    const cands: { p: Pending; start: number; court: number; ready: number }[] = [];
    let minStart = Infinity;
    for (const p of pending) {
      const ready = readyAt(p);
      if (ready === null) continue;
      let cStart = Infinity;
      let cCourt = -1;
      let cFree = -Infinity;
      for (const c of p.T.windows) {
        let free = courtFree[c];
        for (let k = 1; k < p.T.span; k++) free = Math.max(free, courtFree[c + k]);
        const s = Math.max(ready, free);
        // gleich früh: das Feld nehmen, das am spätesten frei wird (lässt früher freie Felder für andere)
        if (s < cStart || (s === cStart && free > cFree)) {
          cStart = s;
          cCourt = c;
          cFree = free;
        }
      }
      if (cCourt < 0) continue;
      cands.push({ p, start: cStart, court: cCourt, ready });
      if (cStart < minStart) minStart = cStart;
    }
    if (cands.length === 0) {
      // Sicherheitsnetz: nichts ist startbereit (sollte nicht vorkommen)
      pending.forEach((p) => {
        unscheduled.push(p.m.id);
        dropped.add(p.m.id);
        p.T.pending -= 1;
      });
      pending = [];
      break;
    }

    for (const c of cands) {
      if (c.start > minStart + lookahead) continue;
      const { m, T } = c.p;
      let wait: number;
      if (m.phase === 'group') {
        const a = m.a as number;
        const b = m.b as number;
        const wa = c.start - (T.teamLast[a] >= 0 ? T.teamLast[a] : T.start);
        const wb = c.start - (T.teamLast[b] >= 0 ? T.teamLast[b] : T.start);
        // die länger wartende Mannschaft zählt stärker: das verkürzt die längsten Pausen
        wait = 0.7 * Math.max(wa, wb) + 0.3 * Math.min(wa, wb);
      } else {
        let depEnd = T.start;
        for (const dep of m.deps) if (byId[dep]) depEnd = Math.max(depEnd, byId[dep].end);
        wait = c.start - depEnd;
      }
      const waitNorm = Math.max(0, Math.min(6, wait / 45));
      const roundIdx = m.phase === 'group' ? m.round : T.groupRounds + m.round;
      const roundNorm = -(roundIdx / T.roundCount);
      const balance = Math.min(1, (seq - T.lastSeq) / nT);
      const early = lookahead > 0 ? -((c.start - minStart) / Math.max(1, lookahead)) * 0.5 : 0;
      const prio = wWait * waitNorm + wRound * roundNorm + wBalance * balance + early + (rand ? rand() * 0.6 : 0);
      if (
        !best ||
        prio > best.prio + 1e-9 ||
        (Math.abs(prio - best.prio) <= 1e-9 &&
          (c.start < best.start || (c.start === best.start && (T.idx < best.p.T.idx || (T.idx === best.p.T.idx && c.p.order < best.p.order)))))
      ) {
        best = { p: c.p, start: c.start, court: c.court, prio };
      }
    }
    if (!best) break;

    const { m, T } = best.p;
    const dur = m.phase === 'ko' ? T.k : T.g;
    const item: ScheduleItem = {
      matchId: m.id,
      tId: m.tId,
      court: best.court,
      span: T.span,
      start: best.start,
      end: best.start + dur.play,
      slotEnd: best.start + dur.slot,
    };
    items.push(item);
    byId[m.id] = item;
    for (let k = 0; k < T.span; k++) courtFree[best.court + k] = item.slotEnd;
    if (m.phase === 'group') {
      const a = m.a as number;
      const b = m.b as number;
      T.teamFree[a] = T.teamFree[b] = item.end + T.minRest;
      T.teamLast[a] = T.teamLast[b] = item.end;
      T.roundsLeft[m.group][m.round] -= 1;
      T.roundStart[m.group][m.round] = Math.max(T.roundStart[m.group][m.round], item.start);
    }
    T.pending -= 1;
    T.lastSeq = seq;
    T.maxEnd = Math.max(T.maxEnd, item.end);
    seq += 1;
    pending = pending.filter((p) => p !== best!.p);
  }

  items.sort((x, y) => x.start - y.start || x.court - y.court);
  return finish(venue, plans, frame, items, byId, unscheduled);
}

function finish(
  venue: Venue,
  plans: TournamentPlan[],
  frame: DayFrame,
  items: ScheduleItem[],
  byId: Record<string, ScheduleItem>,
  unscheduled: string[],
): ScheduleResult {
  const nCourts = Math.max(0, Math.floor(nn(venue.courts)));
  let endOfPlay = frame.firstStart;
  items.forEach((it) => {
    if (it.end > endOfPlay) endOfPlay = it.end;
  });
  const overrun = Math.max(0, endOfPlay - frame.latestEnd);

  const teamStats: TeamStat[] = [];
  const windows: ScheduleResult['windows'] = {};
  let koGap = 0;
  plans.forEach((tp) => {
    const perTeam: ScheduleItem[][] = tp.cfg.teams.map(() => []);
    let wStart = Infinity;
    let wEnd = -Infinity;
    let games = 0;
    let groupEnd = -Infinity;
    let koStart = Infinity;
    tp.structure.matches.forEach((m) => {
      const it = byId[m.id];
      if (!it) return;
      games += 1;
      wStart = Math.min(wStart, it.start);
      wEnd = Math.max(wEnd, it.end);
      if (m.phase === 'group') {
        perTeam[m.a as number]?.push(it);
        perTeam[m.b as number]?.push(it);
        groupEnd = Math.max(groupEnd, it.end);
      } else {
        koStart = Math.min(koStart, it.start);
      }
    });
    if (games > 0) windows[tp.cfg.id] = { start: wStart, end: wEnd, games };
    if (Number.isFinite(groupEnd) && Number.isFinite(koStart)) koGap = Math.max(koGap, koStart - groupEnd);
    perTeam.forEach((list, team) => {
      list.sort((x, y) => x.start - y.start);
      let maxWait = 0;
      let minRest = Infinity;
      let totalWait = 0;
      for (let i = 1; i < list.length; i++) {
        const w = list[i].start - list[i - 1].end;
        maxWait = Math.max(maxWait, w);
        minRest = Math.min(minRest, w);
        totalWait += w;
      }
      teamStats.push({
        tId: tp.cfg.id,
        team,
        games: list.length,
        first: list.length ? list[0].start : 0,
        last: list.length ? list[list.length - 1].end : 0,
        maxWait,
        minRest: Number.isFinite(minRest) ? minRest : 0,
        totalWait,
      });
    });
  });

  const span = Math.max(1, endOfPlay - frame.firstStart);
  const courtLoad: number[] = new Array(nCourts).fill(0);
  items.forEach((it) => {
    const used = Math.max(0, Math.min(it.slotEnd, endOfPlay) - it.start);
    for (let k = 0; k < it.span; k++) if (it.court + k < nCourts) courtLoad[it.court + k] += used;
  });
  for (let c = 0; c < nCourts; c++) courtLoad[c] = Math.max(0, Math.min(1, courtLoad[c] / span));

  let maxWait = koGap;
  let sumWait = 0;
  let nWait = 0;
  teamStats.forEach((s) => {
    maxWait = Math.max(maxWait, s.maxWait);
    if (s.games > 1) {
      sumWait += s.totalWait / (s.games - 1);
      nWait += 1;
    }
  });
  let presence = 0;
  Object.keys(windows).forEach((id) => {
    presence += windows[id].end - windows[id].start;
  });
  const cost =
    unscheduled.length * 1e6 +
    overrun * 1000 +
    (endOfPlay - frame.firstStart) * 10 +
    maxWait * 2 +
    (nWait ? sumWait / nWait : 0) +
    presence * 0.25;

  return { items, byId, unscheduled, firstStart: frame.firstStart, latestEnd: frame.latestEnd, endOfPlay, overrun, teamStats, windows, courtLoad, cost };
}

/**
 * Zeitplan aus fertigen Einträgen neu zusammenfassen: Sortierung, Spielende, Wartezeiten, Auslastung.
 * Für Handänderungen am Plan (siehe schedEdits.ts); die Einträge selbst bleiben, wie sie sind.
 */
export function summarizeSchedule(venue: Venue, plans: TournamentPlan[], items: ScheduleItem[], unscheduled: string[]): ScheduleResult {
  const sorted = items.slice().sort((x, y) => x.start - y.start || x.court - y.court);
  const byId: Record<string, ScheduleItem> = {};
  sorted.forEach((it) => (byId[it.matchId] = it));
  return finish(venue, plans, dayFrame(venue), sorted, byId, unscheduled.slice());
}

export function scheduleState(state: AppState): { plans: TournamentPlan[]; schedule: ScheduleResult } {
  const plans = planTournaments(state);
  return { plans, schedule: buildSchedule(state.venue, plans, state.plan) };
}

/**
 * Prüft einen Plan unabhängig vom Planungsverfahren gegen alle harten Bedingungen.
 * Rückgabe: Verstöße in Klartext, leer = sauber.
 */
export function validateSchedule(venue: Venue, plans: TournamentPlan[], s: ScheduleResult): string[] {
  const out: string[] = [];
  const frame = dayFrame(venue);
  const nCourts = Math.max(0, Math.floor(nn(venue.courts)));
  const courtName = (c: number) => venue.courtNames?.[c] || `Feld ${c + 1}`;
  const label = new Map<string, string>();
  const byId: Record<string, ScheduleItem> = {};
  s.items.forEach((it) => {
    if (byId[it.matchId]) out.push(`Spiel ${it.matchId} ist doppelt eingeplant.`);
    byId[it.matchId] = it;
  });

  if (s.unscheduled.length > 0) {
    out.push(`${s.unscheduled.length} ${s.unscheduled.length === 1 ? 'Spiel konnte' : 'Spiele konnten'} nicht eingeplant werden (kein passendes Feld).`);
  }

  plans.forEach((tp) => {
    const allowed = new Set(allowedCourts(tp, venue));
    const span = spanOf(tp, venue);
    const start = tournamentStart(tp, frame);
    const minRest = nn(tp.rules.params.minRestMin);
    const perTeam: ScheduleItem[][] = tp.cfg.teams.map(() => []);
    const rounds: ScheduleItem[][][] = tp.structure.groups.map(() => []);
    let finalItem: ScheduleItem | null = null;
    let otherEnd = -Infinity;
    const missing = new Set(s.unscheduled);

    tp.structure.matches.forEach((m) => {
      label.set(m.id, `${tp.short} ${m.label}`);
      const it = byId[m.id];
      if (!it) {
        if (!missing.has(m.id)) out.push(`${tp.short}: ${m.label} fehlt im Plan.`);
        return;
      }
      const dur = slotMinutes(tp, m.phase === 'ko', venue);
      if (it.end !== it.start + dur.play || it.slotEnd !== it.start + dur.slot) out.push(`${tp.short}: ${m.label} hat eine falsche Dauer.`);
      if (it.span !== span) out.push(`${tp.short}: ${m.label} belegt ${it.span} statt ${span} Felder.`);
      for (let k = 0; k < it.span; k++) {
        const c = it.court + k;
        if (c < 0 || c >= nCourts) out.push(`${tp.short}: ${m.label} liegt auf einem Feld, das es nicht gibt.`);
        else if (!allowed.has(c)) out.push(`${tp.short}: ${m.label} liegt auf ${courtName(c)}, das für dieses Turnier nicht freigegeben ist.`);
      }
      if (it.start < start) out.push(`${tp.short}: ${m.label} beginnt vor dem frühesten Spielbeginn.`);
      if (m.phase === 'group') {
        perTeam[m.a as number]?.push(it);
        perTeam[m.b as number]?.push(it);
        const perRound = rounds[m.group] ?? (rounds[m.group] = []);
        (perRound[m.round] ?? (perRound[m.round] = [])).push(it);
      } else {
        m.deps.forEach((dep) => {
          const d = byId[dep];
          if (!d) {
            if (!missing.has(dep)) out.push(`${tp.short}: ${m.label} ist eingeplant, obwohl ein Vorgängerspiel fehlt.`);
          } else if (it.start < d.end + minRest) {
            out.push(`${tp.short}: ${m.label} beginnt, bevor die Vorgängerspiele samt Mindestpause beendet sind.`);
          }
        });
      }
      if (m.isFinal) finalItem = it;
      else otherEnd = Math.max(otherEnd, it.end);
    });

    const fin = finalItem as ScheduleItem | null;
    if (fin && fin.start < otherEnd) out.push(`${tp.short}: Das Finale ist nicht das letzte Spiel des Turniers.`);

    perTeam.forEach((list, team) => {
      list.sort((x, y) => x.start - y.start);
      for (let i = 1; i < list.length; i++) {
        const gap = list[i].start - list[i - 1].end;
        const name = (tp.cfg.teams[team] ?? '').trim() || `Team ${team + 1}`;
        if (gap < 0) out.push(`${tp.short}: ${name} ist doppelt belegt.`);
        else if (gap < minRest) out.push(`${tp.short}: ${name} hat nur ${gap} min Pause (Mindestpause ${minRest} min).`);
      }
    });

    rounds.forEach((perRound, g) => {
      let prevMax = -Infinity;
      for (let r = 0; r < perRound.length; r++) {
        const list = perRound[r];
        if (!list || list.length === 0) continue;
        const starts = list.map((x) => x.start);
        if (Math.min(...starts) < prevMax) out.push(`${tp.short}: ${tp.structure.groupNames[g]} beginnt Runde ${r + 1} vor der vorherigen Runde.`);
        prevMax = Math.max(prevMax, ...starts);
      }
    });
  });

  // Felder: keine Überschneidung
  const perCourt: ScheduleItem[][] = Array.from({ length: nCourts }, () => []);
  s.items.forEach((it) => {
    for (let k = 0; k < it.span; k++) if (perCourt[it.court + k]) perCourt[it.court + k].push(it);
  });
  perCourt.forEach((list, c) => {
    list.sort((x, y) => x.start - y.start);
    for (let i = 1; i < list.length; i++) {
      if (list[i].start < list[i - 1].slotEnd) {
        out.push(`${courtName(c)} ist doppelt belegt: ${label.get(list[i - 1].matchId) ?? list[i - 1].matchId} und ${label.get(list[i].matchId) ?? list[i].matchId}.`);
      }
    }
  });

  return out;
}

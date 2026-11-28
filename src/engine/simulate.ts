/**
 * Ergebnis-Simulation: füllt alle Spiele mit plausiblen, regelkonformen Zufallsergebnissen.
 * Dient zum Ausprobieren von Tabellen, Finalrunde und PDF – nicht zur Prognose.
 *
 * Jede Mannschaft bekommt eine zufällige Spielstärke; die Finalrunde wird der Reihe nach
 * aufgelöst, damit die Paarungen zu den simulierten Tabellen passen.
 */
import type { AppState, MatchDef, RawResult, TournamentPlan } from './types';
import { planTournaments, resolvePlan, resultSlots } from './plan';
import { SPORTS } from './rules';
import { rng } from './time';

type Rand = () => number;

const int = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Wahrscheinlichkeit, dass A einen Ballwechsel / ein Einzelspiel gewinnt. */
function edge(sa: number, sb: number): number {
  return clamp(0.5 + (sa - sb) * 0.6, 0.12, 0.88);
}

/** Tore, Körbe oder kleine Punkte einer Mannschaft. */
function goalsFor(tp: TournamentPlan, ko: boolean, own: number, opp: number, r: Rand): number {
  const p = tp.rules.params;
  const d = tp.rules.sport.defaults;
  const minutes = Math.max(1, p.periods * (ko ? p.koPeriodMin : p.periodMin));
  const ref = Math.max(1, d.periods * d.periodMin);
  const f = minutes / ref;
  const s = clamp(0.5 + (own - opp) * 0.7, 0.1, 0.95);
  switch (tp.rules.sport.id) {
    case 'basketball':
      return Math.max(2, Math.round((10 + 26 * s) * f + (r() - 0.5) * 8));
    case 'handball':
      return Math.max(1, Math.round((5 + 9 * s) * f + (r() - 0.5) * 4));
    case 'fussball':
      return Math.max(0, Math.round((0.3 + 2.6 * s) * f + (r() - 0.5) * 2.2));
    default:
      return Math.max(0, Math.round((3 + 8 * s) * f + (r() - 0.5) * 4));
  }
}

function simGoals(tp: TournamentPlan, m: MatchDef, sa: number, sb: number, r: Rand): RawResult {
  const ko = m.phase === 'ko';
  const p = tp.rules.params;
  let a: number;
  let b: number;
  if (tp.rules.sport.id === 'zweifelderball') {
    // Sieger behält Punkte im Feld (10 Spielerinnen und Spieler, die Strohpuppe zählt doppelt); der Verlierer ist abgeworfen.
    const aWins = r() < edge(sa, sb);
    const left = int(r, 1, 8);
    if (r() < 0.25) {
      // Zeitlimit: beide Mannschaften haben noch Punkte
      const other = clamp(left - int(r, 0, 3), 0, left);
      a = aWins ? left : other;
      b = aWins ? other : left;
    } else {
      a = aWins ? left : 0;
      b = aWins ? 0 : left;
    }
  } else {
    a = goalsFor(tp, ko, sa, sb, r);
    b = goalsFor(tp, ko, sb, sa, r);
  }
  // Ohne Unentschieden (z. B. Basketball mit Verlängerung) fällt die Entscheidung immer im Spiel selbst
  if (a === b && !p.allowDraw) {
    if (r() < edge(sa, sb)) a += int(r, 1, 3);
    else b += int(r, 1, 3);
  }
  if (!ko) return [a, b];
  if (a !== b) return [a, b, null, null];
  // Entscheidungsschießen / Siebenmeterwerfen
  const base = int(r, 2, 4);
  return r() < edge(sa, sb) ? [a, b, base + 1, base] : [a, b, base, base + 1];
}

/** Ein Satz bis `target` mit zwei Punkten Abstand. Rückgabe [Punkte A, Punkte B]. */
function simSet(target: number, aWins: boolean, closeness: number, r: Rand): [number, number] {
  let win = target;
  let lose: number;
  if (r() < 0.12 * (0.5 + closeness)) {
    win = target + int(r, 1, 3);
    lose = win - 2;
  } else {
    const lo = Math.max(0, Math.round(target * (0.3 + 0.35 * closeness)));
    lose = int(r, Math.min(lo, target - 2), target - 2);
  }
  return aWins ? [win, lose] : [lose, win];
}

function simSets(tp: TournamentPlan, m: MatchDef, sa: number, sb: number, r: Rand): RawResult {
  const p = tp.rules.params;
  const need = Math.max(1, p.setsToWin);
  const max = need * 2 - 1;
  const raw: RawResult = new Array(max * 2).fill(null);
  const pa = edge(sa, sb);
  const closeness = 1 - Math.min(1, Math.abs(sa - sb) * 1.6);
  let wa = 0;
  let wb = 0;
  for (let i = 0; i < max && wa < need && wb < need; i++) {
    const deciding = max > 1 && i === max - 1;
    const target = Math.max(3, deciding ? p.decidingSetPoints || p.setPoints : p.setPoints) || 25;
    const aWins = r() < pa;
    const [x, y] = simSet(target, aWins, closeness, r);
    raw[i * 2] = x;
    raw[i * 2 + 1] = y;
    if (aWins) wa++;
    else wb++;
  }
  return raw;
}

/** Badminton-Begegnung: 7 Spiele über zwei Gewinnsätze, als Summen Spiele / Sätze / Spielpunkte. */
function simAgg(tp: TournamentPlan, m: MatchDef, sa: number, sb: number, r: Rand): RawResult {
  const p = tp.rules.params;
  const ko = m.phase === 'ko';
  const need = Math.max(1, p.setsToWin);
  const max = need * 2 - 1;
  const base = SPORTS[tp.rules.sport.id].defaults.setPoints || 15;
  // Vorrunde: Kurzsätze; Finalrunde: bis 21, sofern nichts anderes eingestellt ist
  const target = Math.max(5, ko && p.setPoints === base && base === 15 ? 21 : p.setPoints || 15);
  const pa = edge(sa, sb);
  const closeness = 1 - Math.min(1, Math.abs(sa - sb) * 1.6);
  let games: [number, number] = [0, 0];
  let sets: [number, number] = [0, 0];
  let pts: [number, number] = [0, 0];
  const playAll = () => {
    games = [0, 0];
    sets = [0, 0];
    pts = [0, 0];
    for (let g = 0; g < 7; g++) {
      let wa = 0;
      let wb = 0;
      for (let i = 0; i < max && wa < need && wb < need; i++) {
        const aWins = r() < pa;
        const [x, y] = simSet(target, aWins, closeness, r);
        pts[0] += x;
        pts[1] += y;
        if (aWins) wa++;
        else wb++;
      }
      sets[0] += wa;
      sets[1] += wb;
      if (wa > wb) games[0]++;
      else games[1]++;
    }
  };
  playAll();
  return [games[0], games[1], sets[0], sets[1], pts[0], pts[1]];
}

function simMatch(tp: TournamentPlan, m: MatchDef, sa: number, sb: number, r: Rand): RawResult {
  const t = tp.rules.sport.scoring;
  const raw = t === 'sets' ? simSets(tp, m, sa, sb, r) : t === 'agg' ? simAgg(tp, m, sa, sb, r) : simGoals(tp, m, sa, sb, r);
  const slots = resultSlots(tp, m.phase === 'ko');
  while (raw.length < slots) raw.push(null);
  return raw;
}

function hasOpenTie(tp: TournamentPlan, results: Record<string, RawResult>): boolean {
  const res = resolvePlan(tp, results, null);
  return res.tables.some((rows, g) => res.done[g] && rows.some((row) => row.tied));
}

export function simulateResults(state: AppState, seed = 1): Record<string, RawResult> {
  const out: Record<string, RawResult> = {};
  const plans = planTournaments(state);
  plans.forEach((tp, ti) => {
    const group = tp.structure.matches.filter((m) => m.phase === 'group');
    const kos = tp.structure.matches.filter((m) => m.phase === 'ko');
    let local: Record<string, RawResult> = {};
    let strength: number[] = [];
    // Vorrunde: bei unentscheidbarem Gleichstand neu würfeln, damit die Finalrunde besetzt werden kann
    for (let attempt = 0; attempt < 25; attempt++) {
      const r = rng(((seed >>> 0) * 7919 + (ti + 1) * 104729 + attempt * 15485863) >>> 0);
      strength = tp.cfg.teams.map(() => 0.3 + r() * 0.7);
      local = {};
      group.forEach((m) => {
        local[m.id] = simMatch(tp, m, strength[m.a as number], strength[m.b as number], r);
      });
      if (!hasOpenTie(tp, local)) break;
    }
    const r = rng(((seed >>> 0) * 31337 + (ti + 1) * 611953) >>> 0);
    kos.forEach((m) => {
      const res = resolvePlan(tp, local, null);
      const st = res.ko[m.koId as string];
      const sa = st && st.a >= 0 ? strength[st.a] : 0.5 + r() * 0.3;
      const sb = st && st.b >= 0 ? strength[st.b] : 0.5 + r() * 0.3;
      local[m.id] = simMatch(tp, m, sa, sb, r);
    });
    Object.assign(out, local);
  });
  return out;
}

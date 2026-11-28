/**
 * Verbindet Eingaben, Regelmodule, Turnierstruktur und Wertungs-Kern.
 */
import type { AppState, MatchDef, RawResult, TournamentCfg, TournamentPlan } from './types';
import type { CoreTournament, Resolved } from './core/standings-core';
import { jtNorm, jtRefLabel, jtResolve } from './core/standings-core.js';
import { buildStructure } from './formats';
import { GENDER_LABEL, GENDER_SHORT, coreScoring, rulesFor } from './rules';

export function planTournament(cfg: TournamentCfg, index: number): TournamentPlan {
  const rules = rulesFor(cfg);
  const structure = buildStructure(cfg.id, cfg.teams.length, cfg.format, cfg.place3, cfg.placement);
  const cls = cfg.classId.trim() || 'offen';
  return {
    cfg,
    index,
    rules,
    structure,
    label: `${rules.sport.name} ${cls} ${GENDER_LABEL[cfg.gender]}`,
    short: `${cls} ${GENDER_SHORT[cfg.gender]}`,
  };
}

const SPORT_ABBR: Record<string, string> = { badminton: 'BM', basketball: 'BB', handball: 'HB', zweifelderball: 'ZFB', fussball: 'FB', volleyball: 'VB' };

/**
 * Alle Turniere des Tages. Kurzbezeichnungen müssen eindeutig sein: Laufen mehrere Sportarten,
 * steht das Sportkürzel davor ("ZFB U14 mix"); gleiche Klasse doppelt bekommt eine Nummer.
 */
export function planTournaments(state: Pick<AppState, 'tournaments'>): TournamentPlan[] {
  const plans = state.tournaments.map((cfg, i) => planTournament(cfg, i));
  const sports = new Set(plans.map((p) => p.cfg.sport));
  if (sports.size > 1) plans.forEach((p) => (p.short = `${SPORT_ABBR[p.cfg.sport]} ${p.short}`));
  const seen = new Map<string, number>();
  plans.forEach((p) => seen.set(p.short, (seen.get(p.short) ?? 0) + 1));
  const count = new Map<string, number>();
  plans.forEach((p) => {
    if ((seen.get(p.short) ?? 0) < 2) return;
    const n = (count.get(p.short) ?? 0) + 1;
    count.set(p.short, n);
    p.label = `${p.label} (${n})`;
    p.short = `${p.short} (${n})`;
  });
  return plans;
}

export function teamName(tp: TournamentPlan, i: number): string {
  const n = (tp.cfg.teams[i] ?? '').trim();
  return n || `Team ${i + 1}`;
}

/** Kompakte Turnierbeschreibung für den Kern. key bestimmt, unter welchem Schlüssel ein Ergebnis liegt. */
export function toCore(tp: TournamentPlan, key: (m: MatchDef) => string = (m) => m.id): CoreTournament {
  const s = tp.structure;
  return {
    sc: coreScoring(tp.rules),
    tn: tp.cfg.teams.map((_, i) => teamName(tp, i)),
    gn: s.groupNames,
    groups: s.groups,
    gm: s.matches.filter((m) => m.phase === 'group').map((m) => ({ k: key(m), g: m.group, a: m.a as number, b: m.b as number })),
    ko: s.matches
      .filter((m) => m.phase === 'ko')
      .map((m) => ({ id: m.koId as string, k: key(m), n: m.label, a: m.refA as string, b: m.refB as string })),
    places: s.places.map((p) => ({ p: p.place, ref: p.ref })),
  };
}

export function resolvePlan(tp: TournamentPlan, results: Record<string, RawResult>, manual?: Record<number, number> | null): Resolved {
  return jtResolve(toCore(tp), (k) => results[k], manual ?? null);
}

export interface Pairing {
  a: string;
  b: string;
  /** Teamindex oder -1, solange offen. */
  ai: number;
  bi: number;
}

/** Namen der beiden Gegner eines Spiels; offene Finalrundenplätze als Platzhalter ("1. Staffel A"). */
export function pairing(tp: TournamentPlan, m: MatchDef, res?: Resolved | null): Pairing {
  if (m.phase === 'group') {
    return { a: teamName(tp, m.a as number), b: teamName(tp, m.b as number), ai: m.a as number, bi: m.b as number };
  }
  const core = toCore(tp);
  const st = res?.ko[m.koId as string];
  const ai = st ? st.a : -1;
  const bi = st ? st.b : -1;
  return {
    a: ai >= 0 ? teamName(tp, ai) : jtRefLabel(core, m.refA as string),
    b: bi >= 0 ? teamName(tp, bi) : jtRefLabel(core, m.refB as string),
    ai,
    bi,
  };
}

/** Wie viele Zahlenfelder ein Ergebnis dieser Sportart hat. */
export function resultSlots(tp: TournamentPlan, ko: boolean): number {
  const t = tp.rules.sport.scoring;
  if (t === 'sets') return (Math.max(1, tp.rules.params.setsToWin) * 2 - 1) * 2;
  if (t === 'agg') return 6;
  return ko ? 4 : 2;
}

export type ResultState = 'empty' | 'partial' | 'valid' | 'invalid';

/** Zustand einer Ergebniseingabe – für Hinweise in der Oberfläche. */
export function resultState(tp: TournamentPlan, m: MatchDef, raw: RawResult | undefined): ResultState {
  const filled = (raw ?? []).filter((v) => v !== null && v !== undefined).length;
  if (filled === 0) return 'empty';
  if (jtNorm(coreScoring(tp.rules), raw, m.phase === 'ko')) return 'valid';
  const t = tp.rules.sport.scoring;
  if (t !== 'sets' && raw && raw[0] != null && raw[1] != null && raw[0] === raw[1]) return 'invalid';
  return 'partial';
}

/** Kurzform eines gültigen Ergebnisses, z. B. "12:9", "2:1 (25:20, 18:25, 15:11)". */
export function resultText(tp: TournamentPlan, m: MatchDef, raw: RawResult | undefined): string {
  if (!raw) return '';
  const sc = coreScoring(tp.rules);
  const n = jtNorm(sc, raw, m.phase === 'ko');
  if (!n) return '';
  if (sc.type === 'sets') {
    const sets: string[] = [];
    for (let i = 0; i + 1 < raw.length; i += 2) if (raw[i] != null && raw[i + 1] != null) sets.push(`${raw[i]}:${raw[i + 1]}`);
    return `${n.lv[0][0]}:${n.lv[0][1]} (${sets.join(', ')})`;
  }
  if (sc.type === 'agg') return `${n.lv[0][0]}:${n.lv[0][1]}`;
  const base = `${raw[0]}:${raw[1]}`;
  return raw[0] === raw[1] && raw[2] != null && raw[3] != null ? `${base} (${raw[2]}:${raw[3]} n. E.)` : base;
}

/** Zwischenstand eines laufenden Spiels als Text, z. B. "12:9" oder "25:20, 13:9" (Sätze). Leer, wenn nichts eingetragen ist. */
export function runningText(tp: TournamentPlan, raw: RawResult | undefined): string {
  if (!raw || !raw.some((v) => v !== null && v !== undefined)) return '';
  const pair = (i: number) => `${raw[i] ?? 0}:${raw[i + 1] ?? 0}`;
  const t = tp.rules.sport.scoring;
  if (t === 'sets') {
    const sets: string[] = [];
    for (let i = 0; i + 1 < raw.length; i += 2) if (raw[i] != null || raw[i + 1] != null) sets.push(pair(i));
    return sets.join(', ');
  }
  if (t === 'agg') return pair(0);
  return raw[2] != null || raw[3] != null ? `${pair(0)} (${pair(2)} n. E.)` : pair(0);
}

export type { Resolved, TableRow, CoreTournament } from './core/standings-core';

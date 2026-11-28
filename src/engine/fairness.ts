/**
 * Fair-Play-Wertung: Die Schiedsrichter vergeben je Spiel und Mannschaft eine Note von 1 (sehr fair)
 * bis 5 (unfair). Gewertet wird der Durchschnitt; bei gleichem Durchschnitt zählt, wer mehr Spiele
 * bewertet bekommen hat, danach die Reihenfolge der Setzliste.
 */
import type { AppState, TournamentPlan } from './types';
import { pairing, type Resolved } from './plan';

export interface FairRow {
  team: number;
  /** Anzahl bewerteter Spiele */
  rated: number;
  sum: number;
  /** Durchschnittsnote, null ohne Bewertung */
  avg: number | null;
  /** Platz in der Fair-Play-Wertung (gleicher Durchschnitt = gleicher Platz), null ohne Bewertung */
  rank: number | null;
}

const isNote = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5;

/** Fair-Play-Tabelle eines Turniers; Spiele ohne feste Paarung zählen nicht. */
export function fairTable(tp: TournamentPlan, fairness: AppState['fairness'], pairingOf: (matchId: string) => [number, number] | null): FairRow[] {
  const rows: FairRow[] = tp.cfg.teams.map((_, team) => ({ team, rated: 0, sum: 0, avg: null, rank: null }));
  tp.structure.matches.forEach((m) => {
    const notes = fairness?.[m.id];
    if (!notes) return;
    const pair = pairingOf(m.id);
    if (!pair) return;
    pair.forEach((team, side) => {
      const v = notes[side];
      if (team < 0 || team >= rows.length || !isNote(v)) return;
      rows[team].rated += 1;
      rows[team].sum += v;
    });
  });
  rows.forEach((r) => {
    r.avg = r.rated ? r.sum / r.rated : null;
  });
  const rated = rows.filter((r) => r.avg !== null).sort((a, b) => (a.avg as number) - (b.avg as number) || b.rated - a.rated || a.team - b.team);
  rated.forEach((r, i) => {
    const prev = rated[i - 1];
    r.rank = prev && prev.avg === r.avg ? prev.rank : i + 1;
  });
  const unrated = rows.filter((r) => r.avg === null);
  return [...rated, ...unrated];
}

/** Fairste Mannschaft(en): alle auf Platz 1; leer ohne Bewertung. */
export function fairest(rows: FairRow[]): FairRow[] {
  return rows.filter((r) => r.rank === 1);
}

/** "1,3" */
export const fmtAvg = (v: number | null): string => (v === null ? '–' : v.toFixed(1).replace('.', ','));

/** Fair-Play-Tabelle mit den Paarungen aus dem aktuellen Stand (auch Finalrunde, sobald sie feststeht). */
export function fairTableFor(tp: TournamentPlan, fairness: AppState['fairness'], res: Resolved | null): FairRow[] {
  const byId = new Map(tp.structure.matches.map((m) => [m.id, m]));
  return fairTable(tp, fairness, (id) => {
    const m = byId.get(id);
    if (!m) return null;
    const p = pairing(tp, m, res);
    return p.ai >= 0 && p.bi >= 0 ? [p.ai, p.bi] : null;
  });
}

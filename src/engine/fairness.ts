/**
 * Fair-Play-Wertung: Die Schiedsrichter vergeben je Spiel und Mannschaft eine Note von 1 (sehr fair)
 * bis 5 (unfair) und können je Spiel eine Fair-Play-Mannschaft wählen.
 * Gewertet wird zuerst, wie oft eine Mannschaft als Fair-Play-Mannschaft gewählt wurde, dann der
 * Notendurchschnitt; danach zählt, wer mehr Spiele bewertet bekommen hat, zuletzt die Setzliste.
 */
import type { AppState, TournamentPlan } from './types';
import { pairing, type Resolved } from './plan';

export interface FairRow {
  team: number;
  /** Anzahl bewerteter Spiele */
  rated: number;
  sum: number;
  /** Wie oft als Fair-Play-Mannschaft eines Spiels gewählt */
  picks: number;
  /** Durchschnittsnote, null ohne Note */
  avg: number | null;
  /** Platz in der Fair-Play-Wertung (gleicher Durchschnitt = gleicher Platz), null ohne Bewertung */
  rank: number | null;
}

const isNote = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5;

/** Fair-Play-Tabelle eines Turniers; Spiele ohne feste Paarung zählen nicht. */
export function fairTable(
  tp: TournamentPlan,
  fairness: AppState['fairness'],
  pairingOf: (matchId: string) => [number, number] | null,
  fairPick?: AppState['fairPick'],
): FairRow[] {
  const rows: FairRow[] = tp.cfg.teams.map((_, team) => ({ team, rated: 0, sum: 0, picks: 0, avg: null, rank: null }));
  tp.structure.matches.forEach((m) => {
    const notes = fairness?.[m.id];
    const pick = fairPick?.[m.id];
    if (!notes && pick === undefined) return;
    const pair = pairingOf(m.id);
    if (!pair) return;
    pair.forEach((team, side) => {
      if (team < 0 || team >= rows.length) return;
      if (pick === side) rows[team].picks += 1;
      const v = notes?.[side];
      if (!isNote(v)) return;
      rows[team].rated += 1;
      rows[team].sum += v;
    });
  });
  rows.forEach((r) => {
    r.avg = r.rated ? r.sum / r.rated : null;
  });
  const scored = (r: FairRow) => r.avg !== null || r.picks > 0;
  const avgOf = (r: FairRow) => (r.avg === null ? 99 : r.avg);
  const rated = rows.filter(scored).sort((a, b) => b.picks - a.picks || avgOf(a) - avgOf(b) || b.rated - a.rated || a.team - b.team);
  rated.forEach((r, i) => {
    const prev = rated[i - 1];
    r.rank = prev && prev.picks === r.picks && prev.avg === r.avg ? prev.rank : i + 1;
  });
  const unrated = rows.filter((r) => !scored(r));
  return [...rated, ...unrated];
}

/** Fairste Mannschaft(en): alle auf Platz 1; leer ohne Bewertung. */
export function fairest(rows: FairRow[]): FairRow[] {
  return rows.filter((r) => r.rank === 1);
}

/** "1,3" */
export const fmtAvg = (v: number | null): string => (v === null ? '–' : v.toFixed(1).replace('.', ','));

/** Fair-Play-Tabelle mit den Paarungen aus dem aktuellen Stand (auch Finalrunde, sobald sie feststeht). */
export function fairTableFor(tp: TournamentPlan, fairness: AppState['fairness'], res: Resolved | null, fairPick?: AppState['fairPick']): FairRow[] {
  const byId = new Map(tp.structure.matches.map((m) => [m.id, m]));
  return fairTable(tp, fairness, (id) => {
    const m = byId.get(id);
    if (!m) return null;
    const p = pairing(tp, m, res);
    return p.ai >= 0 && p.bi >= 0 ? [p.ai, p.bi] : null;
  }, fairPick);
}

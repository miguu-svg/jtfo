/** Aufbereitung des Zeitplans für Oberfläche und Listen: nummerierte Spiele mit Paarung und Feld. */
import type { MatchDef, ScheduleItem, ScheduleResult, TournamentPlan, Venue } from './types';
import type { Pairing, Resolved } from './plan';
import { pairing } from './plan';

export interface PlanRow {
  /** Spielnummer (1-basiert): zeitliche Reihenfolge im errechneten Plan; bleibt bei Handänderungen gleich. */
  nr: number;
  item: ScheduleItem;
  m: MatchDef;
  tp: TournamentPlan;
  pair: Pairing;
  courtLabel: string;
}

export function courtLabel(venue: Venue, court: number, span: number): string {
  const name = (c: number) => venue.courtNames[c] ?? `Feld ${c + 1}`;
  return span > 1 ? `${name(court)} bis ${name(court + span - 1)}` : name(court);
}

export function planRows(venue: Venue, plans: TournamentPlan[], schedule: ScheduleResult, resolved?: Resolved[]): PlanRow[] {
  const byT = new Map(plans.map((tp) => [tp.cfg.id, tp]));
  const matchById = new Map<string, MatchDef>();
  plans.forEach((tp) => tp.structure.matches.forEach((m) => matchById.set(m.id, m)));
  const items = schedule.items.slice().sort((a, b) => a.start - b.start || a.court - b.court);
  const rows: PlanRow[] = [];
  items.forEach((item) => {
    const tp = byT.get(item.tId);
    const m = matchById.get(item.matchId);
    if (!tp || !m) return;
    // Nach Handänderungen behält jedes Spiel die Nummer aus dem errechneten Plan (wie auf Karten und Aushängen).
    const nr = schedule.nr?.[item.matchId] ?? rows.length + 1;
    rows.push({ nr, item, m, tp, pair: pairing(tp, m, resolved?.[tp.index] ?? null), courtLabel: courtLabel(venue, item.court, item.span) });
  });
  return rows;
}

const SCHOOL_WORDS: [RegExp, string][] = [
  [/Oberstufenzentrum/gi, 'OSZ'],
  [/Gesamtschule/gi, 'GeS'],
  [/Grundschule/gi, 'GS'],
  [/Gymnasium/gi, 'Gym.'],
  [/Oberschule/gi, 'OS'],
  [/Förderschule/gi, 'FöS'],
  [/Realschule/gi, 'RS'],
  [/Sekundarschule/gi, 'SekS'],
  [/Staffel /g, 'St. '],
  [/Halbfinale /g, 'HF '],
  [/Verlierer /g, 'Verl. '],
];

/** Kurzform eines Mannschaftsnamens für enge Stellen: gängige Schulkürzel statt abgeschnittener Wörter. */
export function shortTeam(name: string): string {
  let s = name;
  SCHOOL_WORDS.forEach(([re, rep]) => {
    s = s.replace(re, rep);
  });
  return s.replace(/\s+/g, ' ').trim();
}

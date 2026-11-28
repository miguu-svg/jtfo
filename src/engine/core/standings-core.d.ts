import type { RawResult, ScoringType, TiebreakKey } from '../types';

/** Wertungskonfiguration, wie sie der ES5-Kern erwartet. */
export interface CoreScoring {
  type: ScoringType;
  win: number;
  draw: number;
  loss: number;
  allowDraw: boolean;
  setsToWin: number;
  /** Punkte als Verhältnis ausgeben ("4:2"). */
  ratio: boolean;
  tb: TiebreakKey[];
}

export interface CoreGroupMatch { k: string; g: number; a: number; b: number }
export interface CoreKoMatch { id: string; k: string; n: string; a: string; b: string }
export interface CorePlace { p: number; ref: string }

/** Kompakte Turnierbeschreibung für den Kern (auch im PDF eingebettet). */
export interface CoreTournament {
  sc: CoreScoring;
  tn: string[];
  gn: string[];
  groups: number[][];
  gm: CoreGroupMatch[];
  ko: CoreKoMatch[];
  places: CorePlace[];
  /** Anzahl Eingabefelder je Spiel (nur PDF). */
  nf?: number;
}

export interface NormResult { lv: [number, number][]; out: 1 | 0 | -1 }
export interface PlayedMatch { a: number; b: number; lv: [number, number][]; out: number }

export interface TableRow {
  t: number;
  sp: number;
  w: number;
  d: number;
  l: number;
  pts: number;
  pa: number;
  f: number[];
  a: number[];
  rank: number;
  tied: boolean;
  dec: number;
}

export interface KoState { a: number; b: number; w: number; l: number }

export interface Resolved {
  tables: TableRow[][];
  done: boolean[];
  ko: Record<string, KoState>;
  places: { p: number; t: number }[];
  played: number;
  total: number;
}

export function jtNum(v: unknown): number | null;
export function jtSign(x: number): number;
export function jtLevels(sc: CoreScoring): number;
export function jtNorm(sc: CoreScoring, raw: RawResult | undefined | null, ko: boolean): NormResult | null;
export function jtStats(sc: CoreScoring, teams: number[], played: PlayedMatch[]): Record<number, TableRow>;
export function jtCrit(key: string, s: TableRow, h: TableRow, man: number): number;
export function jtRank(sc: CoreScoring, teams: number[], played: PlayedMatch[], manual?: Record<number, number> | null): TableRow[];
export function jtResolve(T: CoreTournament, getRaw: (k: string) => RawResult | undefined | null, manual?: Record<number, number> | null): Resolved;
export function jtRef(res: Resolved, r: string): number;
export function jtRefLabel(T: CoreTournament, r: string): string;
export function jtSigned(n: number): string;
export function jtCells(T: CoreTournament, res: Resolved, prefix: string): Record<string, string>;

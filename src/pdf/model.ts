/**
 * Bereitet die Eingaben für das Zeichnen auf: Spielnummern, Spielschlüssel, Kern-Beschreibung,
 * berechnete Tabellen. Alles, was im PDF als Text erscheint, ist hier bereits WinAnsi-sicher.
 */
import type { MatchDef, PdfOptions, RawResult, ScheduleItem, ScheduleResult, TournamentPlan, Venue } from '../engine/types';
import type { Resolved } from '../engine/core/standings-core';
import { jtCells, jtResolve } from '../engine/core/standings-core.js';
import { toCore } from '../engine/plan';
import { toMin } from '../engine/time';
import type { PdfCoreTournament } from './pdfScript';
import { winAnsi } from './winansi';

export interface PdfInput {
  venue: Venue;
  plans: TournamentPlan[];
  schedule: ScheduleResult;
  /** matchId -> Rohergebnis */
  results: Record<string, RawResult>;
  /** tId -> Teamindex -> Rang aus Entscheidungsschießen/Los */
  manual: Record<string, Record<number, number>>;
}

/** Ein Zahlenpaar der Ergebniseingabe, z. B. ein Satz. */
export interface PairSpec {
  cap: string;
  /** Index des ersten Werts im Rohergebnis. */
  i: number;
  /** Breite eines Kästchens. */
  w: number;
}

export interface MatchRow {
  /** Laufende Spielnummer in zeitlicher Reihenfolge (1-basiert). */
  nr: number;
  /** Spielschlüssel für Feldnamen, z. B. "m12". */
  mk: string;
  m: MatchDef;
  tp: TournamentPlan;
  ti: number;
  item: ScheduleItem | null;
  pairs: PairSpec[];
  raw: RawResult;
  /** Runde bzw. Staffel in Kurzform. */
  round: string;
}

export interface TourModel {
  tp: TournamentPlan;
  ti: number;
  core: PdfCoreTournament;
  res: Resolved;
  cells: Record<string, string>;
  /** Spiele dieses Turniers in zeitlicher Reihenfolge. */
  rows: MatchRow[];
  manual: Record<number, number>;
  /** Mindestens ein gültiges Ergebnis liegt vor. */
  hasResults: boolean;
}

export interface Prepared {
  rows: MatchRow[];
  tours: TourModel[];
  firstStart: number;
  opening: number;
  ceremony: number;
}

export function resultPairs(tp: TournamentPlan, ko: boolean): PairSpec[] {
  const t = tp.rules.sport.scoring;
  if (t === 'sets') {
    const n = Math.max(1, tp.rules.params.setsToWin) * 2 - 1;
    return Array.from({ length: n }, (_, s) => ({ cap: n > 1 ? `${s + 1}.` : '', i: s * 2, w: 19 }));
  }
  if (t === 'agg') {
    const lv = tp.rules.sport.levels;
    return [
      { cap: lv[0]?.short ?? 'Sp.', i: 0, w: 18 },
      { cap: lv[1]?.short ?? 'Sä.', i: 2, w: 18 },
      { cap: lv[2]?.short ?? 'Pkt.', i: 4, w: 24 },
    ];
  }
  return ko
    ? [
        { cap: '', i: 0, w: 22 },
        { cap: 'n. E.', i: 2, w: 18 },
      ]
    : [{ cap: '', i: 0, w: 22 }];
}

function cleanRaw(raw: RawResult | undefined, slots: number): RawResult {
  const out: RawResult = [];
  for (let i = 0; i < slots; i++) {
    const v = raw ? raw[i] : null;
    out.push(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 999 ? Math.round(v) : null);
  }
  return out;
}

function roundLabel(tp: TournamentPlan, m: MatchDef): string {
  if (m.phase === 'ko') return m.label;
  if (tp.structure.groups.length > 1) return m.label;
  return `Runde ${m.round + 1}`;
}

export function prepare(input: PdfInput, opts: PdfOptions): Prepared {
  const rows: MatchRow[] = [];
  const tours: TourModel[] = [];
  let seq = 0;

  input.plans.forEach((tp, ti) => {
    const mkOf = new Map<string, string>();
    const own: MatchRow[] = [];
    let maxSlots = 2;
    tp.structure.matches.forEach((m) => {
      const mk = `m${seq++}`;
      mkOf.set(m.id, mk);
      const pairs = resultPairs(tp, m.phase === 'ko');
      const slots = pairs.length * 2;
      maxSlots = Math.max(maxSlots, slots);
      own.push({
        nr: 0,
        mk,
        m,
        tp,
        ti,
        item: input.schedule.byId?.[m.id] ?? null,
        pairs,
        raw: cleanRaw(opts.includeResults ? input.results[m.id] : undefined, slots),
        round: roundLabel(tp, m),
      });
    });

    const base = toCore(tp, (m) => mkOf.get(m.id) as string);
    const core: PdfCoreTournament = {
      ...base,
      tn: base.tn.map((n, i) => winAnsi(n) || `Team ${i + 1}`),
      gn: base.gn.map((n) => winAnsi(n)),
      ko: base.ko.map((k) => ({ ...k, n: winAnsi(k.n) })),
      nf: maxSlots,
    };
    const rawByMk: Record<string, RawResult> = {};
    own.forEach((r) => (rawByMk[r.mk] = r.raw));
    const manual: Record<number, number> = {};
    if (opts.includeResults) {
      const src = input.manual[tp.cfg.id] ?? {};
      Object.keys(src).forEach((k) => {
        const v = src[Number(k)];
        if (typeof v === 'number' && v > 0 && v <= 99) manual[Number(k)] = Math.round(v);
      });
    }
    const res = jtResolve(core, (k) => rawByMk[k], manual);
    const cells = jtCells(core, res, `t${ti}_`);
    tours.push({ tp, ti, core, res, cells, rows: own, manual, hasResults: res.played > 0 });
    rows.push(...own);
  });

  // zeitliche Reihenfolge; nicht eingeplante Spiele ans Ende
  const order = (a: MatchRow, b: MatchRow) => {
    if (a.item && b.item) return a.item.start - b.item.start || a.item.court - b.item.court || a.ti - b.ti;
    if (a.item) return -1;
    if (b.item) return 1;
    return 0;
  };
  rows.sort(order);
  // Feste Spielnummern aus dem errechneten Plan: Verlegte Spiele behalten ihre Nummer (Karten, Spielbericht-Links)
  rows.forEach((r, i) => (r.nr = input.schedule.nr?.[r.m.id] ?? i + 1));
  tours.forEach((t) => t.rows.sort((a, b) => a.nr - b.nr));

  const v = input.venue;
  const opening = toMin(v.start) + v.setupMin;
  return {
    rows,
    tours,
    opening,
    firstStart: opening + v.openingMin,
    ceremony: toMin(v.end) - v.teardownMin - v.ceremonyMin,
  };
}

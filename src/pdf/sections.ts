/**
 * Die Abschnitte des Turnier-PDFs. Jede Funktion zeichnet ab sh.y nach unten.
 * Im Druck-PDF (ctx.kit === null) entstehen Kästchen und Schreiblinien,
 * im interaktiven PDF an denselben Stellen Formularfelder.
 */
import type { ParamKey, PdfOptions, ScheduleItem, TournamentPlan, Venue } from '../engine/types';
import { FORMAT_LABELS } from '../engine/formats';
import { basisOf, playTimeLabel, pointsLabel, tiebreakLabel } from '../engine/rules';
import { fmtDate, fmtTime } from '../engine/time';
import { jtNorm } from '../engine/core/standings-core.js';
import { FormKit } from './forms';
import type { MatchRow, PdfInput, Prepared, TourModel } from './model';
import { inputName, manualName } from './pdfScript';
import { C, Sheet } from './sheet';
import { winAnsi } from './winansi';

export interface Ctx {
  sh: Sheet;
  kit: FormKit | null;
  input: PdfInput;
  opts: PdfOptions;
  prep: Prepared;
  print: boolean;
}

const COLON = 7;
const PAIR_GAP = 6;
const CAP_SIZE = 5.5;
const HEAD_H = 14;

const tColor = (ti: number) => C.t[ti % C.t.length];

function courtName(venue: Venue, i: number): string {
  return winAnsi(venue.courtNames[i] ?? '') || `Feld ${i + 1}`;
}

function courtLabel(venue: Venue, item: ScheduleItem | null): string {
  if (!item) return '–';
  const a = courtName(venue, item.court);
  if (item.span <= 1) return a;
  const b = courtName(venue, item.court + item.span - 1);
  const ma = /^(.*?)(\d+)$/.exec(a);
  const mb = /^(.*?)(\d+)$/.exec(b);
  if (ma && mb && ma[1] === mb[1]) return `${ma[1]}${ma[2]}–${mb[2]}`;
  return `${a} + ${b}`;
}

const timeLabel = (item: ScheduleItem | null) => (item ? `${fmtTime(item.start)}–${fmtTime(item.end)}` : 'offen');

/** Quadratische Farbmarke mit Turniernummer – auch in Schwarzweiß eindeutig. */
function mark(sh: Sheet, ti: number, x: number, top: number, s = 8): void {
  sh.rect(x, top, s, s, { fill: tColor(ti) });
  sh.text(String(ti + 1), x + s / 2, top - s + (s - s * 0.7) / 2 + 0.3, { size: s * 0.72, bold: true, color: C.white, align: 'c' });
}

/* ------------------------------------------------------------------ */
/* Kopf                                                                */
/* ------------------------------------------------------------------ */

export function drawHeader(ctx: Ctx): void {
  const { sh, input, prep } = ctx;
  const v = input.venue;
  const top = sh.y;
  sh.rect(sh.left, top, sh.width, 5, { fill: C.petrol });
  sh.rect(sh.left, top, 54, 5, { fill: C.yellow });
  sh.text(basisOf(input.plans.map((tp) => tp.rules)).header, sh.right, top - 16, { size: 7.5, color: C.muted, align: 'r' });
  sh.text(ctx.print ? 'Turnierplan zum Ausfüllen von Hand' : 'Turnierplan zum Ausfüllen am Bildschirm', sh.right, top - 26, {
    size: 7.5,
    bold: true,
    color: C.petrol,
    align: 'r',
  });
  sh.text(v.title || 'Turnierplan', sh.left, top - 28, { size: 20, bold: true, maxW: sh.width - 200, minSize: 11 });
  sh.y = top - 40;

  const sports = Array.from(new Set(input.plans.map((p) => p.rules.sport.name)));
  const items: { l: string; v: string }[] = [
    { l: 'Datum', v: fmtDate(v.date) },
    { l: 'Spielort', v: v.hall || '–' },
  ];
  if (v.organizer && v.organizer.trim()) items.push({ l: 'Ausrichter', v: v.organizer });
  items.push(
    { l: sports.length > 1 ? 'Sportarten' : 'Sportart', v: sports.join(', ') || '–' },
    { l: 'Wettkampfklassen', v: input.plans.map((p) => p.short).join(', ') || '–' },
    { l: 'Zeitrahmen', v: `${v.start}–${v.end} Uhr` },
  );
  if (v.openingMin > 0) items.push({ l: 'Eröffnung', v: `${fmtTime(prep.opening)} Uhr` });
  items.push({ l: 'Erstes Spiel', v: `${fmtTime(prep.firstStart)} Uhr` });
  if (v.ceremonyMin > 0) items.push({ l: 'Siegerehrung', v: `${fmtTime(prep.ceremony)} Uhr` });
  items.push({ l: 'Spiele', v: `${prep.rows.length} auf ${v.courts} ${v.courts === 1 ? 'Feld' : 'Feldern'}` });

  const cols = sh.width > 600 ? 5 : 4;
  const cw = sh.width / cols;
  const ch = 25;
  const gridRows = Math.ceil(items.length / cols);
  sh.hline(sh.left, sh.right, sh.y, C.line, 0.6);
  items.forEach((it, i) => {
    const x = sh.left + (i % cols) * cw;
    const y = sh.y - Math.floor(i / cols) * ch;
    sh.text(it.l, x + 2, y - 8.5, { size: 6.5, color: C.muted });
    sh.text(it.v, x + 2, y - 19, { size: 9, bold: true, maxW: cw - 8, minSize: 6.5 });
  });
  for (let r = 1; r <= gridRows; r++) sh.hline(sh.left, sh.right, sh.y - r * ch, r === gridRows ? C.line : C.hair, r === gridRows ? 0.6 : 0.4);
  sh.y -= gridRows * ch + 8;

  // Turniere
  input.plans.forEach((tp, ti) => {
    const n = tp.cfg.teams.length;
    const win = input.schedule.windows?.[tp.cfg.id];
    const games = tp.structure.matches.length;
    const detail = [
      `${n} Mannschaften`,
      FORMAT_LABELS[tp.structure.format],
      playTimeLabel(tp.rules),
      `${games} ${games === 1 ? 'Spiel' : 'Spiele'}`,
      win && win.games > 0 ? `${fmtTime(win.start)}–${fmtTime(win.end)} Uhr` : '',
    ]
      .filter(Boolean)
      .join(', ');
    mark(sh, ti, sh.left + 1, sh.y - 1.5, 9);
    const lw = sh.text(tp.label, sh.left + 15, sh.y - 9, { size: 9, bold: true, maxW: sh.width * 0.4 });
    sh.text(detail, sh.left + 15 + lw + 8, sh.y - 9, { size: 8, color: C.muted, maxW: sh.width - 15 - lw - 10 });
    sh.y -= 13.5;
  });
  sh.y -= 4;

  if (!ctx.print) {
    const text =
      'Ergebnisse in die farbig hinterlegten Felder eintragen: Tabellen, Finalpaarungen und Endplatzierung rechnen automatisch in Adobe Acrobat Reader ' +
      'sowie in den PDF-Ansichten von Chrome, Edge und Firefox. In anderen Programmen (z. B. Vorschau am Mac, viele Tablet-Apps) lassen sich Ergebnisse ' +
      'eintragen, die Tabellen aber nicht neu berechnen.';
    const lines = sh.wrap(text, sh.width - 18, 7.5);
    const h = lines.length * 10 + 8;
    sh.rect(sh.left, sh.y, sh.width, h, { fill: C.zebra });
    sh.rect(sh.left, sh.y, 3, h, { fill: C.yellow });
    lines.forEach((l, i) => sh.text(l, sh.left + 10, sh.y - 11 - i * 10, { size: 7.5 }));
    sh.y -= h + 8;
  }
}

/* ------------------------------------------------------------------ */
/* Spieltabellen                                                       */
/* ------------------------------------------------------------------ */

function capW(sh: Sheet, cap: string): number {
  return cap ? sh.widthOf(cap, CAP_SIZE) + 3 : 0;
}

function resultWidth(sh: Sheet, row: MatchRow): number {
  return row.pairs.reduce((w, p, i) => w + capW(sh, p.cap) + 2 * p.w + COLON + (i > 0 ? PAIR_GAP : 0), 0);
}

function drawResult(ctx: Ctx, row: MatchRow, x: number, top: number, rowH: number): void {
  const { sh } = ctx;
  const boxH = ctx.print ? 16 : 13;
  const bt = top - (rowH - boxH) / 2;
  let cx = x;
  row.pairs.forEach((p, pi) => {
    if (pi > 0) cx += PAIR_GAP;
    if (p.cap) {
      sh.text(p.cap, cx, bt - boxH / 2 - 2, { size: CAP_SIZE, color: C.muted });
      cx += capW(sh, p.cap);
    }
    [0, 1].forEach((side) => {
      const bx = cx + side * (p.w + COLON);
      const v = row.raw[p.i + side];
      if (ctx.kit) {
        ctx.kit.input(inputName(row.mk, p.i + side), v, { page: sh.page, x: bx, top: bt, w: p.w, h: boxH });
      } else {
        sh.rect(bx, bt, p.w, boxH, { fill: C.white, stroke: C.ink, lw: 0.7 });
        if (v !== null && v !== undefined) sh.text(String(v), bx, bt - boxH / 2 - 3.5, { size: 10, bold: true, align: 'c', maxW: p.w });
      }
    });
    sh.text(':', cx + p.w + COLON / 2, bt - boxH / 2 - 3, { size: 9, bold: true, align: 'c' });
    cx += 2 * p.w + COLON;
  });
}

interface Side {
  name: string;
  /** Schlüssel des berechneten Feldes (nur Finalrunde). */
  key: string | null;
  /** Teilnehmer steht noch nicht fest. */
  open: boolean;
}

function sides(ctx: Ctx, row: MatchRow): [Side, Side] {
  const tm = ctx.prep.tours[row.ti];
  if (row.m.phase === 'group') {
    return [
      { name: tm.core.tn[row.m.a as number], key: null, open: false },
      { name: tm.core.tn[row.m.b as number], key: null, open: false },
    ];
  }
  const id = row.m.koId as string;
  const st = tm.res.ko[id];
  const ka = `t${row.ti}_k${id}_a`;
  const kb = `t${row.ti}_k${id}_b`;
  return [
    { name: tm.cells[ka] ?? '', key: ka, open: !st || st.a < 0 },
    { name: tm.cells[kb] ?? '', key: kb, open: !st || st.b < 0 },
  ];
}

function drawSide(ctx: Ctx, s: Side, x: number, baseline: number, w: number): void {
  const { sh } = ctx;
  if (ctx.kit && s.key) {
    ctx.kit.calc(s.key, s.name, { page: sh.page, x: x - 1, top: baseline + 8, w: w + 1, h: 10.5 }, { size: 8 });
    return;
  }
  if (s.open) {
    // Platzhalter und Schreiblinie für den Namen
    const pw = sh.text(s.name, x, baseline, { size: 6.5, color: C.muted, maxW: Math.max(40, w * 0.5) });
    if (ctx.print && w - pw > 24) sh.hline(x + pw + 4, x + w - 2, baseline - 1.5, C.line, 0.5);
    return;
  }
  sh.text(s.name, x, baseline, { size: 8.5, maxW: w });
}

function drawPairing(ctx: Ctx, row: MatchRow, x: number, top: number, w: number, rowH: number, stacked: boolean): void {
  const [a, b] = sides(ctx, row);
  if (stacked) {
    drawSide(ctx, a, x, top - rowH * 0.4, w);
    drawSide(ctx, b, x, top - rowH * 0.86, w);
    return;
  }
  const half = (w - 14) / 2;
  const base = top - rowH / 2 - 3;
  drawSide(ctx, a, x, base, half);
  ctx.sh.text('–', x + half + 7, base, { size: 8.5, color: C.muted, align: 'c' });
  drawSide(ctx, b, x + half + 14, base, half);
}

interface Col {
  label: string;
  x: number;
  w: number;
  align?: 'l' | 'c' | 'r';
}

function drawHead(sh: Sheet, cols: Col[], top: number): void {
  cols.forEach((c) => {
    if (!c.label) return;
    if (c.align === 'c') sh.text(c.label, c.x, top - 9.5, { size: 7, bold: true, color: C.petrol, align: 'c', maxW: c.w });
    else sh.text(c.label, c.x + 2, top - 9.5, { size: 7, bold: true, color: C.petrol, maxW: c.w - 3 });
  });
  sh.hline(cols[0].x, cols[cols.length - 1].x + cols[cols.length - 1].w, top - HEAD_H + 0.5, C.petrol, 0.9);
}

/** Spielliste mit Ergebnisfeldern. withTournament = Spalte "Turnier" (Gesamtplan). */
export function drawMatchTable(ctx: Ctx, rows: MatchRow[], withTournament: boolean): void {
  const { sh, input } = ctx;
  if (rows.length === 0) {
    sh.text('Keine Spiele.', sh.left, sh.y - 9, { size: 8.5, color: C.muted });
    sh.y -= 16;
    return;
  }
  const multiCourt = input.venue.courts > 1;
  const resW = Math.max(...rows.map((r) => resultWidth(sh, r))) + 8;
  const nrW = 20;
  const timeW = 58;
  const courtW = multiCourt ? 52 : 0;
  // Kurzbezeichnungen können ein Sportkürzel tragen ("ZFB U14 mix") – Spalte passt sich an
  const tourW = withTournament ? Math.min(100, Math.max(50, ...rows.map((r) => sh.widthOf(r.tp.short, 8, true) + 18))) : 0;
  let roundW = 70;
  let pairW = sh.width - nrW - timeW - courtW - tourW - roundW - resW;
  // Wird es eng, wandert die Runde unter Turnier bzw. Zeit und die Zeile wird zweizeilig
  const merge = pairW < 250;
  if (merge) {
    pairW += roundW;
    roundW = 0;
  }
  // Passen die längsten Namen nicht nebeneinander, stehen die Gegner untereinander
  const longest = Math.max(...rows.flatMap((r) => sides(ctx, r).map((s) => sh.widthOf(s.name, 8.5))));
  const stacked = pairW < 200 || longest > (pairW - 20) / 2;
  const twoLine = merge || stacked;
  const rowH = ctx.print ? (twoLine ? 24 : 22) : twoLine ? 21 : 17;

  let x = sh.left;
  const cNr: Col = { label: 'Nr.', x, w: nrW, align: 'c' };
  x += nrW;
  const cTime: Col = { label: 'Zeit', x, w: timeW };
  x += timeW;
  const cCourt: Col = { label: multiCourt ? 'Feld' : '', x, w: courtW };
  x += courtW;
  const cTour: Col = { label: withTournament ? 'Turnier' : '', x, w: tourW };
  x += tourW;
  const cRound: Col = { label: roundW ? 'Runde' : '', x, w: roundW };
  x += roundW;
  const cPair: Col = { label: 'Paarung', x, w: pairW };
  x += pairW;
  const cRes: Col = { label: 'Ergebnis', x, w: resW };
  const cols = [cNr, cTime, cCourt, cTour, cRound, cPair, cRes];

  sh.ensure(HEAD_H + rowH * Math.min(2, rows.length));
  drawHead(sh, cols, sh.y);
  sh.y -= HEAD_H;

  let prevStart: number | null = null;
  rows.forEach((r, idx) => {
    if (sh.ensure(rowH)) {
      drawHead(sh, cols, sh.y);
      sh.y -= HEAD_H;
      prevStart = null;
    }
    const top = sh.y;
    if (idx % 2 === 1) sh.rect(sh.left, top, sh.width, rowH, { fill: C.zebra });
    const start = r.item ? r.item.start : -1;
    if (prevStart !== null && start !== prevStart) sh.hline(sh.left, sh.right, top, C.line, 0.6);
    prevStart = start;
    const mid = top - rowH / 2 - 3;
    const l1 = top - rowH * 0.4;
    const l2 = top - rowH * 0.86;

    sh.text(String(r.nr), cNr.x, mid, { size: 8, bold: true, align: 'c', maxW: nrW });
    if (merge && !withTournament) {
      sh.text(timeLabel(r.item), cTime.x + 2, l1, { size: 8, maxW: timeW - 3 });
      sh.text(r.round, cTime.x + 2, l2, { size: 6.5, color: C.muted, maxW: timeW - 3 });
    } else {
      sh.text(timeLabel(r.item), cTime.x + 2, mid, { size: 8, maxW: timeW - 3 });
    }
    if (multiCourt) sh.text(courtLabel(input.venue, r.item), cCourt.x + 2, mid, { size: 8, maxW: courtW - 3 });
    if (withTournament) {
      const ty = merge ? l1 : mid;
      mark(sh, r.ti, cTour.x + 2, ty + 7, 8);
      sh.text(r.tp.short, cTour.x + 13, ty, { size: 8, bold: true, maxW: tourW - 14 });
      if (merge) sh.text(r.round, cTour.x + 2, l2, { size: 6.5, color: C.muted, maxW: tourW - 3 });
    }
    if (roundW) sh.text(r.round, cRound.x + 2, mid, { size: 7.5, maxW: roundW - 3 });
    drawPairing(ctx, r, cPair.x + 2, top, pairW - 6, rowH, stacked);
    drawResult(ctx, r, cRes.x + 2, top, rowH);
    sh.y -= rowH;
  });
  sh.hline(sh.left, sh.right, sh.y, C.line, 0.6);
  sh.y -= 10;
}

/* ------------------------------------------------------------------ */
/* Belegung nach Feld                                                  */
/* ------------------------------------------------------------------ */

export function drawCourts(ctx: Ctx): void {
  const { sh, input, prep } = ctx;
  const n = Math.max(1, input.venue.courts);
  const perCourt: MatchRow[][] = Array.from({ length: n }, () => []);
  prep.rows.forEach((r) => {
    if (!r.item) return;
    for (let c = r.item.court; c < r.item.court + Math.max(1, r.item.span) && c < n; c++) if (c >= 0) perCourt[c].push(r);
  });
  const maxCols = sh.width > 600 ? 6 : 4;
  const lineH = 11.5;
  for (let from = 0; from < n; from += maxCols) {
    const courts = perCourt.slice(from, from + maxCols);
    const cw = sh.width / courts.length;
    const lines = Math.max(...courts.map((c) => c.length), 1);
    const head = () => {
      courts.forEach((_, ci) => {
        const x = sh.left + ci * cw;
        sh.text(courtName(input.venue, from + ci), x + 2, sh.y - 9.5, { size: 8.5, bold: true, color: C.petrol, maxW: cw - 8 });
        sh.hline(x, x + cw - 6, sh.y - HEAD_H + 0.5, C.petrol, 0.9);
      });
      sh.y -= HEAD_H + 1;
    };
    sh.ensure(HEAD_H + lineH * Math.min(3, lines));
    head();
    for (let i = 0; i < lines; i++) {
      if (sh.ensure(lineH)) head();
      courts.forEach((list, ci) => {
        const r = list[i];
        if (!r) return;
        const x = sh.left + ci * cw;
        const y = sh.y - 8.5;
        sh.text(fmtTime((r.item as ScheduleItem).start), x + 2, y, { size: 7.5 });
        sh.text(String(r.nr), x + 44, y, { size: 7.5, bold: true, align: 'r' });
        mark(sh, r.ti, x + 49, y + 6.3, 6.5);
        const sw = sh.text(r.tp.short, x + 58, y, { size: 7.5, bold: true, maxW: Math.max(20, cw - 66) });
        const rest = cw - 66 - sw - 6;
        if (rest > 26) sh.text(r.round, x + 58 + sw + 5, y, { size: 7, color: C.muted, maxW: rest });
      });
      sh.y -= lineH;
    }
    sh.y -= 8;
  }
  sh.text('Spalten: Beginn, Spielnummer, Turnier, Runde.', sh.left, sh.y - 6, { size: 6.5, color: C.muted });
  sh.y -= 14;
}

/* ------------------------------------------------------------------ */
/* Turnierblatt                                                        */
/* ------------------------------------------------------------------ */

function tournamentTitle(ctx: Ctx, tm: TourModel): void {
  const { sh } = ctx;
  const tp = tm.tp;
  const top = sh.y;
  sh.rect(sh.left, top, 6, 30, { fill: tColor(tm.ti) });
  sh.text(`Turnier ${tm.ti + 1}`, sh.left + 13, top - 9, { size: 8, bold: true, color: tColor(tm.ti) });
  sh.text(tp.label, sh.left + 13, top - 26, { size: 16, bold: true, maxW: sh.width - 20, minSize: 10 });
  sh.y = top - 38;

  const hasKo = tp.structure.matches.some((m) => m.phase === 'ko');
  const p = tp.rules.params;
  const koDiffers = hasKo && (p.periods > 0 ? p.koPeriodMin !== p.periodMin : p.estKoMatchMin !== p.estMatchMin);
  const items = [
    { l: 'Mannschaften', v: String(tp.cfg.teams.length) },
    { l: 'Modus', v: FORMAT_LABELS[tp.structure.format] },
    { l: koDiffers ? 'Spielzeit Vorrunde / Finalrunde' : 'Spielzeit', v: koDiffers ? `${playTimeLabel(tp.rules)} / ${playTimeLabel(tp.rules, true)}` : playTimeLabel(tp.rules) },
    { l: 'Punkte', v: pointsLabel(tp.rules) },
  ];
  const weights = [0.12, 0.3, 0.28, 0.3];
  let x = sh.left;
  sh.hline(sh.left, sh.right, sh.y, C.line, 0.6);
  items.forEach((it, i) => {
    const w = sh.width * weights[i];
    sh.text(it.l, x + 2, sh.y - 8.5, { size: 6.5, color: C.muted });
    sh.text(it.v, x + 2, sh.y - 19, { size: 8.5, bold: true, maxW: w - 8, minSize: 6 });
    x += w;
  });
  sh.y -= 25;
  sh.hline(sh.left, sh.right, sh.y, C.hair, 0.4);

  const order = p.tiebreakers.map((k, i) => `${String.fromCharCode(97 + i)}) ${tiebreakLabel(tp.rules.sport, k)}`).join(', ');
  const used = sh.paragraph(`Wertungsreihenfolge: ${order}`, sh.left + 2, sh.y - 3, sh.width - 4, { size: 7, color: C.muted });
  sh.y -= used + 6;
  if (tp.rules.customClass && !tp.rules.ruleset.freeClasses) {
    const u2 = sh.paragraph(
      `Die Klasse ${tp.cfg.classId} ist in der Vorlage „${tp.rules.ruleset.name}“ für ${tp.rules.sport.name} nicht ausgeschrieben. Es gelten die Standardwerte der Sportart; bitte mit der Ausschreibung abgleichen.`,
      sh.left + 2,
      sh.y,
      sh.width - 4,
      { size: 7, bold: true },
    );
    sh.y -= u2 + 4;
  }
  sh.hline(sh.left, sh.right, sh.y, C.line, 0.6);
  sh.y -= 10;
}

interface TCol extends Col {
  key: string;
}

function groupColumns(sh: Sheet, tm: TourModel): TCol[] {
  const sport = tm.tp.rules.sport;
  const nl = sport.levels.length;
  const valW = nl >= 3 ? 42 : 46;
  const diffW = nl >= 3 ? 30 : 34;
  const defs: { key: string; label: string; w: number }[] = [
    { key: 'rk', label: 'Pl.', w: 26 },
    { key: 'nm', label: 'Mannschaft', w: 0 },
    { key: 'sp', label: sport.scoring === 'agg' ? 'Beg.' : 'Sp', w: 26 },
    { key: 'w', label: 'S', w: 22 },
  ];
  if (tm.tp.rules.params.allowDraw) defs.push({ key: 'd', label: 'U', w: 22 });
  defs.push({ key: 'l', label: 'N', w: 22 });
  sport.levels.forEach((lv, k) => {
    defs.push({ key: `v${k}`, label: lv.name, w: Math.max(valW, sh.widthOf(lv.name, 7, true) + 6) }, { key: `d${k}`, label: 'Diff.', w: diffW });
  });
  defs.push({ key: 'pts', label: 'Punkte', w: 40 });
  const fixed = defs.reduce((s, d) => s + d.w, 0);
  let x = sh.left;
  return defs.map((d) => {
    const w = d.key === 'nm' ? sh.width - fixed : d.w;
    const col: TCol = { key: d.key, label: d.label, x, w, align: d.key === 'nm' ? 'l' : 'c' };
    x += w;
    return col;
  });
}

function drawGroupTable(ctx: Ctx, tm: TourModel, g: number): void {
  const { sh } = ctx;
  const teams = tm.core.groups[g];
  const cols = groupColumns(sh, tm);
  const filled = !ctx.print || tm.hasResults;
  const rowH = ctx.print ? 20 : 15;
  const hasManual = tm.tp.rules.params.tiebreakers.includes('manual');
  sh.ensure(14 + HEAD_H + teams.length * rowH + 26);
  const title = tm.core.groups.length > 1 ? `Tabelle ${tm.core.gn[g]}` : 'Tabelle';
  sh.subheading(title, 0);
  drawHead(sh, cols, sh.y);
  sh.y -= HEAD_H;
  const tableTop = sh.y;

  teams.forEach((team, i) => {
    const top = sh.y;
    if (!ctx.print && i % 2 === 1) sh.rect(sh.left, top, sh.width, rowH, { fill: C.zebra });
    const base = top - rowH / 2 - 3;
    cols.forEach((c) => {
      const key = `t${tm.ti}_g${g}r${i}_${c.key}`;
      const value = filled ? (tm.cells[key] ?? '') : c.key === 'nm' ? tm.core.tn[team] : '';
      if (ctx.kit) {
        ctx.kit.calc(key, value, { page: sh.page, x: c.x + 1, top: top - (rowH - 11) / 2, w: c.w - 2, h: 11 }, { align: c.align, size: 8.5, bold: c.key === 'pts' || c.key === 'rk' });
      } else if (value) {
        if (c.align === 'c') sh.text(value, c.x, base, { size: 8.5, bold: c.key === 'pts' || c.key === 'rk', align: 'c', maxW: c.w });
        else sh.text(value, c.x + 3, base, { size: 8.5, maxW: c.w - 6 });
      }
    });
    sh.y -= rowH;
    sh.hline(sh.left, sh.right, sh.y, ctx.print ? C.line : C.hair, 0.5);
  });
  if (ctx.print) {
    // Raster zum Ausfüllen von Hand
    cols.slice(1).forEach((c) => sh.vline(c.x, tableTop, sh.y, C.line, 0.5));
    sh.vline(sh.left, tableTop, sh.y, C.line, 0.5);
    sh.vline(sh.right, tableTop, sh.y, C.line, 0.5);
  }
  sh.y -= 4;

  const sport = tm.tp.rules.sport;
  const legend = [
    sport.scoring === 'agg' ? 'Beg. Begegnungen' : 'Sp Spiele',
    'S Siege',
    tm.tp.rules.params.allowDraw ? 'U Unentschieden' : '',
    'N Niederlagen',
  ]
    .filter(Boolean)
    .join(', ');
  const star = hasManual ? ` Ein Stern am Platz bedeutet Gleichstand nach allen Kriterien; dann entscheidet: ${sport.manualLabel}.` : '';
  const used = sh.paragraph(`${legend}.${ctx.print && !tm.hasResults ? '' : star}`, sh.left + 2, sh.y, sh.width - 4, { size: 6.5, color: C.muted });
  sh.y -= used + 4;

  if (hasManual) drawManual(ctx, tm, g);
  sh.y -= 6;
}

/** Entscheid bei Gleichstand: Rang aus Siebenmeterwerfen, Entscheidungsschießen oder Los. */
function drawManual(ctx: Ctx, tm: TourModel, g: number): void {
  const { sh } = ctx;
  const label = `Bei Gleichstand entscheidet: ${tm.tp.rules.sport.manualLabel}`;
  if (!ctx.kit) {
    sh.ensure(18);
    const w = sh.text(`${label}. Ergebnis:`, sh.left + 2, sh.y - 11, { size: 7.5, maxW: sh.width * 0.6 });
    sh.hline(sh.left + w + 8, sh.right, sh.y - 12.5, C.line, 0.5);
    sh.y -= 18;
    return;
  }
  sh.ensure(30);
  sh.text(`${label}. Rang eintragen, 1 = beste Mannschaft.`, sh.left + 2, sh.y - 8, { size: 7, color: C.muted, maxW: sh.width - 4 });
  sh.y -= 12;
  let x = sh.left + 2;
  const fh = 12;
  tm.core.groups[g].forEach((team) => {
    const name = sh.fit(tm.core.tn[team], 120, 7.5, false, 6);
    const nw = sh.widthOf(name.text, name.size);
    const need = 20 + 4 + nw + 12;
    if (x + need > sh.right) {
      x = sh.left + 2;
      sh.y -= fh + 4;
      sh.ensure(fh + 4);
    }
    const v = tm.manual[team];
    ctx.kit!.input(manualName(tm.ti, team), typeof v === 'number' ? v : null, { page: sh.page, x, top: sh.y, w: 20, h: fh }, 8.5);
    sh.text(name.text, x + 24, sh.y - 8.5, { size: name.size });
    x += need;
  });
  sh.y -= fh + 4;
}

/** Kreuztabelle zum Mitschreiben (nur Druck). */
function drawCross(ctx: Ctx, tm: TourModel, g: number): void {
  const { sh } = ctx;
  const teams = tm.core.groups[g];
  const n = teams.length;
  if (n < 3) return;
  const rowH = 20;
  const nameW = Math.min(190, sh.width * 0.36);
  const cw = Math.min(64, (sh.width - nameW) / n);
  sh.ensure(14 + HEAD_H + n * rowH + 16);
  sh.subheading(tm.core.groups.length > 1 ? `Kreuztabelle ${tm.core.gn[g]}` : 'Kreuztabelle', 0, 'Ergebnis aus Sicht der Mannschaft in der Zeile');
  const top0 = sh.y;
  const right = sh.left + nameW + n * cw;
  teams.forEach((_, j) => sh.text(String(j + 1), sh.left + nameW + j * cw, top0 - 9.5, { size: 7.5, bold: true, color: C.petrol, align: 'c', maxW: cw }));
  sh.hline(sh.left, right, top0 - HEAD_H + 0.5, C.petrol, 0.9);
  sh.y -= HEAD_H;

  // vorhandene Ergebnisse: Zeile = erstgenanntes Team; bei einfacher Runde gespiegelt
  const cell = new Map<string, string>();
  const legs = new Map<string, number>();
  tm.rows.forEach((r) => {
    if (r.m.phase !== 'group' || r.m.group !== g) return;
    const k = `${Math.min(r.m.a as number, r.m.b as number)}-${Math.max(r.m.a as number, r.m.b as number)}`;
    legs.set(k, (legs.get(k) ?? 0) + 1);
  });
  tm.rows.forEach((r) => {
    if (r.m.phase !== 'group' || r.m.group !== g) return;
    const nrm = jtNorm(tm.core.sc, r.raw, false);
    if (!nrm) return;
    const a = r.m.a as number;
    const b = r.m.b as number;
    const [x, y] = nrm.lv[0];
    cell.set(`${a}>${b}`, `${x}:${y}`);
    const k = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if ((legs.get(k) ?? 1) === 1) cell.set(`${b}>${a}`, `${y}:${x}`);
  });

  teams.forEach((team, i) => {
    const top = sh.y;
    const base = top - rowH / 2 - 3;
    sh.text(String(i + 1), sh.left + 3, base, { size: 8, bold: true, color: C.petrol });
    sh.text(tm.core.tn[team], sh.left + 16, base, { size: 8.5, maxW: nameW - 20 });
    teams.forEach((opp, j) => {
      const x = sh.left + nameW + j * cw;
      if (i === j) sh.rect(x, top, cw, rowH, { fill: C.shade });
      else {
        const v = cell.get(`${team}>${opp}`);
        if (v) sh.text(v, x, base, { size: 8.5, align: 'c', maxW: cw });
      }
    });
    sh.y -= rowH;
    sh.hline(sh.left, right, sh.y, C.line, 0.5);
  });
  for (let j = 0; j <= n; j++) sh.vline(sh.left + nameW + j * cw, top0 - HEAD_H, sh.y, C.line, 0.5);
  sh.vline(sh.left, top0 - HEAD_H, sh.y, C.line, 0.5);
  sh.y -= 12;
}

function drawPlaces(ctx: Ctx, tm: TourModel): void {
  const { sh } = ctx;
  const places = tm.res.places;
  if (places.length === 0) return;
  const rowH = ctx.print ? 20 : 15;
  const cols = places.length > 5 ? 2 : 1;
  const per = Math.ceil(places.length / cols);
  const cw = cols === 1 ? Math.min(sh.width, 320) : sh.width / 2;
  sh.ensure(14 + Math.min(per, 4) * rowH + 8);
  sh.subheading('Endplatzierung', 0);
  let top0 = sh.y;
  let drawn = 0;
  while (drawn < per) {
    // so viele Zeilen, wie auf die Seite passen
    const fitRows = Math.max(1, Math.min(per - drawn, Math.floor((sh.y - sh.bottom) / rowH)));
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < fitRows; r++) {
        const i = c * per + drawn + r;
        if (i >= places.length || drawn + r >= per) continue;
        const x = sh.left + c * cw;
        const top = top0 - r * rowH;
        const base = top - rowH / 2 - 3;
        sh.text(`${places[i].p}.`, x + 20, base, { size: 9, bold: true, color: C.petrol, align: 'r' });
        const key = `t${tm.ti}_p${i}`;
        const value = tm.cells[key] ?? '';
        if (ctx.kit) ctx.kit.calc(key, value, { page: sh.page, x: x + 26, top: top - (rowH - 11) / 2, w: cw - 40, h: 11 }, { size: 8.5 });
        else if (value) sh.text(value, x + 28, base, { size: 8.5, maxW: cw - 44 });
        sh.hline(x + 26, x + cw - 12, top - rowH + 2.5, C.line, 0.5);
      }
    }
    drawn += fitRows;
    sh.y = top0 - fitRows * rowH;
    if (drawn < per) {
      sh.newPage();
      top0 = sh.y;
    }
  }
  sh.y -= 10;
}

export function drawTournament(ctx: Ctx, tm: TourModel): void {
  const { sh } = ctx;
  sh.section = `Turnier ${tm.ti + 1}: ${winAnsi(tm.tp.label)}`;
  sh.newPage();
  tournamentTitle(ctx, tm);

  const groupRows = tm.rows.filter((r) => r.m.phase === 'group');
  const koRows = tm.rows.filter((r) => r.m.phase === 'ko');
  sh.subheading(koRows.length ? 'Spiele der Vorrunde' : 'Spiele', 40);
  drawMatchTable(ctx, groupRows, false);

  tm.core.groups.forEach((_, g) => drawGroupTable(ctx, tm, g));
  if (ctx.print) tm.core.groups.forEach((_, g) => drawCross(ctx, tm, g));

  if (koRows.length) {
    sh.subheading('Finalrunde', 50, ctx.print ? 'Mannschaften nach Abschluss der Vorrunde eintragen' : 'Die Paarungen füllen sich, sobald die Vorrunde vollständig ist');
    drawMatchTable(ctx, koRows, false);
  }
  drawPlaces(ctx, tm);
}

/* ------------------------------------------------------------------ */
/* Regel- und Wertungshinweise                                         */
/* ------------------------------------------------------------------ */

interface RuleRow {
  label: string;
  lines: string[];
  keys: ParamKey[];
}

function ruleRows(tp: TournamentPlan): RuleRow[] {
  const p = tp.rules.params;
  const hasKo = tp.structure.matches.some((m) => m.phase === 'ko');
  const rows: RuleRow[] = [];
  if (p.periods > 0) {
    rows.push({ label: hasKo ? 'Spielzeit Vorrunde' : 'Spielzeit', lines: [playTimeLabel(tp.rules)], keys: ['periods', 'periodMin'] });
    if (hasKo) rows.push({ label: 'Spielzeit Finalrunde', lines: [playTimeLabel(tp.rules, true)], keys: ['koPeriodMin'] });
    if (p.periods > 1) rows.push({ label: 'Pause zwischen den Abschnitten', lines: [`${p.breakMin} min`], keys: ['breakMin'] });
  } else {
    rows.push({ label: 'Sätze', lines: [`${p.setsToWin === 1 ? '1 Gewinnsatz' : `${p.setsToWin} Gewinnsätze`} bis ${p.setPoints}`], keys: ['setsToWin', 'setPoints'] });
    if (p.setsToWin > 1) rows.push({ label: 'Entscheidungssatz', lines: [`bis ${p.decidingSetPoints}`], keys: ['decidingSetPoints'] });
    rows.push({ label: hasKo ? 'Geplante Dauer Vorrunde' : 'Geplante Dauer', lines: [`ca. ${p.estMatchMin} min je Spiel`], keys: ['estMatchMin'] });
    if (hasKo) rows.push({ label: 'Geplante Dauer Finalrunde', lines: [`ca. ${p.estKoMatchMin} min je Spiel`], keys: ['estKoMatchMin'] });
  }
  rows.push({ label: 'Wechselzeit zwischen zwei Spielen', lines: [`${p.changeoverMin} min`], keys: ['changeoverMin'] });
  rows.push({ label: 'Mindestpause je Mannschaft', lines: [`${p.minRestMin} min`], keys: ['minRestMin'] });
  rows.push({ label: 'Punkte', lines: [pointsLabel(tp.rules)], keys: p.allowDraw ? ['ptsWin', 'ptsDraw', 'ptsLoss', 'allowDraw'] : ['ptsWin', 'ptsLoss', 'allowDraw'] });
  rows.push({
    label: 'Wertungsreihenfolge',
    lines: p.tiebreakers.map((k, i) => `${String.fromCharCode(97 + i)}) ${tiebreakLabel(tp.rules.sport, k)}`),
    keys: ['tiebreakers'],
  });
  return rows;
}

type Origin = { kind: 'broschuere' | 'standard' | 'pruefbar' | 'geaendert'; text: string; note: string };

function origin(tp: TournamentPlan, keys: ParamKey[]): Origin {
  const dev = tp.rules.deviations.filter((d) => keys.includes(d.key));
  const metas = keys.map((k) => tp.rules.meta[k]);
  const check = metas.find((m) => m.source === 'pruefbar');
  const note = (check ?? metas.find((m) => m.note))?.note ?? '';
  if (dev.length) {
    const from = dev.map((d) => (keys.length > 1 ? `${d.label}: ${d.from}` : d.from)).join('; ');
    return { kind: 'geaendert', text: `geändert, Standard: ${from}`, note: '' };
  }
  if (check) return { kind: 'pruefbar', text: 'vor Ort prüfen', note };
  if (metas.every((m) => m.source === 'standard')) return { kind: 'standard', text: 'Standard', note };
  return { kind: 'broschuere', text: `Broschüre ${metas.find((m) => m.ref)?.ref ?? ''}`.trim(), note };
}

export function drawRules(ctx: Ctx): void {
  const { sh, input } = ctx;
  sh.section = 'Regel- und Wertungshinweise';
  sh.newPage();
  sh.heading('Regel- und Wertungshinweise', 80);
  // Die Einleitung nennt jede Grundlage einmal: allgemeine Regeln und/oder die Ausschreibung einer Vorlage.
  const { rulesets } = basisOf(input.plans.map((tp) => tp.rules));
  const parts: string[] = [];
  rulesets.forEach((rs) => {
    if (rs.document) {
      parts.push(
        `Grundlage für Turniere nach der Vorlage „${rs.name}“: ${rs.document.title} (Stand ${rs.document.asOf}), ${rs.document.url}. ` +
          '"Broschüre" nennt die Fundstelle eines Werts. "vor Ort prüfen" kennzeichnet Standardwerte dieses Planers, die die Broschüre nicht festlegt.' +
          (rs.frame ? ` ${rs.frame.note}` : ''),
      );
    } else {
      parts.push(`${rs.long}: "Standard" kennzeichnet übliche Werte der Sportart, die für dieses Turnier gelten. Sie lassen sich an jede Ausschreibung anpassen.`);
    }
  });
  parts.push('"geändert" kennzeichnet Werte, die für dieses Turnier angepasst wurden.');
  const intro = parts.join(' ');
  sh.y -= sh.paragraph(intro, sh.left, sh.y, sh.width, { size: 7.5, color: C.muted }) + 8;

  // Turniere mit identischem Regelwerk zusammenfassen
  const groups: { tps: TournamentPlan[]; idx: number[] }[] = [];
  const sig = (tp: TournamentPlan) => `${tp.rules.sport.id}|${tp.cfg.classId.trim().toLowerCase()}|${JSON.stringify(tp.rules.params)}|${tp.structure.matches.some((m) => m.phase === 'ko')}`;
  input.plans.forEach((tp, i) => {
    const hit = groups.find((gr) => sig(gr.tps[0]) === sig(tp));
    if (hit) {
      hit.tps.push(tp);
      hit.idx.push(i);
    } else groups.push({ tps: [tp], idx: [i] });
  });

  const labelW = Math.min(150, sh.width * 0.27);
  const origW = Math.min(170, sh.width * 0.3);
  const valW = sh.width - labelW - origW;

  groups.forEach((gr) => {
    const tp = gr.tps[0];
    const sport = tp.rules.sport;
    sh.ensure(90);
    const top = sh.y;
    gr.idx.forEach((ti, k) => mark(sh, ti, sh.left + k * 11, top - 1.5, 9));
    const mx = sh.left + gr.idx.length * 11 + 4;
    const cls = tp.cfg.classId.trim() || 'offen';
    sh.text(`${sport.name} ${cls}`, mx, top - 9.5, { size: 11, bold: true, maxW: sh.width * 0.5 });
    sh.text(tp.rules.ruleset.document ? `Abschnitt ${sport.section}, Seite ${sport.page} der Broschüre` : tp.rules.ruleset.long, sh.right, top - 9.5, { size: 7.5, color: C.muted, align: 'r' });
    sh.y = top - 15;
    const who = gr.tps.map((t, k) => `Turnier ${gr.idx[k] + 1} (${t.short})`).join(', ');
    const clsInfo = tp.rules.cls ? `Jahrgänge ${tp.rules.cls.years}, ${tp.rules.cls.program}` : '';
    sh.y -= sh.paragraph([`Gilt für ${who}`, clsInfo].filter(Boolean).join('. ') + '.', sh.left, sh.y, sh.width, { size: 7.5, color: C.muted }) + 2;
    if (tp.rules.customClass && !tp.rules.ruleset.freeClasses) {
      sh.y -=
        sh.paragraph(
          `Klasse nicht in der Ausschreibung: ${cls} gibt es in der Vorlage „${tp.rules.ruleset.name}“ für ${sport.name} nicht. Es gelten die Standardwerte der Sportart; bitte mit der Ausschreibung abgleichen.`,
          sh.left,
          sh.y,
          sh.width,
          { size: 7.5, bold: true },
        ) + 2;
    }
    sh.hline(sh.left, sh.right, sh.y - 1, C.petrol, 0.9);
    sh.y -= 3;

    ruleRows(tp).forEach((row) => {
      const o = origin(tp, row.keys);
      const valLines = row.lines.flatMap((l) => sh.wrap(l, valW - 8, 8));
      const noteLines = o.note ? sh.wrap(o.note, valW - 8, 6.5) : [];
      const plain = o.kind === 'broschuere' || o.kind === 'standard';
      const origLines = sh.wrap(o.text, origW - 14, 7.5, !plain);
      const h = Math.max(valLines.length * 10.5 + noteLines.length * 8.5, origLines.length * 9.5) + 6;
      sh.ensure(h);
      const t = sh.y;
      sh.text(row.label, sh.left + 2, t - 9.5, { size: 8, bold: true, maxW: labelW - 6 });
      valLines.forEach((l, i) => sh.text(l, sh.left + labelW, t - 9.5 - i * 10.5, { size: 8 }));
      noteLines.forEach((l, i) => sh.text(l, sh.left + labelW, t - 9 - valLines.length * 10.5 - i * 8.5, { size: 6.5, color: C.muted }));
      const ox = sh.left + labelW + valW;
      if (o.kind === 'pruefbar') sh.rect(ox, t - 3.5, 7, 7, { fill: C.hot, stroke: C.ink, lw: 0.5 });
      else if (o.kind === 'geaendert') sh.rect(ox, t - 3.5, 7, 7, { fill: C.petrol });
      origLines.forEach((l, i) =>
        sh.text(l, ox + (plain ? 0 : 11), t - 9.5 - i * 9.5, { size: 7.5, bold: !plain, color: plain ? C.muted : C.ink }),
      );
      sh.y -= h;
      sh.hline(sh.left, sh.right, sh.y, C.hair, 0.4);
    });
    sh.y -= 5;

    const notes = [...sport.notes, ...(tp.rules.cls?.notes ?? []).map((n) => `${tp.rules.cls?.id}: ${n}`)];
    notes.forEach((n) => {
      const lines = sh.wrap(n, sh.width - 12, 7.5);
      sh.ensure(lines.length * 9.8 + 2);
      sh.text('•', sh.left + 2, sh.y - 8, { size: 7.5, color: C.petrol });
      lines.forEach((l, i) => sh.text(l, sh.left + 11, sh.y - 8 - i * 9.8, { size: 7.5 }));
      sh.y -= lines.length * 9.8 + 1.5;
    });
    sh.y -= 14;
  });
}

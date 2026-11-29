/**
 * Spielplan auf einer A4-Seite: alle Spiele in zeitlicher Reihenfolge mit Kästchen für das Ergebnis.
 * Spaltenzahl, Schriftgröße und Zeilenform werden so gewählt, dass alles auf ein Blatt passt
 * und dabei so groß wie möglich bleibt. Erst unter 6,5 pt wird auf eine zweite Seite umgebrochen.
 */
import { jtNorm } from '../../engine/core/standings-core.js';
import { coreScoring } from '../../engine/rules';
import { fmtDate, fmtTime } from '../../engine/time';
import { shortTeam } from '../../engine/view';
import type { MatchRow, PairSpec } from '../model';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { footOf, programOf, courtLabel, drawLogo, mark, runTitle, sideNames } from './common';
import type { Doc, SideName } from './common';

export const MAX_FS = 10.5;
export const MIN_FS = 6.5;
export const COL_GAP = 14;

export interface Line {
  row: MatchRow;
  nr: string;
  time: string;
  court: string;
  round: string;
  a: SideName;
  b: SideName;
  /** Kurzfassung des Ergebnisses: ein Kästchenpaar (Endstand bzw. Sätze) statt aller Teilergebnisse */
  short: { pairs: PairSpec[]; raw: (number | null)[] };
}

export interface Layout {
  cols: number;
  fs: number;
  stacked: boolean;
  withRound: boolean;
  /** Nur ein Kästchenpaar je Spiel (bei Satzspielen der Satzstand), wenn sonst kein Platz bleibt */
  compact: boolean;
  rowH: number;
  perCol: number;
  cw: number;
  nrW: number;
  timeW: number;
  courtW: number;
  markW: number;
  roundW: number;
  resW: number;
  pairW: number;
  scale: number;
  boxH: number;
  score: number;
}

function shortRound(label: string): string {
  return shortTeam(winAnsi(label))
    .replace(/^Runde /, 'Rd. ')
    .replace(/^Spiel um /, '');
}

const boxScale = (fs: number) => Math.min(1.15, Math.max(0.78, fs / 8.5));

const pairsOf = (l: Line, compact: boolean) => (compact ? l.short.pairs : l.row.pairs);
const rawOf = (l: Line, compact: boolean) => (compact ? l.short.raw : l.row.raw);

/** Ein Kästchenpaar für das ganze Spiel: Satzstand, gewonnene Spiele oder Endstand. */
function shortResult(row: MatchRow): Line['short'] {
  const scoring = row.tp.rules.sport.scoring;
  const cap = scoring === 'sets' ? 'Sätze' : scoring === 'agg' ? (row.pairs[0]?.cap ?? '') : '';
  const pairs: PairSpec[] = [{ cap, i: 0, w: 21 }];
  if (scoring === 'sets') {
    const n = jtNorm(coreScoring(row.tp.rules), row.raw, row.m.phase === 'ko');
    return { pairs, raw: n ? [n.lv[0][0], n.lv[0][1]] : [null, null] };
  }
  return { pairs, raw: [row.raw[0] ?? null, row.raw[1] ?? null] };
}

function resultWidth(sh: Sheet, pairs: PairSpec[], s: number): number {
  return pairs.reduce((w, p, i) => w + (p.cap ? sh.widthOf(p.cap, 5.5 * s) + 2.5 : 0) + 2 * p.w * s + 6 * s + (i > 0 ? 5 * s : 0), 0);
}

export function measure(sh: Sheet, lines: Line[], availH: number, cols: number, fs: number, stacked: boolean, withRound: boolean, compact: boolean, oneCourt: boolean, oneTour: boolean): Layout | null {
  const cw = (sh.width - (cols - 1) * COL_GAP) / cols;
  const scale = boxScale(fs);
  const boxH = Math.max(10, fs * 1.5);
  const nrW = sh.widthOf('000', fs, true) + 4;
  const timeW = sh.widthOf('00:00', fs, true) + 6;
  const courtW = oneCourt ? 0 : Math.min(fs * 6.2, Math.max(...lines.map((l) => sh.widthOf(l.court, fs * 0.9))) + 6);
  const markW = oneTour ? 0 : fs + 5;
  const roundW = withRound ? Math.min(fs * 6, Math.max(sh.widthOf('Runde', fs * 0.8, true), ...lines.map((l) => sh.widthOf(l.round, fs * 0.82))) + 6) : 0;
  const resW = Math.max(...lines.map((l) => resultWidth(sh, pairsOf(l, compact), scale)));
  const pairW = cw - nrW - timeW - courtW - markW - roundW - resW - 6;
  if (pairW < (stacked ? fs * 8 : fs * 16)) return null;

  const minRowH = stacked ? Math.max(fs * 2.42, boxH + 3) : Math.max(fs * 1.75, boxH + 3);
  const headH = fs * 1.7;
  const perCol = Math.floor((availH - headH) / minRowH);
  if (perCol < 1) return null;
  const need = Math.ceil(lines.length / cols);
  const rowH = perCol >= need ? Math.min((availH - headH) / need, stacked ? 31 : 25) : minRowH;

  // Wie viele Namen müssten gekürzt werden?
  // (ein kurzer Name überlässt dem langen seinen Platz, siehe drawLine)
  let cut = 0;
  let total = 0;
  const wOf = (s: SideName) => sh.widthOf(s.name, (s.open ? fs * 0.85 : fs) * 0.86, false);
  lines.forEach((l) => {
    total += 2;
    if (stacked) cut += (wOf(l.a) > pairW ? 1 : 0) + (wOf(l.b) > pairW ? 1 : 0);
    else if (wOf(l.a) + wOf(l.b) > pairW - fs * 1.5) cut += 2;
  });
  const frac = total ? cut / total : 0;
  const score = fs * 10 - (cut ? 6 + 40 * frac : 0) - (cols - 1) * 0.6 - (stacked ? 1.2 : 0) + (withRound ? 0.9 : 0);
  return { cols, fs, stacked, withRound, compact, rowH, perCol, cw, nrW, timeW, courtW, markW, roundW, resW, pairW, scale, boxH, score };
}

function drawBoxes(sh: Sheet, l: Line, right: number, top: number, rowH: number, L: Layout): void {
  const s = L.scale;
  const boxH = Math.min(L.boxH + 3, rowH - 3);
  const bt = top - (rowH - boxH) / 2;
  const pairs = pairsOf(l, L.compact);
  const raw = rawOf(l, L.compact);
  let cx = right - resultWidth(sh, pairs, s);
  pairs.forEach((p, pi) => {
    if (pi > 0) cx += 5 * s;
    if (p.cap) {
      sh.text(p.cap, cx, bt - boxH / 2 - 2, { size: 5.5 * s, color: C.muted });
      cx += sh.widthOf(p.cap, 5.5 * s) + 2.5;
    }
    const w = p.w * s;
    [0, 1].forEach((side) => {
      const bx = cx + side * (w + 6 * s);
      const v = raw[p.i + side];
      sh.rect(bx, bt, w, boxH, { fill: C.white, stroke: C.ink, lw: 0.6 });
      if (v !== null && v !== undefined) sh.text(String(v), bx, bt - boxH / 2 - L.fs * 0.36, { size: Math.min(L.fs + 1, boxH * 0.72), bold: true, align: 'c', maxW: w });
    });
    sh.text(':', cx + w + 3 * s, bt - boxH / 2 - 2.6, { size: 8 * s, bold: true, align: 'c' });
    cx += 2 * w + 6 * s;
  });
}

/** Zeichnet einen Namen in die Breite w und gibt die gezeichnete Breite zurück. */
function drawSide(sh: Sheet, s: SideName, x: number, base: number, w: number, fs: number): number {
  if (s.open) return sh.text(s.name, x, base, { size: fs * 0.85, color: C.muted, maxW: w, minSize: 5 });
  return sh.text(s.name, x, base, { size: fs, maxW: w, minSize: Math.max(5, fs * 0.8) });
}

export function drawColumnHead(sh: Sheet, x: number, top: number, L: Layout): void {
  const h = L.fs * 1.7;
  sh.rect(x, top, L.cw, h, { fill: C.shade });
  const base = top - h / 2 - L.fs * 0.28;
  const size = L.fs * 0.8;
  let cx = x;
  sh.text('Nr.', cx + L.nrW - 2, base, { size, bold: true, color: C.petrol, align: 'r' });
  cx += L.nrW + 4;
  sh.text('Zeit', cx, base, { size, bold: true, color: C.petrol });
  cx += L.timeW;
  if (L.courtW) {
    sh.text('Feld', cx, base, { size, bold: true, color: C.petrol });
    cx += L.courtW;
  }
  cx += L.markW;
  if (L.roundW) {
    sh.text('Runde', cx, base, { size, bold: true, color: C.petrol });
    cx += L.roundW;
  }
  sh.text('Spiel', cx, base, { size, bold: true, color: C.petrol });
  sh.text('Ergebnis', x + L.cw - 2, base, { size, bold: true, color: C.petrol, align: 'r' });
}

export function drawLine(sh: Sheet, l: Line, x: number, top: number, L: Layout): void {
  const { fs, rowH } = L;
  const mid = top - rowH / 2 - fs * 0.34;
  let cx = x;
  sh.text(l.nr, cx + L.nrW - 2, mid, { size: fs, bold: true, color: C.muted, align: 'r' });
  cx += L.nrW + 4;
  sh.text(l.time, cx, mid, { size: fs, bold: true });
  cx += L.timeW;
  if (L.courtW) {
    sh.text(l.court, cx, mid, { size: fs * 0.9, maxW: L.courtW - 4, minSize: 5 });
    cx += L.courtW;
  }
  if (L.markW) {
    const s = fs * 0.98;
    mark(sh, l.row.ti, cx, top - (rowH - s) / 2, s);
    cx += L.markW;
  }
  if (L.roundW) {
    sh.text(l.round, cx, mid, { size: fs * 0.82, color: C.muted, maxW: L.roundW - 4, minSize: 5 });
    cx += L.roundW;
  }
  if (L.stacked) {
    drawSide(sh, l.a, cx, top - rowH / 2 + fs * 0.22, L.pairW, fs);
    drawSide(sh, l.b, cx, top - rowH / 2 - fs * 0.92, L.pairW, fs);
  } else {
    const dash = fs * 1.5;
    const room = L.pairW - dash;
    const half = room / 2;
    const wA = sh.widthOf(l.a.name, l.a.open ? fs * 0.85 : fs);
    const wB = sh.widthOf(l.b.name, l.b.open ? fs * 0.85 : fs);
    // Ein kurzer Name überlässt dem langen seinen Platz
    const maxA = wA + wB <= room || wA <= half ? wA + 0.5 : wB <= half ? room - wB : half;
    const wa = drawSide(sh, l.a, cx, mid, maxA, fs);
    // Gedankenstrich direkt hinter dem ersten Namen, damit kurze Namen nicht auseinanderfallen
    sh.text('–', cx + wa + dash / 2, mid, { size: fs, color: C.muted, align: 'c' });
    drawSide(sh, l.b, cx + wa + dash, mid, L.pairW - wa - dash, fs);
  }
  drawBoxes(sh, l, x + L.cw - 1, top, rowH, L);
  sh.hline(x, x + L.cw, top - rowH, C.hair, 0.5);
}

/** Zeilen des Spielplans aus den aufbereiteten Spielen (Namen gekürzt, Kurzfassung des Ergebnisses). */
export function makeLines(doc: Doc, rows: MatchRow[]): Line[] {
  const { input, prep } = doc;
  return rows.map((row) => {
    const [a, b] = sideNames(prep.tours[row.ti], row);
    return {
      row,
      nr: String(row.nr),
      time: row.item ? fmtTime(row.item.start) : 'offen',
      court: courtLabel(input.venue, row.item),
      round: shortRound(row.round),
      a: { name: shortTeam(a.name), open: a.open },
      b: { name: shortTeam(b.name), open: b.open },
      short: shortResult(row),
    };
  });
}

function drawHead(doc: Doc, sh: Sheet, lines: Line[], cont: boolean): void {
  const v = doc.input.venue;
  const top = sh.y;
  sh.rect(sh.left, top, sh.width, 5, { fill: C.petrol });
  sh.rect(sh.left, top, 54, 5, { fill: C.yellow });
  // Logo des Veranstalters rechts oben; die Beschriftung rückt dann davor
  const lw = drawLogo(sh, doc.orgLogo, sh.right, top - 9, 120, 30);
  const rx = sh.right - (lw ? lw + 10 : 0);
  sh.text(programOf(doc), rx, top - 15, { size: 7, color: C.muted, align: 'r' });
  sh.text(cont ? 'Spielplan, Fortsetzung' : 'Spielplan', rx, top - 25, { size: 8, bold: true, color: C.petrol, align: 'r' });
  sh.text(v.title || 'Spielplan', sh.left, top - 25, { size: 17, bold: true, maxW: sh.width - 190 - (lw ? lw + 10 : 0), minSize: 10 });
  const info = [fmtDate(v.date), v.hall, `Hallenzeit ${v.start}–${v.end} Uhr`, `${lines.length} ${lines.length === 1 ? 'Spiel' : 'Spiele'}`];
  if (v.courts === 1) info.push(`alle auf ${winAnsi(v.courtNames[0] ?? '') || 'Feld 1'}`);
  sh.text(info.filter(Boolean).join('  ·  '), sh.left, top - 38, { size: 8, color: C.muted, maxW: sh.width });
  sh.y = top - 46;

  // Legende der Turniere (nur bei mehreren nötig, bei einem als Untertitel)
  const plans = doc.input.plans;
  if (plans.length > 0) {
    let x = sh.left;
    let y = sh.y;
    plans.forEach((tp, ti) => {
      const label = winAnsi(tp.label);
      const w = (plans.length > 1 ? 12 : 0) + sh.widthOf(label, 8, true) + 14;
      if (x + w > sh.right + 12 && x > sh.left) {
        x = sh.left;
        y -= 12;
      }
      if (plans.length > 1) mark(sh, ti, x, y, 8);
      sh.text(label, x + (plans.length > 1 ? 12 : 0), y - 7, { size: 8, bold: true, maxW: sh.width });
      x += w;
    });
    sh.y = y - 14;
  }
}

export function drawSchedule(doc: Doc): void {
  const { input, prep } = doc;
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, doc.opts.orientation === 'landscape');
  sh.section = 'Spielplan';
  sh.newPage();

  const lines = makeLines(doc, prep.rows);

  drawHead(doc, sh, lines, false);
  if (lines.length === 0) {
    sh.text('Für diesen Tag sind noch keine Spiele geplant.', sh.left, sh.y - 14, { size: 10, color: C.muted });
    sh.finish(runTitle(input.venue), footOf(doc));
    return;
  }

  const oneCourt = input.venue.courts === 1;
  const oneTour = input.plans.length === 1;
  const availFirst = sh.y - sh.bottom - 2;

  // Beste Aufteilung für ein Blatt suchen
  const search = (compact: boolean): Layout | null => {
    let found: Layout | null = null;
    for (let cols = 1; cols <= 3; cols++) {
      for (let fs = MAX_FS; fs >= MIN_FS - 0.001; fs -= 0.25) {
        for (const stacked of [false, true]) {
          for (const withRound of [true, false]) {
            const L = measure(sh, lines, availFirst, cols, fs, stacked, withRound, compact, oneCourt, oneTour);
            if (!L || L.perCol * cols < lines.length) continue;
            if (!found || L.score > found.score) found = L;
          }
        }
      }
    }
    return found;
  };
  let best = search(false);
  // Wird es mit allen Teilergebnissen (Sätze, n. E.) zu klein, reicht ein Kästchenpaar je Spiel
  const canShrink = lines.some((l) => l.row.pairs.length > 1);
  if (canShrink && (!best || best.fs < 7.5)) {
    const tight = search(true);
    if (tight && (!best || tight.fs >= best.fs + 0.75)) best = tight;
  }
  // Passt es selbst klein nicht auf ein Blatt: kleinste Schrift, größte Fassung, Rest auf Folgeseiten
  if (!best) {
    let cap = 0;
    for (let cols = 1; cols <= 3; cols++) {
      for (const stacked of [false, true]) {
        const L = measure(sh, lines, availFirst, cols, MIN_FS, stacked, false, true, oneCourt, oneTour);
        if (L && L.perCol * cols > cap) {
          cap = L.perCol * cols;
          best = L;
        }
      }
    }
  }
  if (!best) {
    sh.text('Der Spielplan passt in dieser Form nicht auf das Blatt.', sh.left, sh.y - 14, { size: 10, color: C.muted });
    sh.finish(runTitle(input.venue), footOf(doc));
    return;
  }

  const L = best;
  const headH = L.fs * 1.7;
  let i = 0;
  let first = true;
  while (i < lines.length) {
    if (!first) {
      sh.newPage();
      // Folgeseite: eigener Kopf statt der schmalen Laufzeile
      sh.y = sh.H - sh.mt;
      drawHead(doc, sh, lines, true);
    }
    const top = sh.y;
    const avail = top - sh.bottom - 2;
    const perCol = first ? Math.min(L.perCol, Math.ceil(lines.length / L.cols)) : Math.max(1, Math.floor((avail - headH) / L.rowH));
    // Spalten gleichmäßig füllen, solange alles auf dieses Blatt passt
    const left = lines.length - i;
    const fill = left <= perCol * L.cols ? Math.ceil(left / L.cols) : perCol;
    for (let c = 0; c < L.cols && i < lines.length; c++) {
      const x = sh.left + c * (L.cw + COL_GAP);
      drawColumnHead(sh, x, top, L);
      for (let r = 0; r < fill && i < lines.length; r++, i++) drawLine(sh, lines[i], x, top - headH - r * L.rowH, L);
      if (c > 0) sh.vline(x - COL_GAP / 2, top, top - headH - fill * L.rowH, C.hair, 0.5);
    }
    first = false;
  }

  // Bei Folgeseiten keine Laufzeile von Sheet.finish über den eigenen Kopf zeichnen
  const n = sh.pages.length;
  sh.pages.forEach((p, k) => {
    sh.page = p;
    const fy = sh.mb - 16;
    sh.hline(sh.left, sh.right, fy + 9, C.hair, 0.5);
    sh.text(`${runTitle(input.venue)}  ·  ${footOf(doc)}`, sh.left, fy, { size: 6.5, color: C.muted, maxW: sh.width * 0.8 });
    sh.text(`Seite ${k + 1} von ${n}`, sh.right, fy, { size: 6.5, color: C.muted, align: 'r' });
  });
}

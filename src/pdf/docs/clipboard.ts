/**
 * Klemmbrett: je Turnier ein A4-Blatt mit allem, was am Spielfeldrand gebraucht wird –
 * Spielplan mit Ergebniskästchen, Tabelle(n) zum Mitschreiben und QR-Code zur Handy-Ansicht.
 * Schriftgröße, Spalten und Zeilenform werden so gewählt, dass alles auf ein Blatt passt;
 * nur wenn das selbst klein nicht geht, läuft der Spielplan auf einer Folgeseite weiter.
 */
import { playTimeLabel, pointsLabel } from '../../engine/rules';
import { fmtDate } from '../../engine/time';
import type { TourModel } from '../model';
import { drawQr } from '../qrDraw';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { drawLogo, emptyPage, footOf, mark, programOf, runTitle, toursFor } from './common';
import type { Doc } from './common';
import { COL_GAP, MAX_FS, MIN_FS, drawColumnHead, drawLine, makeLines, measure } from './schedule';
import type { Layout, Line } from './schedule';

/** Unter dieser Größe wird nicht mehr auf ein Blatt gezwungen, sondern umgebrochen. */
const FIT_MIN_FS = 7;
const QR_SIZE = 84;
const SECTION_H = 15;
const GAP = 10;

/* ------------------------------------------------------------------ */
/* Kopf                                                                */
/* ------------------------------------------------------------------ */

/** Kurze Adresse für die Beschriftung unter dem QR-Code. */
const shortUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

function drawHead(doc: Doc, sh: Sheet, tm: TourModel, lines: Line[], cont: boolean): void {
  const v = doc.input.venue;
  const url = doc.opts.liveUrl;
  const top = sh.y;
  sh.rect(sh.left, top, sh.width, 5, { fill: C.petrol });
  sh.rect(sh.left, top, 54, 5, { fill: C.yellow });

  // rechts: QR-Code zur Handy-Ansicht, links davon das Logo des Veranstalters
  let right = sh.right;
  let rightBottom = top - 9;
  if (url && !cont) {
    const qTop = top - 11;
    drawQr(sh.page, url, right - QR_SIZE, qTop, QR_SIZE, { quiet: 2, dark: C.ink, border: C.line });
    sh.text('Ergebnisse live', right - QR_SIZE / 2, qTop - QR_SIZE - 9, { size: 7.5, bold: true, align: 'c' });
    sh.text(shortUrl(url), right - QR_SIZE - 14, qTop - QR_SIZE - 17, { size: 5.8, color: C.muted, align: 'c', maxW: QR_SIZE + 28, minSize: 4.5 });
    right -= QR_SIZE + 12;
    rightBottom = qTop - QR_SIZE - 20;
  }
  const lw = drawLogo(sh, doc.orgLogo, right, top - 11, 118, url && !cont ? 56 : 34);
  if (lw) right -= lw + 12;
  const textW = right - sh.left;

  sh.text(programOf(doc), sh.left, top - 15, { size: 7, color: C.muted, maxW: textW });
  sh.text(cont ? 'Klemmbrett, Fortsetzung' : 'Klemmbrett', sh.left + Math.min(textW - 70, sh.widthOf(programOf(doc), 7) + 12), top - 15, { size: 7, bold: true, color: C.petrol, maxW: 90 });
  sh.text(v.title || 'Turnier', sh.left, top - 32, { size: 16, bold: true, maxW: textW, minSize: 10 });
  const info = [fmtDate(v.date), winAnsi(v.hall), `Hallenzeit ${v.start}–${v.end} Uhr`].filter(Boolean).join('  ·  ');
  sh.text(info, sh.left, top - 45, { size: 8, color: C.muted, maxW: textW });

  // Turnierzeile in der Kennfarbe des Turniers
  const ty = top - 52;
  mark(sh, tm.ti, sh.left, ty, 12);
  sh.text(winAnsi(tm.tp.label), sh.left + 18, ty - 10, { size: 12, bold: true, maxW: textW - 18, minSize: 8 });
  const groups = tm.core.groups.length;
  const sub = [
    `${tm.core.tn.length} Mannschaften`,
    groups > 1 ? `${groups} Staffeln` : '',
    `${lines.length} ${lines.length === 1 ? 'Spiel' : 'Spiele'}`,
    winAnsi(playTimeLabel(tm.tp.rules)),
    winAnsi(pointsLabel(tm.tp.rules)),
  ].filter(Boolean);
  sh.text(sub.join('  ·  '), sh.left + 18, ty - 22, { size: 7.5, color: C.muted, maxW: textW - 18 });
  const leftBottom = ty - 28;

  sh.y = Math.min(leftBottom, rightBottom) - 6;
}

function section(sh: Sheet, title: string, note?: string): void {
  const w = sh.text(title, sh.left, sh.y - 10, { size: 9.5, bold: true, color: C.petrol });
  if (note) sh.text(note, sh.left + w + 8, sh.y - 10, { size: 7, color: C.muted, maxW: sh.width - w - 8 });
  sh.y -= SECTION_H;
}

/* ------------------------------------------------------------------ */
/* Tabelle zum Mitschreiben                                            */
/* ------------------------------------------------------------------ */

interface TCol {
  key: string;
  label: string;
  w: number;
}

function tableCols(tm: TourModel, width: number, fs: number, sh: Sheet): TCol[] {
  const sport = tm.tp.rules.sport;
  const lv = sport.levels[0];
  const lvName = lv ? winAnsi(lv.name) : 'Tore';
  const u = Math.max(fs * 2.1, sh.widthOf('Beg.', fs * 0.8, true) + 4);
  const defs: TCol[] = [
    { key: 'rk', label: 'Pl.', w: fs * 2.3 },
    { key: 'nm', label: 'Mannschaft', w: 0 },
    { key: 'sp', label: sport.scoring === 'agg' ? 'Beg.' : 'Sp', w: u },
    { key: 'w', label: 'S', w: u },
  ];
  if (tm.tp.rules.params.allowDraw) defs.push({ key: 'd', label: 'U', w: u });
  defs.push(
    { key: 'l', label: 'N', w: u },
    { key: 'v0', label: lvName, w: Math.max(fs * 4.6, sh.widthOf(lvName, fs * 0.8, true) + 6) },
    { key: 'd0', label: 'Diff.', w: fs * 3.2 },
    { key: 'pts', label: 'Pkt.', w: fs * 3.2 },
  );
  const fixed = defs.reduce((sum, d) => sum + d.w, 0);
  return defs.map((d) => (d.key === 'nm' ? { ...d, w: width - fixed } : d));
}

const tableRowH = (fs: number) => Math.max(14, fs * 1.85);
const headRowH = (fs: number) => fs * 1.75;
/** Mindestbreite der Namensspalte, damit Schulnamen lesbar bleiben. */
const MIN_NAME_W = 92;

/** Zwei Staffeln nebeneinander, wenn die Namen dann noch Platz haben; sonst untereinander. */
function sideBySide(sh: Sheet, tm: TourModel, fs: number): boolean {
  if (tm.core.groups.length < 2) return false;
  const half = (sh.width - COL_GAP) / 2;
  return (tableCols(tm, half, fs, sh).find((c) => c.key === 'nm')?.w ?? 0) >= MIN_NAME_W;
}

/** Höhe aller Tabellen eines Turniers bei Schriftgröße fs. */
function tablesHeight(sh: Sheet, tm: TourModel, fs: number): number {
  const rowH = tableRowH(fs);
  const groups = tm.core.groups;
  const step = sideBySide(sh, tm, fs) ? 2 : 1;
  const label = groups.length > 1 ? fs * 1.5 : 0;
  let h = 0;
  for (let g = 0; g < groups.length; g += step) {
    const rows = Math.max(...groups.slice(g, g + step).map((t) => t.length));
    h += label + headRowH(fs) + rows * rowH + (g + step < groups.length ? GAP : 0);
  }
  return h;
}

function drawTable(sh: Sheet, tm: TourModel, g: number, x: number, top: number, width: number, fs: number): number {
  const cols = tableCols(tm, width, fs, sh);
  const rowH = tableRowH(fs);
  const hh = headRowH(fs);
  let y = top;
  if (tm.core.groups.length > 1) {
    sh.text(winAnsi(tm.core.gn[g] ?? `Staffel ${g + 1}`), x, y - fs * 1.05, { size: fs * 0.95, bold: true });
    if (tm.hasResults && !tm.res.done[g]) sh.text('Zwischenstand', x + width, y - fs * 1.05, { size: fs * 0.75, color: C.muted, align: 'r' });
    y -= fs * 1.5;
  }
  sh.rect(x, y, width, hh, { fill: C.shade });
  let cx = x;
  cols.forEach((c) => {
    const base = y - hh / 2 - fs * 0.28;
    if (c.key === 'nm') sh.text(c.label, cx + 3, base, { size: fs * 0.8, bold: true, color: C.petrol, maxW: c.w - 4 });
    else sh.text(c.label, cx, base, { size: fs * 0.8, bold: true, color: C.petrol, align: 'c', maxW: c.w });
    cx += c.w;
  });
  y -= hh;
  const yTop = y;
  const any = tm.res.tables[g]?.some((r) => r.sp > 0) ?? false;
  tm.core.groups[g].forEach((_, i) => {
    const base = y - rowH / 2 - fs * 0.34;
    let tx = x;
    cols.forEach((c) => {
      // Ohne Ergebnis bleiben die Zahlen leer: zum Eintragen von Hand. Die Mannschaften stehen immer drin.
      const raw = tm.cells[`t${tm.ti}_g${g}r${i}_${c.key}`] ?? '';
      const value = c.key === 'nm' || any ? raw : '';
      if (value) {
        if (c.key === 'nm') sh.text(value, tx + 3, base, { size: fs, maxW: c.w - 6, minSize: Math.max(5.5, fs * 0.78) });
        else sh.text(value.replace(/\*$/, ''), tx, base, { size: fs, bold: c.key === 'pts' || c.key === 'rk', align: 'c', maxW: c.w, minSize: 5 });
      }
      tx += c.w;
    });
    y -= rowH;
    sh.hline(x, x + width, y, C.line, 0.5);
  });
  // senkrechte Linien: Kästchen zum Ausfüllen
  let vx = x;
  cols.forEach((c, k) => {
    if (k > 0) sh.vline(vx, yTop + hh, y, C.hair, 0.5);
    vx += c.w;
  });
  sh.rect(x, yTop + hh, width, yTop + hh - y, { stroke: C.line, lw: 0.6 });
  return top - y;
}

function drawTables(sh: Sheet, tm: TourModel, fs: number): void {
  const groups = tm.core.groups;
  const two = sideBySide(sh, tm, fs);
  const step = two ? 2 : 1;
  const w = two ? (sh.width - COL_GAP) / 2 : sh.width;
  for (let g = 0; g < groups.length; g += step) {
    const top = sh.y;
    const h1 = drawTable(sh, tm, g, sh.left, top, w, fs);
    const h2 = two && g + 1 < groups.length ? drawTable(sh, tm, g + 1, sh.left + w + COL_GAP, top, w, fs) : 0;
    sh.y = top - Math.max(h1, h2) - (g + step < groups.length ? GAP : 0);
  }
}

/* ------------------------------------------------------------------ */
/* Restplatz: Endplatzierung und Notizen                               */
/* ------------------------------------------------------------------ */

/** Füllt freien Platz unten: Endplatzierung zum Eintragen (bzw. eingetragen) und Notizzeilen. */
function drawExtras(sh: Sheet, tm: TourModel): void {
  const places = tm.res.places;
  const rowH = 17;
  const cols = places.length > 6 ? 3 : places.length > 3 ? 2 : 1;
  const per = Math.ceil(places.length / cols);
  const placesH = places.length ? GAP + SECTION_H + per * rowH : 0;
  if (places.length && sh.y - placesH >= sh.bottom + 4) {
    sh.y -= GAP;
    section(sh, 'Endplatzierung', tm.res.played === tm.res.total && tm.res.total > 0 ? undefined : 'zum Eintragen');
    const cw = sh.width / cols;
    const top = sh.y;
    places.forEach((p, i) => {
      const x = sh.left + Math.floor(i / per) * cw;
      const r = i % per;
      const base = top - r * rowH - 12;
      sh.text(`${p.p}.`, x + 18, base, { size: 9.5, bold: true, color: C.petrol, align: 'r' });
      if (p.t >= 0) sh.text(tm.core.tn[p.t], x + 24, base, { size: 9.5, bold: p.p <= 3, maxW: cw - 34 });
      sh.hline(x + 22, x + cw - 10, top - (r + 1) * rowH + 2, C.line, 0.5);
    });
    sh.y = top - per * rowH;
  }
  // Notizen, solange mindestens zwei Zeilen Platz haben
  const lineH = 18;
  const room = Math.floor((sh.y - GAP - SECTION_H - sh.bottom - 6) / lineH);
  if (room < 2) return;
  sh.y -= GAP;
  section(sh, 'Notizen', 'Verwarnungen, Verletzungen, Abweichungen vom Plan');
  for (let i = 0; i < Math.min(room, 8); i++) {
    sh.y -= lineH;
    sh.hline(sh.left, sh.right, sh.y, C.line, 0.5);
  }
}

/* ------------------------------------------------------------------ */
/* Spielplan                                                           */
/* ------------------------------------------------------------------ */

/** Zeichnet die Zeilen from..to in Spalten ab top; gibt die belegte Höhe zurück. */
function drawGrid(sh: Sheet, lines: Line[], from: number, perCol: number, L: Layout, top: number): number {
  const headH = L.fs * 1.7;
  const left = lines.length - from;
  const fill = left <= perCol * L.cols ? Math.ceil(left / L.cols) : perCol;
  let i = from;
  for (let c = 0; c < L.cols && i < lines.length; c++) {
    const x = sh.left + c * (L.cw + COL_GAP);
    drawColumnHead(sh, x, top, L);
    for (let r = 0; r < fill && i < lines.length; r++, i++) drawLine(sh, lines[i], x, top - headH - r * L.rowH, L);
    if (c > 0) sh.vline(x - COL_GAP / 2, top, top - headH - fill * L.rowH, C.hair, 0.5);
  }
  return headH + fill * L.rowH;
}

interface Fit {
  L: Layout;
  tableFs: number;
}

/** Größte Fassung, bei der Spielplan und Tabellen zusammen in avail passen. */
function findFit(sh: Sheet, tm: TourModel, lines: Line[], avail: number, oneCourt: boolean, minFs: number): Fit | null {
  const canShrink = lines.some((l) => l.row.pairs.length > 1);
  for (let fs = MAX_FS; fs >= minFs - 0.001; fs -= 0.25) {
    const tableFs = Math.min(9.5, Math.max(7, fs * 0.95));
    const schedAvail = avail - SECTION_H - (tm.core.groups.length ? SECTION_H + GAP + tablesHeight(sh, tm, tableFs) : 0);
    if (schedAvail <= 0) continue;
    let best: Layout | null = null;
    for (const compact of canShrink && fs < 8 ? [false, true] : [false]) {
      for (let cols = 1; cols <= 2; cols++) {
        for (const stacked of [false, true]) {
          for (const withRound of [true, false]) {
            const L = measure(sh, lines, schedAvail, cols, fs, stacked, withRound, compact, oneCourt, true);
            if (!L || L.perCol * cols < lines.length) continue;
            if (!best || L.score > best.score) best = L;
          }
        }
      }
    }
    if (best) return { L: best, tableFs };
  }
  return null;
}

function drawTournament(doc: Doc, sh: Sheet, tm: TourModel): void {
  const v = doc.input.venue;
  const lines = makeLines(doc, tm.rows);
  sh.section = winAnsi(tm.tp.label);
  sh.newPage();
  // jedes Turnier beginnt mit vollem Kopf ganz oben (keine schmale Laufzeile)
  sh.y = sh.H - sh.mt;
  drawHead(doc, sh, tm, lines, false);

  if (lines.length === 0) {
    sh.text('Für dieses Turnier sind noch keine Spiele geplant.', sh.left, sh.y - 14, { size: 10, color: C.muted });
    return;
  }

  const courts = new Set(lines.map((l) => (l.row.item ? `${l.row.item.court}/${l.row.item.span}` : '-')));
  const oneCourt = v.courts === 1 || courts.size === 1;
  const avail = sh.y - sh.bottom - 2;
  const courtNote = oneCourt && lines[0]?.row.item ? `alle Spiele auf ${lines[0].court}` : undefined;

  const fit = findFit(sh, tm, lines, avail, oneCourt, FIT_MIN_FS) ?? findFit(sh, tm, lines, avail, oneCourt, MIN_FS);
  if (fit) {
    section(sh, 'Spielplan', courtNote);
    sh.y -= drawGrid(sh, lines, 0, fit.L.perCol, fit.L, sh.y) + GAP;
    if (tm.core.groups.length) {
      section(sh, tm.core.groups.length > 1 ? 'Tabellen' : 'Tabelle', tm.hasResults ? 'Stand der eingetragenen Ergebnisse' : 'zum Mitschreiben');
      drawTables(sh, tm, fit.tableFs);
    }
    drawExtras(sh, tm);
    return;
  }

  // Passt es selbst klein nicht: Spielplan in kleinster Fassung über mehrere Seiten, Tabellen danach
  let L: Layout | null = null;
  for (let cols = 2; cols >= 1 && !L; cols--) {
    for (const stacked of [false, true]) {
      const c = measure(sh, lines, avail - SECTION_H, cols, MIN_FS, stacked, false, true, oneCourt, true);
      if (c && (!L || c.perCol * c.cols > L.perCol * L.cols)) L = c;
    }
  }
  if (!L) {
    sh.text('Der Spielplan passt in dieser Form nicht auf das Blatt.', sh.left, sh.y - 14, { size: 10, color: C.muted });
    return;
  }
  section(sh, 'Spielplan', courtNote);
  const headH = L.fs * 1.7;
  let i = 0;
  while (i < lines.length) {
    const room = Math.max(1, Math.floor((sh.y - sh.bottom - 2 - headH) / L.rowH));
    const n = Math.min(lines.length - i, room * L.cols);
    sh.y -= drawGrid(sh, lines, i, room, L, sh.y);
    i += n;
    if (i < lines.length) {
      sh.newPage();
      sh.y = sh.H - sh.mt;
      drawHead(doc, sh, tm, lines, true);
    }
  }
  sh.y -= GAP;
  if (tm.core.groups.length) {
    const tableFs = 8;
    if (sh.y - SECTION_H - tablesHeight(sh, tm, tableFs) < sh.bottom) {
      sh.newPage();
      sh.y = sh.H - sh.mt;
      drawHead(doc, sh, tm, lines, true);
    }
    section(sh, tm.core.groups.length > 1 ? 'Tabellen' : 'Tabelle', tm.hasResults ? 'Stand der eingetragenen Ergebnisse' : 'zum Mitschreiben');
    drawTables(sh, tm, tableFs);
  }
}

export function drawClipboard(doc: Doc): void {
  const tours = toursFor(doc);
  if (tours.length === 0) {
    emptyPage(doc, 'Es ist noch kein Turnier angelegt.');
    return;
  }
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, false);
  tours.forEach((tm) => drawTournament(doc, sh, tm));

  // Fußzeile selbst zeichnen: jede Seite hat ihren eigenen Kopf, keine schmale Laufzeile
  const n = sh.pages.length;
  sh.pages.forEach((p, k) => {
    sh.page = p;
    const fy = sh.mb - 16;
    sh.hline(sh.left, sh.right, fy + 9, C.hair, 0.5);
    sh.text(`${runTitle(doc.input.venue)}  ·  ${footOf(doc)}`, sh.left, fy, { size: 6.5, color: C.muted, maxW: sh.width * 0.8 });
    sh.text(`Seite ${k + 1} von ${n}`, sh.right, fy, { size: 6.5, color: C.muted, align: 'r' });
  });
}

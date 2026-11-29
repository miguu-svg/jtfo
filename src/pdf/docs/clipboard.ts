/**
 * Klemmbrett: je Turnier ein A4-Blatt mit allem, was am Spielfeldrand gebraucht wird –
 * Hinweise der Turnierleitung, Spielplan mit Ergebniskästchen, Kreuztabelle zum Ausrechnen,
 * Endplatzierung, Logo des Veranstalters und QR-Code zur Handy-Ansicht.
 *
 * Schriftgröße, Spalten und Zeilenform werden so gewählt, dass alles auf ein Blatt passt.
 * Geht das selbst klein nicht, bekommt jede Staffel ein eigenes Blatt (die Finalrunde ebenso);
 * erst wenn auch das nicht reicht, läuft der Spielplan über mehrere Seiten.
 */
import { jtNorm } from '../../engine/core/standings-core.js';
import { coreScoring, playTimeLabel, pointsLabel } from '../../engine/rules';
import { fmtDate } from '../../engine/time';
import type { TourModel } from '../model';
import { drawQr } from '../qrDraw';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { drawLogo, drawNotes, emptyPage, footOf, mark, notesFor, programOf, runTitle, toursFor } from './common';
import type { Doc } from './common';
import { COL_GAP, MAX_FS, MIN_FS, drawColumnHead, drawLine, makeLines, measure } from './schedule';
import type { Layout, Line } from './schedule';

/** Unter dieser Größe wird nicht mehr auf ein Blatt gezwungen, sondern geteilt. */
const FIT_MIN_FS = 7;
const QR_SIZE = 84;
const SECTION_H = 15;
const GAP = 10;

/* ------------------------------------------------------------------ */
/* Kopf                                                                */
/* ------------------------------------------------------------------ */

/** Kurze Adresse für die Beschriftung unter dem QR-Code. */
const shortUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Kopf eines Blatts; part benennt den Teil, wenn ein Turnier auf mehrere Blätter verteilt ist. */
function drawHead(doc: Doc, sh: Sheet, tm: TourModel, lines: Line[], part: string, cont: boolean): void {
  const v = doc.input.venue;
  const url = doc.opts.liveUrl;
  const top = sh.y;
  sh.rect(sh.left, top, sh.width, 5, { fill: C.petrol });
  sh.rect(sh.left, top, 54, 5, { fill: C.yellow });

  // rechts: QR-Code zur Handy-Ansicht, links davon das Logo des Veranstalters
  let right = sh.right;
  let rightBottom = top - 9;
  const qr = url && !cont;
  if (qr) {
    const qTop = top - 11;
    drawQr(sh.page, url, right - QR_SIZE, qTop, QR_SIZE, { quiet: 2, dark: C.ink, border: C.line });
    sh.text('Ergebnisse live', right - QR_SIZE / 2, qTop - QR_SIZE - 9, { size: 7.5, bold: true, align: 'c' });
    sh.text(shortUrl(url), right - QR_SIZE - 14, qTop - QR_SIZE - 17, { size: 5.8, color: C.muted, align: 'c', maxW: QR_SIZE + 28, minSize: 4.5 });
    right -= QR_SIZE + 12;
    rightBottom = qTop - QR_SIZE - 20;
  }
  const lw = drawLogo(sh, doc.orgLogo, right, top - 11, 118, qr ? 56 : 34);
  if (lw) right -= lw + 12;
  const textW = right - sh.left;

  const label = [cont ? 'Klemmbrett, Fortsetzung' : 'Klemmbrett', part].filter(Boolean).join(' · ');
  const pw = sh.text(programOf(doc), sh.left, top - 15, { size: 7, color: C.muted, maxW: textW * 0.6 });
  sh.text(label, sh.left + pw + 12, top - 15, { size: 7, bold: true, color: C.petrol, maxW: textW - pw - 12 });
  sh.text(v.title || 'Turnier', sh.left, top - 32, { size: 16, bold: true, maxW: textW, minSize: 10 });
  const info = [fmtDate(v.date), winAnsi(v.hall), `Zeitrahmen ${v.start}–${v.end} Uhr`].filter(Boolean).join('  ·  ');
  sh.text(info, sh.left, top - 45, { size: 8, color: C.muted, maxW: textW });

  // Turnierzeile in der Kennfarbe des Turniers
  const ty = top - 52;
  mark(sh, tm.ti, sh.left, ty, 12);
  sh.text(winAnsi(tm.tp.label), sh.left + 18, ty - 10, { size: 12, bold: true, maxW: textW - 18, minSize: 8 });
  const groups = tm.core.groups.length;
  const sub = [
    `${tm.core.tn.length} Mannschaften`,
    groups > 1 ? `${groups} Staffeln` : '',
    `${lines.length} ${lines.length === 1 ? 'Spiel' : 'Spiele'}${part ? ' auf diesem Blatt' : ''}`,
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
/* Kreuztabelle zum Ausrechnen                                         */
/* ------------------------------------------------------------------ */

interface XCol {
  key: 'v0' | 'd0' | 'pts' | 'rk';
  label: string;
  w: number;
}

interface XLayout {
  fs: number;
  rowH: number;
  headH: number;
  numW: number;
  nameW: number;
  cellW: number;
  sums: XCol[];
}

/** Mindestbreite der Namensspalte, damit Schulnamen lesbar bleiben. */
const MIN_NAME_W = 84;

const xRowH = (fs: number) => Math.max(14, fs * 1.9);
const xHeadH = (fs: number) => fs * 1.9;

function crossLayout(sh: Sheet, tm: TourModel, g: number, width: number, fs: number): XLayout | null {
  const n = tm.core.groups[g].length;
  const lv = tm.tp.rules.sport.levels[0];
  const lvName = lv ? winAnsi(lv.name) : 'Tore';
  const hs = fs * 0.78;
  const ratio = tm.tp.rules.sport.pointsAsRatio;
  // Summenspalten breit genug zum Schreiben von Hand („12:7“); wird es eng, die knappe Fassung
  const sumsFor = (hand: boolean): XCol[] => [
    { key: 'v0', label: lvName, w: Math.max(hand ? 40 : fs * 4.2, sh.widthOf(lvName, hs, true) + 6) },
    { key: 'd0', label: 'Diff.', w: Math.max(hand ? 30 : fs * 3, sh.widthOf('Diff.', hs, true) + 6) },
    { key: 'pts', label: 'Pkt.', w: Math.max(hand ? (ratio ? 38 : 28) : fs * (ratio ? 4.2 : 2.9), sh.widthOf('Pkt.', hs, true) + 6) },
    { key: 'rk', label: 'Platz', w: Math.max(hand ? 28 : fs * 2.9, sh.widthOf('Platz', hs, true) + 6) },
  ];
  const numW = fs * 1.9;
  // doppelte Runde: zwei Ergebnisse je Zelle
  const twice = tm.tp.structure.format === 'rr2';
  const minCell = twice ? Math.max(fs * 4.6, 40) : Math.max(fs * 2.9, 24);
  const maxCell = twice ? 66 : 40;
  const longest = Math.max(...tm.core.groups[g].map((t) => sh.widthOf(tm.core.tn[t] ?? '', fs))) + 8;
  for (const hand of [true, false]) {
    const sums = sumsFor(hand);
    const room = width - numW - sums.reduce((s, c) => s + c.w, 0);
    if ((room - MIN_NAME_W) / n < minCell) continue;
    // Namen bekommen so viel wie nötig, die Ergebniszellen wachsen bis zur Höchstbreite, der Rest geht an die Namen
    const nameW = Math.max(MIN_NAME_W, Math.min(longest, room - n * minCell));
    const cell = Math.min(maxCell, (room - nameW) / n);
    return { fs, rowH: xRowH(fs), headH: xHeadH(fs), numW, nameW: room - n * cell, cellW: cell, sums };
  }
  return null;
}

function crossHeight(sh: Sheet, tm: TourModel, groups: number[], fs: number): number | null {
  let h = 0;
  for (let k = 0; k < groups.length; k++) {
    const g = groups[k];
    if (!crossLayout(sh, tm, g, sh.width, fs)) return null;
    const label = tm.core.groups.length > 1 ? fs * 1.55 : 0;
    h += label + xHeadH(fs) + tm.core.groups[g].length * xRowH(fs) + (k < groups.length - 1 ? GAP : 0);
  }
  return h;
}

/** Ergebnisse der Staffel g aus Sicht der Zeilenmannschaft: "a-b" -> ["2:1", …]. */
function groupScores(tm: TourModel, g: number): Map<string, string[]> {
  const sc = coreScoring(tm.tp.rules);
  const out = new Map<string, string[]>();
  const add = (k: string, s: string) => out.set(k, [...(out.get(k) ?? []), s]);
  tm.rows.forEach((row) => {
    const m = row.m;
    if (m.phase !== 'group' || m.group !== g || m.a === null || m.b === null) return;
    const n = jtNorm(sc, row.raw, false);
    const lv = n?.lv[0];
    add(`${m.a}-${m.b}`, lv ? `${lv[0]}:${lv[1]}` : '');
    add(`${m.b}-${m.a}`, lv ? `${lv[1]}:${lv[0]}` : '');
  });
  return out;
}

function drawCross(sh: Sheet, tm: TourModel, g: number, x: number, top: number, width: number, fs: number): number {
  const L = crossLayout(sh, tm, g, width, fs) as XLayout;
  const teams = tm.core.groups[g];
  const n = teams.length;
  const hs = fs * 0.78;
  let y = top;
  if (tm.core.groups.length > 1) {
    sh.text(winAnsi(tm.core.gn[g] ?? `Staffel ${g + 1}`), x, y - fs * 1.08, { size: fs * 0.98, bold: true });
    if (tm.hasResults && !tm.res.done[g]) sh.text('Zwischenstand', x + width, y - fs * 1.08, { size: fs * 0.75, color: C.muted, align: 'r' });
    y -= fs * 1.55;
  }
  const cellsX = x + L.numW + L.nameW;
  const sumsX = cellsX + n * L.cellW;

  // Kopf: Nummern der Gegner, dann die Spalten zum Ausrechnen
  sh.rect(x, y, width, L.headH, { fill: C.shade });
  const hb = y - L.headH / 2 - fs * 0.3;
  sh.text('Mannschaft', x + L.numW + 2, hb, { size: hs, bold: true, color: C.petrol, maxW: L.nameW - 4 });
  for (let j = 0; j < n; j++) sh.text(String(j + 1), cellsX + j * L.cellW, hb, { size: fs * 0.9, bold: true, color: C.petrol, align: 'c', maxW: L.cellW });
  let sx = sumsX;
  L.sums.forEach((c) => {
    sh.text(c.label, sx, hb, { size: hs, bold: true, color: C.petrol, align: 'c', maxW: c.w });
    sx += c.w;
  });
  y -= L.headH;
  const bodyTop = y;

  const scores = groupScores(tm, g);
  const table = tm.res.tables[g] ?? [];
  const any = table.some((r) => r.sp > 0);
  const twice = tm.tp.structure.format === 'rr2';

  teams.forEach((team, i) => {
    const rowTop = y;
    const base = rowTop - L.rowH / 2 - fs * 0.34;
    sh.text(String(i + 1), x + L.numW / 2, base, { size: fs, bold: true, color: C.muted, align: 'c' });
    sh.text(tm.core.tn[team] ?? '', x + L.numW + 2, base, { size: fs, maxW: L.nameW - 6, minSize: Math.max(5.5, fs * 0.78) });
    for (let j = 0; j < n; j++) {
      const cx = cellsX + j * L.cellW;
      if (j === i) {
        sh.rect(cx, rowTop, L.cellW, L.rowH, { fill: C.shade });
        continue;
      }
      const list = scores.get(`${team}-${teams[j]}`) ?? [];
      const slots = twice ? 2 : 1;
      for (let s = 0; s < slots; s++) {
        const sw = L.cellW / slots;
        const v = list[s] ?? '';
        if (v) sh.text(v, cx + s * sw, base, { size: fs * 0.95, bold: true, align: 'c', maxW: sw, minSize: 5 });
        // leise Doppelpunkte als Schreibhilfe
        else sh.text(':', cx + s * sw, base + fs * 0.05, { size: fs, color: C.line, align: 'c', maxW: sw });
      }
      if (twice) sh.vline(cx + L.cellW / 2, rowTop - 3, rowTop - L.rowH + 3, C.hair, 0.4);
    }
    // Summen aus der Wertung, sobald Ergebnisse da sind; sonst leer zum Ausrechnen
    const ri = table.findIndex((r) => r.t === team);
    let cx = sumsX;
    L.sums.forEach((c) => {
      const raw = any && ri >= 0 ? (tm.cells[`t${tm.ti}_g${g}r${ri}_${c.key}`] ?? '') : '';
      const v = raw.replace(/\*$/, '');
      if (v) sh.text(v, cx, base, { size: fs, bold: c.key === 'pts' || c.key === 'rk', align: 'c', maxW: c.w, minSize: 5 });
      cx += c.w;
    });
    y -= L.rowH;
    sh.hline(x, x + width, y, C.line, 0.5);
  });

  // Gitter: dünn zwischen den Ergebniszellen, kräftiger vor den Summen
  sh.vline(cellsX, bodyTop + L.headH, y, C.line, 0.6);
  for (let j = 1; j < n; j++) sh.vline(cellsX + j * L.cellW, bodyTop + L.headH, y, C.hair, 0.5);
  sh.vline(sumsX, bodyTop + L.headH, y, C.ink, 0.8);
  sx = sumsX;
  L.sums.forEach((c, k) => {
    if (k > 0) sh.vline(sx, bodyTop + L.headH, y, C.hair, 0.5);
    sx += c.w;
  });
  sh.rect(x, bodyTop + L.headH, width, bodyTop + L.headH - y, { stroke: C.line, lw: 0.6 });
  return top - y;
}

function drawCrosses(sh: Sheet, tm: TourModel, groups: number[], fs: number): void {
  groups.forEach((g, k) => {
    const h = drawCross(sh, tm, g, sh.left, sh.y, sh.width, fs);
    sh.y -= h + (k < groups.length - 1 ? GAP : 0);
  });
}

/* ------------------------------------------------------------------ */
/* Restplatz: Endplatzierung und Notizen                               */
/* ------------------------------------------------------------------ */

/** Füllt freien Platz unten: Endplatzierung zum Eintragen (bzw. eingetragen) und Notizzeilen. */
function drawExtras(sh: Sheet, tm: TourModel, withPlaces: boolean): void {
  const places = withPlaces ? tm.res.places : [];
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
  crossFs: number;
}

/** Größte Fassung, bei der Spielplan und Kreuztabellen zusammen in avail passen. */
function findFit(sh: Sheet, tm: TourModel, lines: Line[], groups: number[], avail: number, oneCourt: boolean, minFs: number): Fit | null {
  const canShrink = lines.some((l) => l.row.pairs.length > 1);
  for (let fs = MAX_FS; fs >= minFs - 0.001; fs -= 0.25) {
    const crossFs = Math.min(9.5, Math.max(6.5, fs * 0.95));
    const ch = groups.length ? crossHeight(sh, tm, groups, crossFs) : 0;
    if (ch === null) continue;
    const schedAvail = avail - (lines.length ? SECTION_H : 0) - (groups.length ? SECTION_H + GAP + ch : 0);
    if (lines.length === 0) {
      // nur Kreuztabellen: kein Spielplan zu setzen
      if (schedAvail >= 0) return { L: null as unknown as Layout, crossFs };
      continue;
    }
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
    if (best) return { L: best, crossFs };
  }
  return null;
}

/** Ein Blatt: Kopf, Hinweise, Spielplan, Kreuztabellen, Rest. */
interface PagePlan {
  lines: Line[];
  groups: number[];
  part: string;
  places: boolean;
}

function startPage(doc: Doc, sh: Sheet, tm: TourModel, plan: PagePlan, first: boolean): void {
  sh.newPage();
  // jedes Blatt beginnt mit vollem Kopf ganz oben (keine schmale Laufzeile)
  sh.y = sh.H - sh.mt;
  drawHead(doc, sh, tm, plan.lines, plan.part, !first);
  const h = drawNotes(sh, notesFor(doc, tm.tp.cfg.id), sh.left, sh.y, sh.width, 3);
  if (h) sh.y -= h + 8;
}

function fitPage(doc: Doc, sh: Sheet, tm: TourModel, plan: PagePlan, oneCourt: boolean, notesH: number, minFs: number): Fit | null {
  // Höhe des Kopfs wie in drawHead: mit QR-Code 121, sonst 86
  const headH = doc.opts.liveUrl ? 121 : 86;
  const avail = sh.H - sh.mt - headH - (notesH ? notesH + 8 : 0) - sh.bottom - 2;
  return findFit(sh, tm, plan.lines, plan.groups, avail, oneCourt, minFs);
}

/** Ein eigenständiges Blatt (auch je Staffel): voller Kopf mit QR-Code, es kann an ein eigenes Feld gehen. */
function drawPlanned(doc: Doc, sh: Sheet, tm: TourModel, plan: PagePlan, fit: Fit, oneCourt: boolean): void {
  startPage(doc, sh, tm, plan, true);
  const courtNote = oneCourt && plan.lines[0]?.row.item ? `alle Spiele auf ${plan.lines[0].court}` : undefined;
  if (plan.lines.length) {
    section(sh, plan.part === 'Finalrunde' ? 'Spielplan der Finalrunde' : 'Spielplan', courtNote);
    sh.y -= drawGrid(sh, plan.lines, 0, fit.L.perCol, fit.L, sh.y) + GAP;
  }
  if (plan.groups.length) {
    section(sh, plan.groups.length > 1 ? 'Kreuztabellen' : 'Kreuztabelle', tm.hasResults ? 'Stand der eingetragenen Ergebnisse' : 'Ergebnisse eintragen, Summen und Platz ausrechnen');
    drawCrosses(sh, tm, plan.groups, fit.crossFs);
  }
  drawExtras(sh, tm, plan.places);
}

function notesHeight(doc: Doc, sh: Sheet, tm: TourModel): number {
  // Probezeichnung auf einer Wegwerfseite wäre teuer; die Höhe folgt aus drawNotes' Rechnung
  const notes = notesFor(doc, tm.tp.cfg.id);
  if (!notes.length) return 0;
  const size = 8;
  const lead = size * 1.3;
  const textW = sh.width - 8 - (sh.widthOf('Hinweise', size * 0.92, true) + 10) - 5 - 8;
  let lines = 0;
  let shown = 0;
  for (const n of notes) {
    if (lines + 1 > 3) break;
    const w = sh.wrap(winAnsi(n.text.trim().replace(/\s+/g, ' ')), textW, size, !!n.pinned).length;
    lines += Math.min(w, 3 - lines);
    shown++;
    if (lines >= 3) break;
  }
  return lines * lead + 10 - (lead - size) + (notes.length - shown > 0 ? lead * 0.85 : 0);
}

function drawTournament(doc: Doc, sh: Sheet, tm: TourModel): void {
  const v = doc.input.venue;
  const lines = makeLines(doc, tm.rows);
  sh.section = winAnsi(tm.tp.label);
  const allGroups = tm.core.groups.map((_, g) => g);

  if (lines.length === 0) {
    startPage(doc, sh, tm, { lines, groups: [], part: '', places: false }, true);
    sh.text('Für dieses Turnier sind noch keine Spiele geplant.', sh.left, sh.y - 14, { size: 10, color: C.muted });
    return;
  }

  const courts = new Set(lines.map((l) => (l.row.item ? `${l.row.item.court}/${l.row.item.span}` : '-')));
  const oneCourt = v.courts === 1 || courts.size === 1;
  const notesH = notesHeight(doc, sh, tm);

  // 1. alles auf ein Blatt
  const whole: PagePlan = { lines, groups: allGroups, part: '', places: true };
  const fit = fitPage(doc, sh, tm, whole, oneCourt, notesH, FIT_MIN_FS) ?? fitPage(doc, sh, tm, whole, oneCourt, notesH, MIN_FS);
  if (fit) {
    drawPlanned(doc, sh, tm, whole, fit, oneCourt);
    return;
  }

  // 2. je Staffel ein Blatt, die Finalrunde ebenso
  if (allGroups.length > 1) {
    const plans: PagePlan[] = allGroups.map((g) => ({
      lines: lines.filter((l) => l.row.m.phase === 'group' && l.row.m.group === g),
      groups: [g],
      part: winAnsi(tm.core.gn[g] ?? `Staffel ${g + 1}`),
      places: false,
    }));
    const ko = lines.filter((l) => l.row.m.phase !== 'group');
    if (ko.length) plans.push({ lines: ko, groups: [], part: 'Finalrunde', places: true });
    else plans[plans.length - 1].places = true;
    const fits = plans.map((p) => fitPage(doc, sh, tm, p, oneCourt, notesH, FIT_MIN_FS) ?? fitPage(doc, sh, tm, p, oneCourt, notesH, MIN_FS));
    if (fits.every(Boolean)) {
      plans.forEach((p, k) => drawPlanned(doc, sh, tm, p, fits[k] as Fit, oneCourt));
      return;
    }
  }

  // 3. Spielplan in kleinster Fassung über mehrere Seiten, Kreuztabellen danach
  const plan: PagePlan = { lines, groups: allGroups, part: '', places: true };
  startPage(doc, sh, tm, plan, true);
  const avail = sh.y - sh.bottom - 2;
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
  section(sh, 'Spielplan', oneCourt && lines[0]?.row.item ? `alle Spiele auf ${lines[0].court}` : undefined);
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
      drawHead(doc, sh, tm, lines, '', true);
    }
  }
  sh.y -= GAP;
  // Kreuztabellen: so viele aufs Blatt wie passen, sonst neues Blatt
  allGroups.forEach((g) => {
    let fs = 8;
    while (fs > 6 && !crossLayout(sh, tm, g, sh.width, fs)) fs -= 0.5;
    if (!crossLayout(sh, tm, g, sh.width, fs)) return;
    const h = (crossHeight(sh, tm, [g], fs) ?? 0) + SECTION_H;
    if (sh.y - h < sh.bottom) {
      sh.newPage();
      sh.y = sh.H - sh.mt;
      drawHead(doc, sh, tm, lines, '', true);
    }
    section(sh, 'Kreuztabelle', tm.hasResults ? 'Stand der eingetragenen Ergebnisse' : 'Ergebnisse eintragen, Summen und Platz ausrechnen');
    drawCrosses(sh, tm, [g], fs);
    sh.y -= GAP;
  });
  drawExtras(sh, tm, true);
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
    sh.footer(`${runTitle(doc.input.venue)}  ·  ${footOf(doc)}`, k, n);
  });
}

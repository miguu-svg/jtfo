/**
 * Schiedsrichterkarten: vier Karten je A4-Blatt (A6), eine je Spiel.
 * Mit Feldern für das Ergebnis, den Sieger, die Fairness je Mannschaft, die Fair-Play-Mannschaft des Spiels,
 * die beste Spielerin / den besten Spieler (bei Sportarten mit Tor auch Torhüterin / Torwart) und –
 * wenn Live läuft – einem QR-Code für den Spielbericht per Handy.
 */
import { hasKeeper } from '../../live/inbox';
import { fmtDate, fmtTime } from '../../engine/time';
import type { MatchRow } from '../model';
import { drawQr } from '../qrDraw';
import { A4, C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { courtLabel, emptyPage, rowsFor, sideNames, tColor } from './common';
import type { Doc } from './common';

const CW = A4.w / 2;
const CH = A4.h / 2;
const PAD = 17;

function cutMarks(sh: Sheet): void {
  const dash = { dashArray: [3, 3], thickness: 0.5, color: C.line };
  sh.page.drawLine({ start: { x: CW, y: 10 }, end: { x: CW, y: A4.h - 10 }, ...dash });
  sh.page.drawLine({ start: { x: 10, y: CH }, end: { x: A4.w - 10, y: CH }, ...dash });
}

/** Schreiblinie mit Beschriftung davor; gibt die x-Position hinter der Linie zurück. */
function writeLine(sh: Sheet, label: string, x: number, base: number, lineTo: number, size = 7.5): void {
  const w = sh.text(label, x, base, { size, color: C.muted });
  sh.hline(x + w + 4, lineTo, base - 2, C.ink, 0.6);
}

/**
 * Fairness je Mannschaft: Note 1 (sehr fair) bis 5 (unfair) zum Ankreuzen.
 * Gibt die verbrauchte Höhe zurück.
 */
function fairnessBlock(sh: Sheet, names: string[], x: number, top: number, right: number): number {
  sh.text('Fairness', x, top - 8, { size: 8, bold: true });
  const hintX = x + sh.widthOf('Fairness', 8, true) + 6;
  sh.text('Note ankreuzen: 1 sehr fair bis 5 unfair', hintX, top - 8, { size: 6.5, color: C.muted, maxW: right - hintX });
  const box = 12;
  const gap = 5;
  const gridW = 5 * box + 4 * gap;
  const gx = right - gridW;
  names.forEach((name, i) => {
    const rowTop = top - 14 - i * (box + 5);
    sh.text(name, x, rowTop - box + 3, { size: 8, maxW: gx - x - 8, minSize: 6 });
    for (let n = 0; n < 5; n++) {
      const bx = gx + n * (box + gap);
      sh.rect(bx, rowTop, box, box, { fill: C.white, stroke: C.ink, lw: 0.6 });
      sh.text(String(n + 1), bx + box / 2, rowTop - box + 3.2, { size: 6, color: C.muted, align: 'c' });
    }
  });
  return 14 + names.length * (box + 5) + 2;
}

/** „Fair-Play-Mannschaft dieses Spiels“ mit je einem Kästchen vor beiden Mannschaften. Gibt die Höhe zurück. */
function fairPickRow(sh: Sheet, names: string[], x: number, top: number, right: number): number {
  const label = 'Fair-Play-Mannschaft';
  sh.text(label, x, top - 9, { size: 8, bold: true });
  const lx = x + sh.widthOf(label, 8, true) + 8;
  const box = 9.5;
  const slot = (right - lx) / 2;
  names.forEach((name, i) => {
    const bx = lx + i * slot;
    sh.rect(bx, top - 1.5, box, box, { fill: C.white, stroke: C.ink, lw: 0.6 });
    sh.text(name, bx + box + 4, top - 9, { size: 7.5, maxW: slot - box - 10, minSize: 5.5 });
  });
  return 16;
}

function awardRow(sh: Sheet, title: string, x: number, top: number, w: number): number {
  sh.text(title, x, top - 8, { size: 8, bold: true, maxW: w });
  const base = top - 27;
  const boxW = 30;
  const nrLabel = sh.widthOf('Nr.', 7.5) + 4;
  writeLine(sh, 'Mannschaft', x, base, x + w - boxW - nrLabel - 8);
  sh.text('Nr.', x + w - boxW - nrLabel, base, { size: 7.5, color: C.muted });
  sh.rect(x + w - boxW, base + 13, boxW, 18, { fill: C.white, stroke: C.ink, lw: 0.7 });
  return 38;
}

function drawCard(doc: Doc, sh: Sheet, row: MatchRow, ox: number, oy: number): void {
  const v = doc.input.venue;
  const tm = doc.prep.tours[row.ti];
  const x = ox + PAD;
  const w = CW - 2 * PAD;
  const right = x + w;
  let y = oy - PAD; // Oberkante des nächsten Inhalts

  // Kopf: Veranstaltung, Farbband
  sh.text([winAnsi(v.title), fmtDate(v.date, false)].filter(Boolean).join(', '), x, y - 7, { size: 7, color: C.muted, maxW: w - 78 });
  sh.text('Schiedsrichterkarte', right, y - 7, { size: 7, bold: true, color: C.petrol, align: 'r' });
  y -= 12;
  sh.rect(x, y, w, 4, { fill: tColor(row.ti) });
  y -= 12;

  // Spielnummer groß, rechts Zeit und Feld
  sh.text('Spiel', x, y - 9, { size: 8, color: C.muted });
  sh.text(String(row.nr), x, y - 40, { size: 36, bold: true });
  sh.text(row.item ? `${fmtTime(row.item.start)} Uhr` : 'Zeit offen', right, y - 19, { size: 19, bold: true, align: 'r' });
  sh.text(courtLabel(v, row.item), x + 70, y - 37, { size: 12, bold: true, align: 'r', maxW: w - 70, minSize: 8 });
  y -= 50;

  // Turnier und Runde
  const tw = sh.text(winAnsi(row.tp.label), x, y - 9, { size: 9.5, bold: true, maxW: w * 0.68, minSize: 7 });
  const round = row.m.phase === 'ko' || tm.core.groups.length > 1 ? winAnsi(row.m.label) : row.round;
  sh.text(round, x + tw + 8, y - 9, { size: 8.5, color: C.muted, maxW: w - tw - 8, minSize: 6 });
  y -= 15;
  sh.hline(x, right, y, C.ink, 0.8);
  y -= 6;

  // Mannschaften mit Ergebnisfeldern: je Wertung (Endstand, Sätze, n. E.) eine Spalte
  const [a, b] = sideNames(tm, row);
  const boxW = row.pairs.length > 3 ? 22 : 28;
  const boxH = 25;
  const gap = 5;
  const gridW = row.pairs.length * boxW + (row.pairs.length - 1) * gap;
  const gx = right - gridW;
  const mainCap = row.tp.rules.sport.scoring === 'sets' ? 'Satz' : 'Endstand';
  row.pairs.forEach((p, i) => {
    const cap = p.cap || mainCap;
    sh.text(cap, gx + i * (boxW + gap) + boxW / 2, y - 6.5, { size: 6, color: C.muted, align: 'c' });
  });
  y -= 10;
  const nameW = gx - x - 8;
  [a, b].forEach((s, si) => {
    const top = y - si * (boxH + 5);
    const base = top - boxH / 2 - 4;
    if (s.open) {
      // Paarung steht noch nicht fest: Platzhalter und Schreiblinie für den Namen
      sh.text(s.name, x, top - 7, { size: 7, color: C.muted, maxW: nameW });
      sh.hline(x, x + nameW, top - boxH + 3, C.ink, 0.6);
    } else {
      const lines = sh.wrap(s.name, nameW, 12, true);
      if (lines.length <= 1) sh.text(s.name, x, base, { size: 12, bold: true, maxW: nameW, minSize: 8 });
      else {
        // lange Schulnamen zweizeilig statt abgeschnitten
        const two = sh.wrap(s.name, nameW, 10, true);
        sh.text(two[0], x, top - 10, { size: 10, bold: true, maxW: nameW, minSize: 7 });
        sh.text(two.slice(1).join(' '), x, top - 21, { size: 10, bold: true, maxW: nameW, minSize: 7 });
      }
    }
    row.pairs.forEach((_, i) => sh.rect(gx + i * (boxW + gap), top, boxW, boxH, { fill: C.white, stroke: C.ink, lw: 0.8 }));
  });
  y -= 2 * boxH + 5 + 14;

  writeLine(sh, 'Sieger', x, y - 6, right, 8);
  y -= 18;
  sh.hline(x, right, y, C.hair, 0.6);
  y -= 8;

  // Fairness je Mannschaft (bei offener Paarung: leere Zeilen zum Eintragen)
  const names = [a, b].map((s) => (s.open ? 'Mannschaft:' : s.name));
  y -= fairnessBlock(sh, names, x, y, right);
  y -= fairPickRow(sh, [a, b].map((s, i) => (s.open ? `${i + 1}. Mannschaft` : s.name)), x, y, right);
  sh.hline(x, right, y, C.hair, 0.6);
  y -= 8;

  // Auszeichnungen: von Hand eintragen oder per Handy abstimmen
  // Mit laufender Übertragung: QR-Code zum Spielbericht per Handy (Ergebnis, Fairness, Beste)
  const report = doc.opts.reportUrl ? doc.opts.reportUrl(row.m.id, row.nr) : '';
  const url = report || (doc.opts.voteUrl ? doc.opts.voteUrl(row.nr) : '');
  const qr = url ? 76 : 0;
  const aw = w - (qr ? qr + 10 : 0);
  const blockTop = y;
  let used = awardRow(sh, 'Beste Spielerin / bester Spieler', x, y, aw);
  if (hasKeeper(row.tp.cfg.sport)) used += awardRow(sh, 'Beste Torhüterin / bester Torwart', x, y - used, aw);
  if (qr) {
    drawQr(sh.page, url, right - qr, blockTop + 2, qr, { quiet: 2, dark: C.ink });
    sh.text(report ? 'Spielbericht per Handy' : 'Per Handy abstimmen', right - qr / 2, blockTop - qr - 5, { size: 6.5, bold: true, align: 'c' });
    used = Math.max(used, qr + 12);
  }
  y -= used + 4;

  // Unterschrift am unteren Kartenrand
  const foot = oy - CH + PAD;

  // Der Platz dazwischen gehört den Bemerkungen
  const notesBottom = foot + 38;
  if (y - notesBottom >= 44) {
    sh.hline(x, right, y, C.hair, 0.6);
    sh.text('Bemerkungen', x, y - 12, { size: 8, bold: true });
    const hintX = x + sh.widthOf('Bemerkungen', 8, true) + 6;
    sh.text('Verwarnungen, Verletzungen, Proteste', hintX, y - 12, { size: 6.5, color: C.muted, maxW: right - hintX });
    for (let ly = y - 32; ly >= notesBottom; ly -= 18) sh.hline(x, right, ly, C.line, 0.5);
  }
  writeLine(sh, 'Unterschrift Schiedsgericht', x, foot + 16, right, 7.5);
  const cw = sh.creditWidth(5.2, true);
  sh.text('Karte nach dem Spiel bei der Turnierleitung abgeben.', x, foot + 2, { size: 6, color: C.muted, maxW: w - cw - 10 });
  sh.credit(right, foot + 2, { align: 'r', size: 5.2, short: true });
}

export function drawRefCards(doc: Doc): void {
  const rows = rowsFor(doc);
  if (rows.length === 0) {
    emptyPage(doc, 'Für diesen Tag sind noch keine Spiele geplant.');
    return;
  }
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, false);
  rows.forEach((row, i) => {
    const slot = i % 4;
    if (slot === 0) {
      sh.newPage();
      cutMarks(sh);
    }
    drawCard(doc, sh, row, (slot % 2) * CW, A4.h - Math.floor(slot / 2) * CH);
  });
}

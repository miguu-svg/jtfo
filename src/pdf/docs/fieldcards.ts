/**
 * Feldkarten: je Spielfeld ein A4-Schild quer zum Aufhängen oder Auslegen – „Feld 1“, „Feld 2“ …
 * aus der Entfernung lesbar. Dazu: welche Turniere auf dem Feld spielen (mit Kennfarbe, Zeitraum,
 * Anzahl Spiele), auf Wunsch der QR-Code zum Live-Stand, das Logo des Veranstalters und klein Spielstand.
 * Spielt nur ein Turnier auf dem Feld, trägt der Rand dessen Kennfarbe; sonst Nacht.
 */
import { fmtDate, fmtTime } from '../../engine/time';
import { drawQr } from '../qrDraw';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { courtName, drawLogo, emptyPage, mark, programOf, tColor } from './common';
import type { Doc } from './common';

interface OnCourt {
  ti: number;
  label: string;
  games: number;
  first: number;
  last: number;
}

/** Turniere je Feld aus dem Zeitplan (ein Spiel über zwei Felder zählt auf beiden). */
function tournamentsOn(doc: Doc, court: number): OnCourt[] {
  const plans = doc.input.plans;
  const byT = new Map<string, OnCourt>();
  const only = doc.opts.tId;
  doc.input.schedule.items.forEach((it) => {
    if (court < it.court || court >= it.court + Math.max(1, it.span)) return;
    if (only && it.tId !== only) return;
    const ti = plans.findIndex((tp) => tp.cfg.id === it.tId);
    if (ti < 0) return;
    const cur = byT.get(it.tId) ?? { ti, label: winAnsi(plans[ti].label), games: 0, first: it.start, last: it.end };
    cur.games += 1;
    cur.first = Math.min(cur.first, it.start);
    cur.last = Math.max(cur.last, it.end);
    byT.set(it.tId, cur);
  });
  return [...byT.values()].sort((a, b) => a.first - b.first || a.ti - b.ti);
}

/** "Feld 12" -> ["Feld", "12"]; ohne Nummer am Ende: [name, ""]. */
function splitName(name: string): [string, string] {
  const m = /^(.*?)\s*(\d{1,3})$/.exec(name.trim());
  return m && m[1] ? [m[1], m[2]] : ['', name.trim()];
}

/** Größte Schrift, bei der der Name in höchstens zwei Zeilen in die Fläche passt, ohne ein Wort zu trennen. */
function fitName(sh: Sheet, name: string, maxW: number, maxH: number): { lines: string[]; size: number } {
  const words = winAnsi(name).split(' ').filter(Boolean);
  for (let size = 170; size >= 30; size -= 4) {
    if (words.some((w) => sh.widthOf(w, size, true) > maxW)) continue;
    const lines = sh.wrap(name, maxW, size, true);
    const widest = Math.max(...lines.map((l) => sh.widthOf(l, size, true)));
    if (lines.length <= 2 && widest <= maxW && lines.length * size * 1.02 <= maxH) return { lines, size };
  }
  return { lines: sh.wrap(name, maxW, 30, true).slice(0, 2), size: 30 };
}

export function drawFieldCards(doc: Doc): void {
  const v = doc.input.venue;
  const courts = Math.max(0, v.courts);
  if (courts === 0) {
    emptyPage(doc, 'Es sind noch keine Spielfelder angelegt.');
    return;
  }
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, true);
  const url = doc.opts.liveUrl;
  const W = sh.W;
  const H = sh.H;
  const band = 24;
  const left = band + 34;
  const right = W - 44;

  for (let c = 0; c < courts; c++) {
    const name = courtName(v, c);
    const on = tournamentsOn(doc, c);
    // Ist ein Turnier gewählt, entfallen Felder, auf denen es nicht spielt
    if (doc.opts.tId && on.length === 0) continue;
    sh.newPage();
    const color = on.length === 1 ? tColor(on[0].ti) : C.petrol;

    // Kennfarbe als Rand links, oben ein Streifen Türkis wie auf allen Dokumenten
    sh.rect(0, H, band, H, { fill: color });
    sh.rect(band, H, 70, 6, { fill: C.yellow });

    // Kopf: Veranstaltung, Datum, Spielort; rechts das Logo des Veranstalters
    const lw = drawLogo(sh, doc.orgLogo, right, H - 26, 140, 44);
    const headW = right - left - (lw ? lw + 20 : 0);
    sh.text(winAnsi(v.title) || 'Turnier', left, H - 50, { size: 17, bold: true, maxW: headW, minSize: 11 });
    sh.text([fmtDate(v.date), winAnsi(v.hall)].filter(Boolean).join('  ·  '), left, H - 68, { size: 11.5, color: C.muted, maxW: headW });
    sh.hline(left, right, H - 84, C.hair, 0.8);

    // Feldname so groß wie möglich: „Feld“ klein, die Nummer riesig
    const areaTop = H - 96;
    const footTop = 162;
    const areaH = areaTop - footTop;
    const [prefix, num] = splitName(name);
    if (prefix && num) {
      const capK = 0.718;
      const ns = Math.min(330, (areaH - 18) / capK);
      const ps = Math.round(ns * 0.34);
      const base = footTop + (areaH - ns * capK) / 2;
      const pw = sh.text(prefix, left - ps * 0.04, base, { size: ps, bold: true, color: C.muted, maxW: right - left - sh.widthOf(num, ns, true) - 20, minSize: 24 });
      sh.text(num, left + pw + ps * 0.3, base - ns * 0.012, { size: ns, bold: true, color: C.ink });
    } else {
      const fit = fitName(sh, name || `Feld ${c + 1}`, right - left, areaH - 10);
      const lead = fit.size * 1.02;
      const blockH = (fit.lines.length - 1) * lead + fit.size * 0.72;
      const first = footTop + (areaH + blockH) / 2 - fit.size * 0.72;
      fit.lines.forEach((l, i) => sh.text(l, left, first - i * lead, { size: fit.size, bold: true, maxW: right - left, minSize: 24 }));
    }

    // Fuß: welche Turniere hier spielen; rechts der QR-Code zum Live-Stand
    sh.hline(left, right, footTop, C.ink, 1.2);
    const qr = url ? 96 : 0;
    if (url) {
      drawQr(sh.page, url, right - qr, footTop - 10, qr, { quiet: 2, dark: C.ink, border: C.line });
      sh.text('Ergebnisse live', right - qr / 2, footTop - 10 - qr - 12, { size: 9, bold: true, align: 'c' });
    }
    const listW = right - left - (qr ? qr + 24 : 0);
    sh.text(on.length ? 'Auf diesem Feld' : 'Auf diesem Feld sind keine Spiele geplant.', left, footTop - 20, { size: 10, bold: !on.length, color: C.muted });
    const rowH = on.length > 3 ? 20 : 25;
    on.slice(0, 4).forEach((t, i) => {
      const base = footTop - 44 - i * rowH;
      const s = rowH > 20 ? 14 : 12;
      mark(sh, t.ti, left, base + s * 0.82, s);
      const when = `${fmtTime(t.first)}–${fmtTime(t.last)} Uhr  ·  ${t.games} ${t.games === 1 ? 'Spiel' : 'Spiele'}`;
      const ww = sh.widthOf(when, s * 0.8);
      sh.text(when, left + listW, base, { size: s * 0.8, color: C.muted, align: 'r' });
      sh.text(t.label, left + s + 8, base, { size: s * 1.05, bold: true, maxW: listW - s - 8 - ww - 16, minSize: 8 });
    });
    if (on.length > 4) sh.text(`und ${on.length - 4} weitere`, left + 22, footTop - 44 - 4 * rowH, { size: 9, color: C.muted });

    // ganz unten: Programm und Absender
    sh.text(programOf(doc), left, 22, { size: 7, color: C.muted, maxW: (right - left) / 2 - 20 });
    sh.credit(right, 22, { align: 'r', size: 6.5 });
  }
  if (sh.pages.length === 0) emptyPage(doc, 'Auf keinem Feld spielt das gewählte Turnier.');
}

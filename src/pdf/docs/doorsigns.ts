/**
 * Kabinenschilder: je Mannschaft eine A4-Seite quer mit großem Schulnamen,
 * Platz für die Kabinennummer und – falls hochgeladen – dem Logo der Schule.
 */
import type { PDFImage } from 'pdf-lib';
import { fmtDate } from '../../engine/time';
import { logoKey } from '../../ui/logos';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { emptyPage, tColor, toursFor } from './common';
import type { Doc } from './common';

/** data:-URL -> Bytes; null, wenn es keine eingebettete PNG- oder JPEG-Datei ist. */
function decodeDataUrl(url: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(?:png|jpe?g));base64,([A-Za-z0-9+/=\s]+)$/i.exec(url);
  if (!m) return null;
  try {
    const bin = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime: m[1].toLowerCase(), bytes };
  } catch {
    return null;
  }
}

async function embedLogo(doc: Doc, url: string | undefined): Promise<PDFImage | null> {
  if (!url) return null;
  const d = decodeDataUrl(url);
  if (!d) return null;
  try {
    return d.mime === 'image/png' ? await doc.pdf.embedPng(d.bytes) : await doc.pdf.embedJpg(d.bytes);
  } catch {
    return null; // beschädigte Datei: Schild ohne Logo
  }
}

/** Größte Schrift, bei der der Name in höchstens drei Zeilen in die Fläche passt. */
function fitName(sh: Sheet, name: string, maxW: number, maxH: number): { lines: string[]; size: number } {
  for (let size = 120; size >= 26; size -= 2) {
    const lines = sh.wrap(name, maxW, size, true);
    const widest = Math.max(...lines.map((l) => sh.widthOf(l, size, true)));
    if (lines.length <= 3 && widest <= maxW && lines.length * size * 1.08 <= maxH) return { lines, size };
  }
  const lines = sh.wrap(name, maxW, 26, true).slice(0, 3);
  return { lines, size: 26 };
}

export async function drawDoorSigns(doc: Doc): Promise<void> {
  const tours = toursFor(doc);
  const v = doc.input.venue;
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, true);
  const cache = new Map<string, PDFImage | null>();
  let pages = 0;

  for (const tm of tours) {
    for (let t = 0; t < tm.core.tn.length; t++) {
      const name = tm.core.tn[t];
      const key = logoKey(tm.tp.cfg.teams[t] ?? name);
      if (!cache.has(key)) cache.set(key, await embedLogo(doc, doc.opts.logos?.[key]));
      const logo = cache.get(key) ?? null;

      sh.newPage();
      // jede Seite ist ein eigenes Schild: keine Laufzeile, voller Rand
      pages++;
      const W = sh.W;
      const H = sh.H;
      const m = 44;
      const color = tColor(tm.ti);

      // Farbband oben mit Veranstaltung und Datum
      sh.rect(0, H, W, 46, { fill: color });
      sh.text(winAnsi(v.title) || 'Turnier', m, H - 29, { size: 17, bold: true, color: C.white, maxW: W - 2 * m - 190, minSize: 10 });
      sh.text(fmtDate(v.date), W - m, H - 29, { size: 13, color: C.white, align: 'r' });

      // "Kabine" mit Feld für die Nummer; rechts das Logo
      const rowTop = H - 46 - 34;
      const rowH = 118;
      sh.text('Kabine', m, rowTop - 62, { size: 64, bold: true, color: C.muted });
      const kw = sh.widthOf('Kabine', 64, true);
      sh.rect(m + kw + 22, rowTop - 2, 128, 86, { fill: C.white, stroke: C.ink, lw: 2 });
      if (logo) {
        const maxW = 230;
        const maxH = rowH + 10;
        const k = Math.min(maxW / logo.width, maxH / logo.height);
        const lw = logo.width * k;
        const lh = logo.height * k;
        sh.page.drawImage(logo, { x: W - m - lw, y: rowTop + 6 - lh, width: lw, height: lh });
      }

      // Fußbereich: Turnier, Halle
      const footTop = 112;
      sh.hline(m, W - m, footTop, C.ink, 1.2);
      sh.rect(m, footTop - 18, 14, 14, { fill: color });
      sh.text(String(tm.ti + 1), m + 7, footTop - 28.5, { size: 10, bold: true, color: C.white, align: 'c' });
      sh.text(winAnsi(tm.tp.label), m + 24, footTop - 31, { size: 24, bold: true, maxW: W - 2 * m - 24, minSize: 14 });
      const sub = [winAnsi(v.hall), tm.core.groups.length > 1 ? staffel(tm.core.groups, tm.core.gn, t) : ''].filter(Boolean).join('  ·  ');
      if (sub) sh.text(sub, m + 24, footTop - 52, { size: 13, color: C.muted, maxW: W - 2 * m - 24 });
      sh.text('Jugend trainiert für Olympia & Paralympics', W - m, 30, { size: 8, color: C.muted, align: 'r' });

      // Schulname: so groß wie möglich, mittig in der freien Fläche
      const areaTop = rowTop - rowH - 6;
      const areaH = areaTop - footTop - 16;
      const fit = fitName(sh, name, W - 2 * m, areaH);
      const lead = fit.size * 1.08;
      const blockH = fit.lines.length * lead;
      const first = areaTop - (areaH - blockH) / 2 - fit.size * 0.8;
      fit.lines.forEach((line, i) => sh.text(line, m, first - i * lead, { size: fit.size, bold: true, maxW: W - 2 * m, minSize: 20 }));
    }
  }
  if (pages === 0) emptyPage(doc, 'Es sind noch keine Mannschaften eingetragen.');
}

function staffel(groups: number[][], names: string[], team: number): string {
  const g = groups.findIndex((list) => list.includes(team));
  return g >= 0 ? winAnsi(names[g] ?? '') : '';
}

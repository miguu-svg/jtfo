/**
 * Aushang für die Halle: eine A4-Seite mit großem QR-Code zum Live-Stand.
 * Schwarzweiß-tauglich; der Code steht dunkel auf weiß mit breiter Ruhezone.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import qrcode from 'qrcode-generator';
import type { Venue } from '../engine/types';
import { fmtDate } from '../engine/time';
import { A4, C } from './sheet';
import { slug, winAnsi } from './winansi';

export async function buildQrPoster(venue: Venue, url: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(`${venue.title} – Live-Stand`));
  pdf.setLanguage('de-DE');
  const page = pdf.addPage([A4.w, A4.h]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const center = (text: string, y: number, size: number, font = regular, color = C.ink) => {
    let t = winAnsi(text);
    let s = size;
    // lange Titel verkleinern statt abschneiden
    while (font.widthOfTextAtSize(t, s) > A4.w - 96 && s > 11) s -= 1;
    while (font.widthOfTextAtSize(t, s) > A4.w - 96 && t.length > 8) t = `${t.slice(0, -2).trimEnd()}…`;
    page.drawText(t, { x: (A4.w - font.widthOfTextAtSize(t, s)) / 2, y, size: s, font, color });
  };

  // Kopf: gelbe Marke und dunkle Linie wie im Turnierplan
  page.drawRectangle({ x: 48, y: A4.h - 60, width: 70, height: 6, color: C.yellow });
  page.drawRectangle({ x: 118, y: A4.h - 60, width: A4.w - 166, height: 6, color: C.petrol });

  center(venue.title || 'Turnier', A4.h - 130, 34, bold);
  center([fmtDate(venue.date), venue.hall].filter(Boolean).join(', '), A4.h - 158, 14, regular, C.muted);
  center('Ergebnisse live auf dem Handy', A4.h - 222, 24, bold);

  // QR-Code
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const size = 330;
  const cell = size / (n + quiet * 2);
  const left = (A4.w - size) / 2;
  const top = A4.h - 262;
  page.drawRectangle({ x: left, y: top - size, width: size, height: size, color: C.white, borderColor: C.line, borderWidth: 0.75 });
  for (let r = 0; r < n; r++) {
    let run = 0;
    for (let c = 0; c <= n; c++) {
      const dark = c < n && qr.isDark(r, c);
      if (dark) run++;
      else if (run) {
        // leicht überlappen, damit zwischen den Feldern keine Haarlinien entstehen
        page.drawRectangle({ x: left + (quiet + c - run) * cell, y: top - (quiet + r + 1) * cell, width: run * cell + 0.2, height: cell + 0.2, color: C.ink });
        run = 0;
      }
    }
  }

  center('Mit der Handy-Kamera scannen.', top - size - 46, 18, bold);
  center('Du siehst die laufenden Spiele, alle Ergebnisse und die Tabellen. Eine Anmeldung ist nicht nötig.', top - size - 70, 12, regular, C.muted);
  center(url, top - size - 104, 12, bold);
  if (/^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)) {
    center('Diese Adresse ist nur im WLAN der Halle erreichbar.', top - size - 122, 11, regular, C.muted);
  }

  page.drawLine({ start: { x: 48, y: 60 }, end: { x: A4.w - 48, y: 60 }, thickness: 0.75, color: C.line });
  page.drawText(winAnsi('Jugend trainiert für Olympia & Paralympics, Wertung nach Schulsportbroschüre Brandenburg 2026/27'), { x: 48, y: 44, size: 8, font: regular, color: C.muted });

  return pdf.save();
}

export function qrPosterFileName(venue: Venue): string {
  return `${slug(venue.title)}_${venue.date || 'Datum'}_Live-Aushang.pdf`;
}

/**
 * Aushang für den Spielort: eine A4-Seite mit großem QR-Code zum Live-Stand.
 * Schwarzweiß-tauglich; der Code steht dunkel auf weiß mit breiter Ruhezone.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { Venue } from '../engine/types';
import { fmtDate } from '../engine/time';
import { drawBrandMark, drawQr } from './qrDraw';
import { A4, C } from './sheet';
import { slug, winAnsi } from './winansi';
import { embedImage } from './docs/common';
import { getOrgLogo } from '../ui/logos';
import { BRAND_LONG, BRAND_SITE } from '../brand';

/** orgLogo: Logo des Veranstalters (data:-URL); Standard ist das im Browser gespeicherte. */
export async function buildQrPoster(venue: Venue, url: string, orgLogo: string = getOrgLogo()): Promise<Uint8Array> {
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

  // Logo des Veranstalters oben rechts über der Linie
  const logo = await embedImage(pdf, orgLogo);
  if (logo && logo.width > 0 && logo.height > 0) {
    const k = Math.min(140 / logo.width, 34 / logo.height);
    page.drawImage(logo, { x: A4.w - 48 - logo.width * k, y: A4.h - 20 - logo.height * k, width: logo.width * k, height: logo.height * k });
  }

  // Kopf: Marke in Türkis und dunkle Linie wie im Turnierplan
  page.drawRectangle({ x: 48, y: A4.h - 60, width: 70, height: 6, color: C.yellow });
  page.drawRectangle({ x: 118, y: A4.h - 60, width: A4.w - 166, height: 6, color: C.petrol });

  center(venue.title || 'Turnier', A4.h - 130, 34, bold);
  center([fmtDate(venue.date), venue.hall].filter(Boolean).join(', '), A4.h - 158, 14, regular, C.muted);
  center('Ergebnisse live auf dem Handy', A4.h - 222, 24, bold);

  // QR-Code
  const size = 330;
  const left = (A4.w - size) / 2;
  const top = A4.h - 262;
  drawQr(page, url, left, top, size, { dark: C.ink, border: C.line });

  center('Mit der Handy-Kamera scannen.', top - size - 46, 18, bold);
  center('Du siehst die laufenden Spiele, alle Ergebnisse und die Tabellen. Eine Anmeldung ist nicht nötig.', top - size - 70, 12, regular, C.muted);
  center(url, top - size - 104, 12, bold);
  if (/^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)) {
    center('Diese Adresse ist nur im WLAN vor Ort erreichbar.', top - size - 122, 11, regular, C.muted);
  }

  page.drawLine({ start: { x: 48, y: 60 }, end: { x: A4.w - 48, y: 60 }, thickness: 0.75, color: C.line });
  drawBrandMark(page, 48, 54, 14);
  const name = winAnsi(BRAND_LONG);
  page.drawText(name, { x: 68, y: 44, size: 8, font: bold, color: C.ink });
  page.drawText(winAnsi(` · ${BRAND_SITE}`), { x: 68 + bold.widthOfTextAtSize(name, 8) + 3, y: 44, size: 8, font: regular, color: C.muted });

  return pdf.save();
}

export function qrPosterFileName(venue: Venue): string {
  return `${slug(venue.title)}_${venue.date || 'Datum'}_Live-Aushang.pdf`;
}

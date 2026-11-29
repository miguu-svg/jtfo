/**
 * Spielstand als Absender auf allen Druckdokumenten: Bildmarke und Absenderzeile.
 * Ein neues Logo wird nur hier getauscht (Form der Bildmarke) und in src/brand.ts (Name, Adresse).
 */
import { rgb } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import { BRAND_LONG, BRAND_NAME, BRAND_SITE } from '../brand';

/** Abgerundetes Rechteck als SVG-Pfad (Koordinaten im Raster der Bildmarke, 512 × 512). */
const rr = (x: number, y: number, w: number, h: number, r: number) => `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

/**
 * Bildmarke „Die Tafel“ als Vektor: Kachel in Nacht, Felder in Papier, Doppelpunkt in Türkis.
 * (x, top) ist die linke obere Ecke, size die Kantenlänge in Punkt. mono = einfarbig für Schwarzweißdruck.
 */
export function drawBrandMark(page: PDFPage, x: number, top: number, size: number, o: { mono?: boolean } = {}): void {
  const s = size / 512;
  const tile = rgb(11 / 255, 19 / 255, 32 / 255);
  const field = rgb(1, 1, 1);
  const dot = o.mono ? field : rgb(34 / 255, 221 / 255, 190 / 255);
  page.drawSvgPath(rr(0, 0, 512, 512, 112), { x, y: top, scale: s, color: tile });
  page.drawSvgPath(rr(64, 112, 132, 288, 30), { x, y: top, scale: s, color: field });
  page.drawSvgPath(rr(316, 112, 132, 288, 30), { x, y: top, scale: s, color: field });
  // in kleinen Größen die kräftigeren Punkte wie im Favicon
  const big = size < 18;
  page.drawSvgPath(big ? rr(216, 154, 80, 80, 18) : rr(222, 164, 68, 68, 16), { x, y: top, scale: s, color: dot });
  page.drawSvgPath(big ? rr(216, 278, 80, 80, 18) : rr(222, 280, 68, 68, 16), { x, y: top, scale: s, color: dot });
}

/**
 * Absenderzeile „Erstellt mit [Bildmarke] Spielstand – Der Turnierplaner · adresse“ in drei Teilen:
 * lead vor der Bildmarke, name fett, rest dahinter.
 */
export const CREDIT = {
  lead: 'Erstellt mit',
  name: BRAND_NAME,
  rest: `${BRAND_LONG.slice(BRAND_NAME.length).trim()} · ${BRAND_SITE}`,
  /** Kurzform hinter dem Namen, wenn wenig Platz ist */
  short: `· ${BRAND_SITE}`,
};

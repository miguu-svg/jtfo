/**
 * Spielstand als Absender auf allen Druckdokumenten: Bildmarke und Absenderzeile.
 * Ein neues Logo wird nur hier getauscht (Form der Bildmarke) und in src/brand.ts (Name, Adresse).
 */
import { clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from 'pdf-lib';
import type { PDFPage, RGB } from 'pdf-lib';
import { BRAND_LONG, BRAND_NAME, BRAND_SITE } from '../brand';
import { MARK_COLORS, MARK_TILE } from '../brandMarkShape';

const hex = (h: string): RGB => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

/** Abgerundetes Rechteck als SVG-Pfad (Koordinaten im Raster der Bildmarke, 512 × 512). */
const rr = (x: number, y: number, w: number, h: number, r: number) =>
  r > 0
    ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
    : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;

/**
 * Bildmarke „Klappziffer“ als Vektor (Kachel): Karte in Nacht, obere Blatthälfte heller, S in Kreide,
 * geteilt an der Klappkante, Achsen in Orange. Geometrie aus src/brandMarkShape.ts, dieselbe wie in der App.
 * (x, top) ist die linke obere Ecke, size die Kantenlänge in Punkt. mono = einfarbig schwarz für Schwarzweißdruck.
 */
export function drawBrandMark(page: PDFPage, x: number, top: number, size: number, o: { mono?: boolean } = {}): void {
  const g = MARK_TILE;
  const s = size / 512;
  const c = MARK_COLORS.light;
  const card = o.mono ? rgb(0, 0, 0) : hex(c.card);
  const upper = o.mono ? rgb(0, 0, 0) : hex(c.top);
  const ink = o.mono ? rgb(1, 1, 1) : hex(c.ink);
  const axis = o.mono ? rgb(0, 0, 0) : hex(MARK_COLORS.axis);
  const lo = g.mid - g.gap / 2;
  const hi = g.mid + g.gap / 2;
  // Jede Blatthälfte für sich: Ausschnitt (Clip) auf die Hälfte, darin Karte, obere Tönung und Ziffer
  for (const [y0, y1] of [
    [g.y, lo],
    [hi, g.y + g.h],
  ]) {
    page.pushOperators(pushGraphicsState(), rectangle(x + g.x * s, top - y1 * s, g.w * s, (y1 - y0) * s), clip(), endPath());
    page.drawSvgPath(rr(g.x, g.y, g.w, g.h, g.r), { x, y: top, scale: s, color: card });
    page.drawSvgPath(`M${g.x} ${g.y + g.r}A${g.r} ${g.r} 0 0 1 ${g.x + g.r} ${g.y}H${g.x + g.w - g.r}A${g.r} ${g.r} 0 0 1 ${g.x + g.w} ${g.y + g.r}V${g.mid}H${g.x}Z`, { x, y: top, scale: s, color: upper });
    page.drawSvgPath(g.s, { x, y: top, scale: s, color: ink });
    page.pushOperators(popGraphicsState());
  }
  g.axes.forEach(([ax, ay, aw, ah, ar]) => page.drawSvgPath(rr(ax, ay, aw, ah, ar), { x, y: top, scale: s, color: axis }));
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

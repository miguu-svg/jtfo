/**
 * QR-Code direkt als Vektor ins PDF zeichnen: dunkel auf weiß, mit Ruhezone.
 * Gemeinsam genutzt vom Aushang und von den Schiedsrichterkarten.
 */
import type { PDFPage, RGB } from 'pdf-lib';
import { rgb } from 'pdf-lib';
import qrcode from 'qrcode-generator';

export interface QrOpts {
  /** Ruhezone in Modulen (Standard 4, wie es die Norm verlangt). */
  quiet?: number;
  /** Fehlerkorrektur (Standard M). */
  level?: 'L' | 'M' | 'Q' | 'H';
  dark?: RGB;
  /** Rahmen um die weiße Fläche. */
  border?: RGB;
}

/**
 * Zeichnet den Code in ein Quadrat der Kantenlänge size; (x, top) ist die linke obere Ecke.
 * Gibt die Zahl der Module zurück (für Tests und Größenabschätzung).
 */
export function drawQr(page: PDFPage, value: string, x: number, top: number, size: number, o: QrOpts = {}): number {
  const qr = qrcode(0, o.level ?? 'M');
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = o.quiet ?? 4;
  const cell = size / (n + quiet * 2);
  const dark = o.dark ?? rgb(0.04, 0.06, 0.1);
  page.drawRectangle({ x, y: top - size, width: size, height: size, color: rgb(1, 1, 1), borderColor: o.border, borderWidth: o.border ? 0.75 : 0 });
  for (let r = 0; r < n; r++) {
    let run = 0;
    for (let c = 0; c <= n; c++) {
      const on = c < n && qr.isDark(r, c);
      if (on) run++;
      else if (run) {
        // leicht überlappen, damit zwischen den Feldern keine Haarlinien entstehen
        page.drawRectangle({ x: x + (quiet + c - run) * cell, y: top - (quiet + r + 1) * cell, width: run * cell + 0.2, height: cell + 0.2, color: dark });
        run = 0;
      }
    }
  }
  return n;
}

/** Abgerundetes Rechteck als SVG-Pfad (Koordinaten im Raster der Bildmarke). */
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

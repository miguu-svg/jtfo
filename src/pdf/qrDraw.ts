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

/** Bildmarke: siehe brandMark.ts (hier weitergereicht für bestehende Aufrufe). */
export { drawBrandMark } from './brandMark';

/**
 * PDF-Export des Turnierplans.
 *
 *   mode 'interactive'  AcroForm-Felder + eingebettetes JavaScript: Ergebnisse eintragen,
 *                       Tabellen, Finalpaarungen und Endplatzierung rechnen im Viewer mit.
 *   mode 'print'        Druckfassung für das Klemmbrett: Kästchen, Raster, Kreuztabellen.
 *
 * Beide Fassungen entstehen aus denselben Abschnitten (sections.ts); die Wertung kommt
 * in beiden Fällen aus dem ES5-Kern (engine/core/standings-core.js).
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { PdfOptions, Venue } from '../engine/types';
import { APP_NAME, basisOf } from '../engine/rules';
import { fmtDate } from '../engine/time';
import { FormKit } from './forms';
import { prepare } from './model';
import type { PdfInput } from './model';
import { buildDocScript } from './pdfScript';
import { drawCourts, drawHeader, drawMatchTable, drawRules, drawTournament } from './sections';
import type { Ctx } from './sections';
import { Sheet } from './sheet';
import { slug, winAnsi } from './winansi';

export type { PdfInput } from './model';

export async function buildPdf(input: PdfInput, opts: PdfOptions): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const interactive = opts.mode === 'interactive';
  const venue = input.venue;
  const title = winAnsi(venue.title) || 'Turnierplan';

  pdf.setTitle(`${title} – Turnierplan`);
  const basis = basisOf(input.plans.map((tp) => tp.rules));
  pdf.setSubject(winAnsi(`${basis.header}, ${fmtDate(venue.date, false)}, ${venue.hall}`));
  pdf.setKeywords(['Turnierplan', ...basis.rulesets.map((r) => winAnsi(r.name))]);
  pdf.setCreator(winAnsi(APP_NAME));
  pdf.setProducer(winAnsi(`${APP_NAME} (pdf-lib)`));
  pdf.setLanguage('de-DE');

  const prep = prepare(input, opts);
  const sh = new Sheet(pdf, regular, bold, opts.orientation === 'landscape');
  const kit = interactive ? new FormKit(pdf, regular, bold) : null;
  const ctx: Ctx = { sh, kit, input, opts, prep, print: !interactive };

  sh.section = 'Spielplan';
  sh.newPage();
  drawHeader(ctx);
  sh.heading('Spielplan in zeitlicher Reihenfolge', 60);
  drawMatchTable(ctx, prep.rows, true);

  // bei nur einem Feld wäre die Übersicht eine Wiederholung des Spielplans
  if (venue.courts > 1 && prep.rows.some((r) => r.item)) {
    sh.section = 'Belegung nach Feld';
    sh.heading('Belegung nach Feld', 60);
    drawCourts(ctx);
  }

  prep.tours.forEach((tm) => drawTournament(ctx, tm));
  if (opts.includeRules && input.plans.length > 0) drawRules(ctx);

  sh.finish(`${title}, ${fmtDate(venue.date, false)}`, winAnsi(basis.footer));

  if (kit) {
    kit.finish();
    pdf.addJavaScript('jtfo', buildDocScript(prep.tours.map((t) => t.core)));
  }
  // Darstellungen der Felder wurden beim Platzieren erzeugt (eigene Schrift, eigene Größe)
  return pdf.save({ updateFieldAppearances: false });
}

/** "Kreisfinale-Basketball_2026-12-03_interaktiv.pdf" */
export function pdfFileName(venue: Venue, opts: PdfOptions): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(venue.date ?? '') ? venue.date : 'ohne-Datum';
  return `${slug(venue.title)}_${date}_${opts.mode === 'interactive' ? 'interaktiv' : 'druck'}.pdf`;
}

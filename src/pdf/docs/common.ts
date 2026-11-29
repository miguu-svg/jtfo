/**
 * Gemeinsames der Druckdokumente: Dokument anlegen, aufbereitete Spiele, Namen der Seiten, Feldnamen.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { PDFFont, PDFImage } from 'pdf-lib';
import type { ScheduleItem, Venue, Vote, Award, AwardCat, TourNote } from '../../engine/types';
import { fmtDate } from '../../engine/time';
import { APP_NAME, basisOf } from '../../engine/rules';
import { prepare } from '../model';
import type { MatchRow, PdfInput, Prepared, TourModel } from '../model';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';

export type DocKind = 'schedule' | 'clipboard' | 'refcards' | 'doorsigns' | 'report';

export interface DocInput extends PdfInput {
  votes?: Vote[];
  /** Von der Turnierleitung eingetragene Auszeichnungen (gehen vor der Abstimmung). */
  awards?: Record<string, Partial<Record<AwardCat, Award>>>;
  /** matchId -> Fairness-Noten [erstgenannte, zweitgenannte Mannschaft] */
  fairness?: Record<string, (number | null)[]>;
  /** matchId -> Fair-Play-Mannschaft des Spiels (0 = erstgenannte, 1 = zweitgenannte) */
  fairPick?: Record<string, 0 | 1>;
  /** Hinweise der Turnierleitung */
  notes?: TourNote[];
}

export interface DocOptions {
  /** Nur Spielplan; Standard: Hochformat. */
  orientation?: 'portrait' | 'landscape';
  /** Schiedsrichterkarten: Adresse der Abstimmung je Spielnummer. Fehlt sie, gibt es keinen QR-Code. */
  voteUrl?: (matchNr: number) => string;
  /** Schiedsrichterkarten: Adresse des Spielberichts je Spiel (geht vor voteUrl). */
  reportUrl?: (matchId: string, matchNr: number) => string;
  /** Kabinenschilder: logoKey(Schulname) -> data:-URL (PNG oder JPEG). */
  logos?: Record<string, string>;
  /** Nur dieses Turnier (Karten, Schilder, Protokoll, Klemmbrett); null oder fehlend = alle. */
  tId?: string | null;
  /** Logo des Veranstalters als data:-URL (PNG oder JPEG); erscheint im Kopf der Dokumente. */
  orgLogo?: string;
  /** Klemmbrett: Adresse der Handy-Ansicht für den QR-Code. Fehlt sie, gibt es keinen QR-Code. */
  liveUrl?: string;
}

export interface Doc {
  pdf: PDFDocument;
  regular: PDFFont;
  bold: PDFFont;
  prep: Prepared;
  input: DocInput;
  opts: DocOptions;
  /** Logo des Veranstalters, einmal eingebettet; null, wenn keins da oder die Datei unlesbar ist. */
  orgLogo: PDFImage | null;
}

/** data:-URL -> Bytes; null, wenn es keine eingebettete PNG- oder JPEG-Datei ist. */
export function decodeDataUrl(url: string): { mime: string; bytes: Uint8Array } | null {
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

/** Bettet ein Bild aus einer data:-URL ein; fehlt es oder ist es beschädigt, kommt null (dann ohne Bild). */
export async function embedImage(pdf: PDFDocument, url: string | undefined | null): Promise<PDFImage | null> {
  if (!url) return null;
  const d = decodeDataUrl(url);
  if (!d) return null;
  try {
    return d.mime === 'image/png' ? await pdf.embedPng(d.bytes) : await pdf.embedJpg(d.bytes);
  } catch {
    return null;
  }
}

/**
 * Zeichnet ein Logo rechtsbündig in ein Feld (maxW x maxH), Seitenverhältnis bleibt.
 * (right, top) ist die rechte obere Ecke; gibt die gezeichnete Breite zurück (0 ohne Logo).
 */
export function drawLogo(sh: Sheet, img: PDFImage | null, right: number, top: number, maxW: number, maxH: number): number {
  if (!img || img.width <= 0 || img.height <= 0) return 0;
  const k = Math.min(maxW / img.width, maxH / img.height);
  const w = img.width * k;
  const h = img.height * k;
  sh.page.drawImage(img, { x: right - w, y: top - h, width: w, height: h });
  return w;
}

/** Fußzeile: Wertungsgrundlage der enthaltenen Turniere. */
export const footOf = (doc: Pick<Doc, 'input'>): string => winAnsi(basisOf(doc.input.plans.map((tp) => tp.rules)).footer);
/** Kopfzeile rechts: Name der Vorlage, wenn alle Turniere danach laufen, sonst der Name der Anwendung. */
export const programOf = (doc: Pick<Doc, 'input'>): string => winAnsi(basisOf(doc.input.plans.map((tp) => tp.rules)).header);

export async function openDoc(input: DocInput, opts: DocOptions, subject: string): Promise<Doc> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const title = winAnsi(input.venue.title) || 'Turnier';
  pdf.setTitle(`${title} – ${subject}`);
  const basis = basisOf(input.plans.map((tp) => tp.rules));
  pdf.setSubject(winAnsi(`${basis.header}, ${fmtDate(input.venue.date, false)}, ${input.venue.hall}`));
  pdf.setKeywords([subject, ...basis.rulesets.map((r) => winAnsi(r.name))]);
  pdf.setCreator(winAnsi(APP_NAME));
  pdf.setProducer(winAnsi(`${APP_NAME} (pdf-lib)`));
  pdf.setLanguage('de-DE');
  const prep = prepare(input, { mode: 'print', orientation: opts.orientation ?? 'portrait', includeResults: true, includeRules: false });
  const orgLogo = await embedImage(pdf, opts.orgLogo);
  return { pdf, regular, bold, prep, input, opts, orgLogo };
}

/** Kopfzeile "Titel, Datum" für Fußzeilen und kleine Kennzeichnungen. */
export const runTitle = (venue: Venue): string => [winAnsi(venue.title) || 'Turnier', fmtDate(venue.date, false)].filter(Boolean).join(', ');

export const tColor = (ti: number) => C.t[ti % C.t.length];

export function courtName(venue: Venue, i: number): string {
  return winAnsi(venue.courtNames[i] ?? '') || `Feld ${i + 1}`;
}

export function courtLabel(venue: Venue, item: ScheduleItem | null): string {
  if (!item) return '–';
  const a = courtName(venue, item.court);
  if (item.span <= 1) return a;
  const b = courtName(venue, item.court + item.span - 1);
  const ma = /^(.*?)(\d+)$/.exec(a);
  const mb = /^(.*?)(\d+)$/.exec(b);
  if (ma && mb && ma[1] === mb[1]) return `${ma[1]}${ma[2]}–${mb[2]}`;
  return `${a} + ${b}`;
}

/** Quadratische Farbmarke mit Turniernummer – auch in Schwarzweiß eindeutig. */
export function mark(sh: Sheet, ti: number, x: number, top: number, s = 8): void {
  sh.rect(x, top, s, s, { fill: tColor(ti) });
  sh.text(String(ti + 1), x + s / 2, top - s + (s - s * 0.7) / 2 + 0.3, { size: s * 0.72, bold: true, color: C.white, align: 'c' });
}

export interface SideName {
  name: string;
  /** Teilnehmer steht noch nicht fest; name ist dann der Platzhalter ("Sieger Halbfinale 1"). */
  open: boolean;
}

/** Beide Seiten eines Spiels, in der Finalrunde mit Platzhalter, solange die Paarung offen ist. */
export function sideNames(tm: TourModel, row: MatchRow): [SideName, SideName] {
  if (row.m.phase === 'group') {
    return [
      { name: tm.core.tn[row.m.a as number], open: false },
      { name: tm.core.tn[row.m.b as number], open: false },
    ];
  }
  const id = row.m.koId as string;
  const st = tm.res.ko[id];
  return [
    { name: tm.cells[`t${row.ti}_k${id}_a`] ?? '', open: !st || st.a < 0 },
    { name: tm.cells[`t${row.ti}_k${id}_b`] ?? '', open: !st || st.b < 0 },
  ];
}

/** Spiele eines Dokuments: alle oder nur die eines Turniers; die Spielnummern bleiben die des Gesamtplans. */
export function rowsFor(doc: Doc): MatchRow[] {
  const id = doc.opts.tId;
  return id ? doc.prep.rows.filter((r) => r.tp.cfg.id === id) : doc.prep.rows;
}

export function toursFor(doc: Doc): TourModel[] {
  const id = doc.opts.tId;
  return id ? doc.prep.tours.filter((t) => t.tp.cfg.id === id) : doc.prep.tours;
}

/** Leere Seite mit einem Hinweis, damit nie ein PDF ohne Seiten entsteht. */
export function emptyPage(doc: Doc, text: string): void {
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, false);
  sh.newPage();
  sh.text(text, sh.left, sh.y - 20, { size: 11, color: C.muted, maxW: sh.width });
}

/**
 * Urkunden: je Mannschaft eine Urkunde mit ihrer Platzierung, dazu beste Spielerin / bester Spieler,
 * beste Torhüterin / bester Torwart (Sportarten mit Tor) und die Fair-Play-Mannschaft.
 *
 * A4 hoch, druckfreundlich: weißes Papier, feiner Doppelrahmen, Marke nur als schmale Türkis-Linie.
 * Was noch nicht feststeht (offene Plätze, keine Wahl), bleibt als Schreiblinie zum Ausfüllen von Hand.
 */
import { StandardFonts } from 'pdf-lib';
import type { PDFFont } from 'pdf-lib';
import { fairTableFor, fairest } from '../../engine/fairness';
import { fmtDate } from '../../engine/time';
import type { Award, Gender } from '../../engine/types';
import { hasKeeper, tallyVotes } from '../../live/inbox';
import type { Prepared, TourModel } from '../model';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { DEFAULT_CERT, drawLogo, emptyPage, toursFor } from './common';
import type { CertOptions, Doc, DocInput } from './common';

export type CertKind = 'place' | 'player' | 'keeper' | 'fair';

export interface CertEntry {
  kind: CertKind;
  /** Turnierindex im Gesamtplan */
  ti: number;
  tId: string;
  /** Turnierbezeichnung, z. B. "Fußball Herren" */
  tour: string;
  /** Platz (nur kind = place) */
  place?: number;
  /** Mannschaft; leer = steht noch nicht fest */
  team: string;
  /** Person (Auszeichnungen); leer = von Hand eintragen */
  person: string;
  /** Rückennummer */
  no: number | null;
  /** Überschrift der Auszeichnung, z. B. "Beste Spielerin" */
  title: string;
}

/** Titel nach Wettbewerb: Mädchen/Frauen, Jungen/Männer oder beide Formen. */
export function awardTitle(kind: 'player' | 'keeper', gender: Gender): string {
  if (kind === 'player') return gender === 'w' ? 'Beste Spielerin' : gender === 'm' ? 'Bester Spieler' : 'Beste Spielerin / Bester Spieler';
  return gender === 'w' ? 'Beste Torhüterin' : gender === 'm' ? 'Bester Torwart' : 'Beste Torhüterin / Bester Torwart';
}

const filled = (a: Award | undefined): a is Award => !!a && (a.team !== null || a.no !== null || a.name.trim() !== '');

function awardEntry(input: DocInput, tm: TourModel, cat: 'player' | 'keeper'): CertEntry {
  const base = { kind: cat, ti: tm.ti, tId: tm.tp.cfg.id, tour: winAnsi(tm.tp.label), title: awardTitle(cat, tm.tp.cfg.gender) } as const;
  const manual = input.awards?.[tm.tp.cfg.id]?.[cat];
  if (filled(manual)) {
    return { ...base, team: manual.team !== null ? (tm.core.tn[manual.team] ?? '') : '', person: winAnsi(manual.name.trim()), no: manual.no };
  }
  // sonst die Abstimmung, aber nur bei eindeutigem Ergebnis
  const tally = tallyVotes(input.votes, tm.tp.cfg.id, cat);
  if (tally.length && (tally.length === 1 || tally[1].count < tally[0].count)) {
    return { ...base, team: tm.core.tn[tally[0].team] ?? '', person: '', no: tally[0].no };
  }
  return { ...base, team: '', person: '', no: null };
}

/** Alle Urkunden in Druckreihenfolge: je Turnier die Plätze, dann die Auszeichnungen. */
export function certificateList(prep: Prepared, input: DocInput, cert: CertOptions, tId: string | null = null): CertEntry[] {
  const out: CertEntry[] = [];
  const tours = tId ? prep.tours.filter((t) => t.tp.cfg.id === tId) : prep.tours;
  tours.forEach((tm) => {
    const tour = winAnsi(tm.tp.label);
    const base = { ti: tm.ti, tId: tm.tp.cfg.id, tour, person: '', no: null };
    if (cert.places) {
      tm.res.places.forEach((p) => out.push({ ...base, kind: 'place', place: p.p, team: p.t >= 0 ? (tm.core.tn[p.t] ?? '') : '', title: `${p.p}. Platz` }));
    }
    if (cert.player) out.push(awardEntry(input, tm, 'player'));
    if (cert.keeper && hasKeeper(tm.tp.cfg.sport)) out.push(awardEntry(input, tm, 'keeper'));
    if (cert.fair) {
      const rows = fairTableFor(tm.tp, input.fairness, tm.res, input.fairPick);
      const best = fairest(rows);
      if (best.length) best.forEach((r) => out.push({ ...base, kind: 'fair', team: tm.core.tn[r.team] ?? '', title: 'Fair-Play-Preis' }));
      else out.push({ ...base, kind: 'fair', team: '', title: 'Fair-Play-Preis' });
    }
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Zeichnen                                                            */
/* ------------------------------------------------------------------ */

interface Fonts {
  italic: PDFFont;
}

/** Zentrierter Text in Times kursiv: die verbindenden Worte („Die Mannschaft“, „belegte den“). */
function prose(sh: Sheet, f: Fonts, text: string, base: number, size: number): void {
  const t = winAnsi(text);
  const w = f.italic.widthOfTextAtSize(t, size);
  sh.page.drawText(t, { x: (sh.W - w) / 2, y: base, size, font: f.italic, color: C.muted });
}

/** Zentrierter Text mit Sperrung (für „URKUNDE“). */
function spaced(sh: Sheet, text: string, base: number, size: number, track: number): void {
  const chars = [...winAnsi(text)];
  const widths = chars.map((ch) => sh.widthOf(ch, size, true));
  const total = widths.reduce((s, w) => s + w, 0) + track * (chars.length - 1);
  let x = (sh.W - total) / 2;
  chars.forEach((ch, i) => {
    sh.text(ch, x, base, { size, bold: true, color: C.ink });
    x += widths[i] + track;
  });
}

/** Große Zeile, bis zu zwei Zeilen umbrochen und eingepasst; gibt die Grundlinie der letzten Zeile zurück. */
function bigName(sh: Sheet, text: string, base: number, maxSize: number, maxW: number): number {
  for (let size = maxSize; size >= 16; size -= 1) {
    const lines = sh.wrap(text, maxW, size, true);
    if (lines.length <= 2 && lines.every((l) => sh.widthOf(l, size, true) <= maxW)) {
      const lead = size * 1.12;
      const first = base + ((lines.length - 1) * lead) / 2;
      lines.forEach((l, i) => sh.text(l, sh.W / 2, first - i * lead, { size, bold: true, align: 'c' }));
      return first - (lines.length - 1) * lead;
    }
  }
  center(sh, text, sh.W / 2, base, { size: 16, bold: true, maxW });
  return base;
}

/** Zentriert um cx; mit maxW wird erst verkleinert, dann gekürzt (Sheet.text misst maxW ab dem linken Rand). */
function center(sh: Sheet, text: string, cx: number, base: number, o: { size: number; bold?: boolean; color?: typeof C.ink; maxW?: number; minSize?: number }): void {
  if (o.maxW === undefined) sh.text(text, cx, base, { ...o, align: 'c' });
  else sh.text(text, cx - o.maxW / 2, base, { ...o, align: 'c' });
}

/** Leere Linie zum Eintragen von Hand, mit kleiner Beschriftung darunter. */
function writeLine(sh: Sheet, base: number, w: number, label: string): void {
  sh.hline((sh.W - w) / 2, (sh.W + w) / 2, base, C.ink, 0.7);
  sh.text(label, sh.W / 2, base - 11, { size: 7.5, color: C.muted, align: 'c' });
}

/** Höhe des Hauptteils (von der ersten Zeile bis unter die große Zeile). */
const BLOCK_H = 210;

function drawOne(doc: Doc, sh: Sheet, f: Fonts, e: CertEntry, cert: CertOptions): void {
  const v = doc.input.venue;
  sh.newPage();
  const W = sh.W;
  const H = sh.H;
  const nameW = W - 170;

  // Doppelrahmen: außen Nacht, innen fein grau
  sh.rect(26, H - 26, W - 52, H - 52, { stroke: C.petrol, lw: 1.1 });
  sh.rect(32, H - 32, W - 64, H - 64, { stroke: C.line, lw: 0.4 });

  // Logo des Veranstalters oben in der Mitte
  let y: number;
  if (cert.orgLogo && doc.orgLogo) {
    const img = doc.orgLogo;
    const k = Math.min(200 / img.width, 80 / img.height);
    drawLogo(sh, img, (W + img.width * k) / 2, H - 66, 200, 80);
    y = H - 66 - img.height * k - 70;
  } else y = H - 160;

  spaced(sh, 'URKUNDE', y, 46, 7);
  sh.rect(W / 2 - 30, y - 20, 60, 3, { fill: C.yellow });
  const event = winAnsi(cert.title.trim() || v.title || 'Turnier');
  center(sh, event, W / 2, y - 54, { size: 16, bold: true, maxW: nameW, minSize: 11 });
  center(sh, e.tour, W / 2, y - 72, { size: 12, color: C.muted, maxW: nameW });

  // Hauptteil mittig zwischen Kopf und Ort/Datum
  const headEnd = y - 84;
  const footTop = 236;
  const top = Math.min(headEnd - 40, (headEnd + footTop + BLOCK_H) / 2);
  if (e.kind === 'place' || e.kind === 'fair') {
    prose(sh, f, 'Die Mannschaft', top - 14, 17);
    if (e.team) bigName(sh, e.team, top - 64, 36, nameW);
    else writeLine(sh, top - 66, 300, 'Mannschaft');
    prose(sh, f, e.kind === 'place' ? 'belegte den' : 'erhält den', top - 122, 17);
    if (e.kind === 'place') {
      center(sh, `${e.place}. Platz`, W / 2, top - 196, { size: 66, bold: true });
    } else {
      center(sh, 'Fair-Play-Preis', W / 2, top - 184, { size: 44, bold: true, maxW: nameW, minSize: 24 });
      prose(sh, f, 'für das fairste Auftreten im Turnier', top - 212, 13);
    }
  } else {
    prose(sh, f, 'Diese Auszeichnung erhält', top - 14, 17);
    const who = [e.no !== null ? `Nr. ${e.no}` : '', e.team].filter(Boolean).join('  ·  ');
    if (e.person) {
      const last = bigName(sh, e.person, top - 62, 34, nameW);
      if (who) center(sh, who, W / 2, last - 24, { size: 13, color: C.muted, maxW: nameW });
    } else {
      writeLine(sh, top - 60, 300, 'Name');
      if (who) center(sh, who, W / 2, top - 96, { size: 13, color: C.muted, maxW: nameW });
      else writeLine(sh, top - 96, 300, 'Mannschaft');
    }
    prose(sh, f, 'als', top - 140, 17);
    center(sh, e.title, W / 2, top - 192, { size: e.title.length > 20 ? 30 : 40, bold: true, maxW: nameW, minSize: 18 });
  }

  // Ort und Datum, Unterschriften
  const place = winAnsi(cert.place.trim() || v.hall || '');
  const date = winAnsi(cert.date.trim() || fmtDate(v.date, false));
  const where = [place, date].filter(Boolean).join(', ');
  if (where) center(sh, where, W / 2, 200, { size: 11, maxW: nameW });
  const signers = (cert.signers.length ? cert.signers : [{ name: '', role: '' }]).slice(0, 2);
  const sw = signers.length === 1 ? 220 : 190;
  const gap = 56;
  const total = signers.length * sw + (signers.length - 1) * gap;
  signers.forEach((s, i) => {
    const x = (W - total) / 2 + i * (sw + gap);
    const line = 128;
    sh.hline(x, x + sw, line, C.ink, 0.7);
    const name = winAnsi(s.name.trim());
    const role = winAnsi(s.role.trim());
    if (name) center(sh, name, x + sw / 2, line - 13, { size: 9.5, bold: true, maxW: sw });
    if (role) center(sh, role, x + sw / 2, line - (name ? 25 : 13), { size: 8.5, color: C.muted, maxW: sw });
  });

  // sehr dezent: Absender
  sh.credit(W / 2, 44, { align: 'c', size: 5.6, color: C.line });
}

/** Asynchron, weil die kursive Schrift erst eingebettet werden muss. */
export async function drawCertificates(doc: Doc): Promise<void> {
  const cert = doc.opts.cert ?? DEFAULT_CERT;
  const list = certificateList(doc.prep, doc.input, cert, doc.opts.tId ?? null);
  if (toursFor(doc).length === 0 || list.length === 0) {
    emptyPage(doc, toursFor(doc).length ? 'Es ist keine Urkunde ausgewählt.' : 'Es ist noch kein Turnier angelegt.');
    return;
  }
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, false);
  // Times kursiv nur hier: Urkunden dürfen feierlicher klingen als Spielpläne
  const f: Fonts = { italic: await doc.pdf.embedFont(StandardFonts.TimesRomanItalic) };
  list.forEach((e) => drawOne(doc, sh, f, e, cert));
}

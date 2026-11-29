/**
 * Druckdokumente rund um den Turniertag:
 *
 *   schedule   Spielplan auf einer A4-Seite
 *   clipboard  Klemmbrett: je Turnier Spielplan, Tabelle(n) und QR-Code auf einem Blatt
 *   refcards   Schiedsrichterkarten (vier je Blatt), auf Wunsch mit QR-Code zur Abstimmung
 *   doorsigns  Kabinenschilder, je Mannschaft ein Blatt quer, mit Logo der Schule
 *   report     Abschlussprotokoll mit Platzierungen, Tabellen, Ergebnissen und Auszeichnungen
 *
 * Alle entstehen aus denselben aufbereiteten Daten wie der Turnierplan (model.ts);
 * die Wertung kommt aus dem ES5-Kern.
 */
import type { Venue } from '../engine/types';
import { openDoc } from './docs/common';
import type { DocInput, DocKind, DocOptions } from './docs/common';
import { drawClipboard } from './docs/clipboard';
import { drawDoorSigns } from './docs/doorsigns';
import { drawRefCards } from './docs/refcards';
import { drawReport } from './docs/report';
import { drawSchedule } from './docs/schedule';
import { slug } from './winansi';

export type { DocInput, DocKind, DocOptions } from './docs/common';

const SUBJECT: Record<DocKind, string> = {
  schedule: 'Spielplan',
  clipboard: 'Klemmbrett',
  refcards: 'Schiedsrichterkarten',
  doorsigns: 'Kabinenschilder',
  report: 'Abschlussprotokoll',
};

export async function buildDoc(kind: DocKind, input: DocInput, opts: DocOptions = {}): Promise<Uint8Array> {
  const doc = await openDoc(input, opts, SUBJECT[kind]);
  if (kind === 'schedule') drawSchedule(doc);
  else if (kind === 'clipboard') drawClipboard(doc);
  else if (kind === 'refcards') drawRefCards(doc);
  else if (kind === 'doorsigns') await drawDoorSigns(doc);
  else drawReport(doc);
  return doc.pdf.save();
}

/** "Kreisfinale-Basketball_2026-12-03_Schiedsrichterkarten.pdf" */
export function docFileName(kind: DocKind, venue: Venue): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(venue.date ?? '') ? venue.date : 'ohne-Datum';
  return `${slug(venue.title)}_${date}_${kind === 'schedule' ? 'Spielplan-A4' : SUBJECT[kind]}.pdf`;
}

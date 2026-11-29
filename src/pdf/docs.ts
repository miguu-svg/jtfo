/**
 * Druckdokumente rund um den Turniertag:
 *
 *   schedule      Spielplan auf einer A4-Seite
 *   clipboard     Klemmbrett: je Turnier Spielplan, Kreuztabelle, Hinweise und QR-Code auf einem Blatt
 *   refcards      Schiedsrichterkarten (vier je Blatt), auf Wunsch mit QR-Code zum Spielbericht
 *   doorsigns     Kabinenschilder, je Mannschaft ein Blatt quer, mit Logo der Schule
 *   fieldcards    Feldkarten: je Spielfeld ein großes Schild „Feld 1“ zum Aufhängen
 *   report        Turnierverlauf (Zwischenstand) bzw. Abschlussprotokoll
 *   certificates  Urkunden: Platzierungen, Beste, Fair-Play
 *
 * Alle entstehen aus denselben aufbereiteten Daten wie der Turnierplan (model.ts);
 * die Wertung kommt aus dem ES5-Kern. Jedes Dokument trägt klein Spielstand als Absender (brandMark.ts).
 */
import type { Venue } from '../engine/types';
import { openDoc } from './docs/common';
import type { DocInput, DocKind, DocOptions } from './docs/common';
import { drawCertificates } from './docs/certificates';
import { drawClipboard } from './docs/clipboard';
import { drawDoorSigns } from './docs/doorsigns';
import { drawFieldCards } from './docs/fieldcards';
import { drawRefCards } from './docs/refcards';
import { drawReport, reportIsFinal } from './docs/report';
import { drawSchedule } from './docs/schedule';
import { slug } from './winansi';

export type { CertOptions, DocInput, DocKind, DocOptions } from './docs/common';
export { DEFAULT_CERT } from './docs/common';

const SUBJECT: Record<DocKind, string> = {
  schedule: 'Spielplan',
  clipboard: 'Klemmbrett',
  refcards: 'Schiedsrichterkarten',
  doorsigns: 'Kabinenschilder',
  fieldcards: 'Feldkarten',
  report: 'Abschlussprotokoll',
  certificates: 'Urkunden',
};

/** Name des Dokuments; das Protokoll heißt „Turnierverlauf“, solange noch Spiele offen sind. */
export function docTitle(kind: DocKind, interim = false): string {
  return kind === 'report' && interim ? 'Turnierverlauf' : SUBJECT[kind];
}

export async function buildDoc(kind: DocKind, input: DocInput, opts: DocOptions = {}): Promise<Uint8Array> {
  const doc = await openDoc(input, opts, SUBJECT[kind]);
  if (kind === 'report' && !reportIsFinal(doc)) doc.pdf.setTitle(`${doc.pdf.getTitle()?.replace(/Abschlussprotokoll$/, '') ?? ''}Turnierverlauf`);
  if (kind === 'schedule') drawSchedule(doc);
  else if (kind === 'clipboard') drawClipboard(doc);
  else if (kind === 'refcards') drawRefCards(doc);
  else if (kind === 'doorsigns') await drawDoorSigns(doc);
  else if (kind === 'fieldcards') drawFieldCards(doc);
  else if (kind === 'certificates') await drawCertificates(doc);
  else drawReport(doc);
  return doc.pdf.save();
}

/** "Kreisfinale-Basketball_2026-12-03_Schiedsrichterkarten.pdf" */
export function docFileName(kind: DocKind, venue: Venue, interim = false): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(venue.date ?? '') ? venue.date : 'ohne-Datum';
  return `${slug(venue.title)}_${date}_${kind === 'schedule' ? 'Spielplan-A4' : docTitle(kind, interim)}.pdf`;
}

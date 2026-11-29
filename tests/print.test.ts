/**
 * Druck: Klemmbrett mit Kreuztabelle und Hinweisen, Feldkarten, Urkunden, Fair-Play-Mannschaft auf der
 * Schiedsrichterkarte, Turnierverlauf, Spielstand als Absender auf allen Dokumenten.
 */
import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { planTournaments } from '../src/engine/plan';
import { PRESETS, defaultVenue, newTournament } from '../src/engine/presets';
import { buildSchedule } from '../src/engine/scheduler';
import { simulateResults } from '../src/engine/simulate';
import type { AppState, TourNote } from '../src/engine/types';
import { DEFAULT_CERT, buildDoc, docFileName } from '../src/pdf/docs';
import type { DocInput, DocKind } from '../src/pdf/docs';
import { awardTitle, certificateList } from '../src/pdf/docs/certificates';
import { prepare } from '../src/pdf/model';
import { BRAND_SITE } from '../src/brand';

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const out: string[] = [];
  pdf.context.enumerateIndirectObjects().forEach(([, obj]) => {
    if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype'))) return;
    let raw: Buffer;
    try {
      raw = obj.dict.get(PDFName.of('Filter')) ? inflateSync(Buffer.from(obj.contents)) : Buffer.from(obj.contents);
    } catch {
      return;
    }
    const src = raw.toString('latin1');
    for (const m of src.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)) out.push(Buffer.from(m[1], 'hex').toString('latin1'));
  });
  return out.join('\n');
}
const pages = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

const CLUBS = ['SV Grün-Weiß', 'FC Seeblick', 'TuS Wiesengrund', 'Sportfreunde Nord', 'TSV Lindenhof', 'SC Kastanienallee', 'VfL Altstadt', 'SG Mühlenteich', 'Eintracht Bergdorf', 'Blau-Weiß Hafen', 'FSV Sonnenhügel', 'DJK Am Markt'];

function inputOf(state: AppState, results = false, extra: Partial<DocInput> = {}): DocInput {
  const plans = planTournaments(state);
  const schedule = buildSchedule(state.venue, plans, state.plan);
  return { venue: state.venue, plans, schedule, results: results ? simulateResults(state, 7) : {}, manual: {}, votes: [], ...extra };
}

const big = (): AppState => {
  const s = PRESETS[0].build();
  s.venue = { ...defaultVenue(), title: 'Großer Hallencup', courts: 3, courtNames: ['Feld 1', 'Feld 2', 'Feld 3'], start: '09:00', end: '18:00' };
  s.tournaments = [newTournament('fussball', 'Herren', 'm', CLUBS, { format: 'groups_sf' })];
  return s;
};

const notes: TourNote[] = [
  { id: 'a', text: 'Parkplatz Nord gesperrt.', at: 1 },
  { id: 'b', text: 'Finale 15 Minuten später.', pinned: true, at: 2 },
];

describe('Klemmbrett', () => {
  it('passt mit 12 Mannschaften in zwei Staffeln auf ein Blatt und hat Kreuztabellen', async () => {
    const bytes = await buildDoc('clipboard', inputOf(big(), false, { notes }), { liveUrl: 'https://example.org/?live=ABC234' });
    expect(await pages(bytes)).toBe(1);
    const text = await pdfText(bytes);
    expect(text).toContain('Kreuztabellen');
    expect(text).toContain('Staffel A');
    expect(text).toContain('Platz');
    expect(text).toContain('Hinweise');
    // angeheftete Hinweise zuerst
    expect(text.indexOf('Finale 15 Minuten')).toBeLessThan(text.indexOf('Parkplatz Nord'));
  });

  it('trägt Ergebnisse aus Sicht der Zeilenmannschaft in die Kreuztabelle ein', async () => {
    const s = PRESETS[0].build();
    s.tournaments = [newTournament('fussball', 'Freizeit', 'open', ['A-Team', 'B-Team', 'C-Team'], { format: 'rr' })];
    const input = inputOf(s);
    const m = input.plans[0].structure.matches.find((x) => x.a === 0 && x.b === 1)!;
    input.results = { [m.id]: [3, 1] };
    const text = await pdfText(await buildDoc('clipboard', input));
    expect(text).toContain('3:1');
    expect(text).toContain('1:3');
  });

  it('zeigt Hinweise anderer Turniere nicht', async () => {
    const s = PRESETS.find((p) => p.id === 'volleycup')!.build();
    const input = inputOf(s, false, { notes: [{ id: 'x', text: 'Nur für Freizeit', tId: s.tournaments[1].id, at: 1 }] });
    const first = await pdfText(await buildDoc('clipboard', input, { tId: s.tournaments[0].id }));
    const second = await pdfText(await buildDoc('clipboard', input, { tId: s.tournaments[1].id }));
    expect(first).not.toContain('Nur für Freizeit');
    expect(second).toContain('Nur für Freizeit');
  });
});

describe('Feldkarten', () => {
  it('ein Schild je Spielfeld, mit Namen und Turnier', async () => {
    const s = PRESETS.find((p) => p.id === 'mix')!.build();
    const bytes = await buildDoc('fieldcards', inputOf(s));
    expect(await pages(bytes)).toBe(s.venue.courts);
    const text = await pdfText(bytes);
    expect(text).toContain('Badminton');
    expect(text).toContain('Auf diesem Feld');
  });

  it('nur die Felder des gewählten Turniers', async () => {
    const s = PRESETS.find((p) => p.id === 'mix')!.build();
    const bytes = await buildDoc('fieldcards', inputOf(s), { tId: s.tournaments[1].id });
    expect(await pages(bytes)).toBe(2);
  });
});

describe('Urkunden', () => {
  it('je Mannschaft eine Platzierung, dazu Beste und Fair-Play', async () => {
    const s = big();
    const input = inputOf(s, true);
    const tId = input.plans[0].cfg.id;
    input.awards = { [tId]: { player: { team: 2, no: 9, name: 'Mia Muster' } } };
    const fairness: Record<string, (number | null)[]> = {};
    const fairPick: Record<string, 0 | 1> = {};
    input.plans[0].structure.matches.forEach((m) => {
      fairness[m.id] = [2, 3];
    });
    const m0 = input.plans[0].structure.matches.find((m) => m.phase === 'group')!;
    fairPick[m0.id] = 1;
    input.fairness = fairness;
    input.fairPick = fairPick;
    const prep = prepare(input, { mode: 'print', orientation: 'portrait', includeResults: true, includeRules: false });
    const list = certificateList(prep, input, DEFAULT_CERT);
    expect(list.filter((e) => e.kind === 'place')).toHaveLength(12);
    expect(list.find((e) => e.kind === 'player')?.person).toBe('Mia Muster');
    expect(list.find((e) => e.kind === 'keeper')).toBeTruthy();
    // die Wahl der Schiedsrichter geht vor dem Notendurchschnitt
    expect(list.filter((e) => e.kind === 'fair').map((e) => e.team)).toEqual([prep.tours[0].core.tn[m0.b as number]]);

    const bytes = await buildDoc('certificates', input, { cert: { ...DEFAULT_CERT, signers: [{ name: 'Maria Beispiel', role: 'Turnierleitung' }] } });
    expect(await pages(bytes)).toBe(list.length);
    const text = await pdfText(bytes);
    expect(text).toContain('Mia Muster');
    expect(text).toContain('Bester Spieler');
    expect(text).toContain('Maria Beispiel');
    expect(text).toContain('Fair-Play-Preis');
  });

  it('Titel nach Wettbewerb', () => {
    expect(awardTitle('player', 'w')).toBe('Beste Spielerin');
    expect(awardTitle('keeper', 'm')).toBe('Bester Torwart');
    expect(awardTitle('player', 'mixed')).toBe('Beste Spielerin / Bester Spieler');
  });

  it('ohne Ergebnisse bleiben die Mannschaften offen, ohne Auswahl entsteht ein Hinweisblatt', async () => {
    const s = PRESETS[0].build();
    const input = inputOf(s);
    const prep = prepare(input, { mode: 'print', orientation: 'portrait', includeResults: true, includeRules: false });
    expect(certificateList(prep, input, DEFAULT_CERT).filter((e) => e.kind === 'place').every((e) => e.team === '')).toBe(true);
    const none = await buildDoc('certificates', input, { cert: { ...DEFAULT_CERT, places: false, player: false, keeper: false, fair: false } });
    expect(await pages(none)).toBe(1);
    expect(await pdfText(none)).toContain('keine Urkunde');
  });
});

describe('Schiedsrichterkarte und Turnierverlauf', () => {
  it('Karte mit Feld für die Fair-Play-Mannschaft', async () => {
    const text = await pdfText(await buildDoc('refcards', inputOf(PRESETS[0].build())));
    expect(text).toContain('Fair-Play-Mannschaft');
  });

  it('heißt Turnierverlauf, solange Spiele offen sind, danach Abschlussprotokoll', async () => {
    const s = PRESETS[0].build();
    const full = inputOf(s, true);
    const some = { ...full, results: Object.fromEntries(Object.entries(full.results).slice(0, 3)) };
    const interim = await pdfText(await buildDoc('report', { ...some, notes }));
    expect(interim).toContain('Turnierverlauf');
    expect(interim).toContain('Finale 15 Minuten');
    expect(interim).not.toContain('Unterschrift Turnierleitung');
    const final = await pdfText(await buildDoc('report', full));
    expect(final).toContain('Abschlussprotokoll');
    expect(final).toContain('Unterschrift Turnierleitung');
    expect(docFileName('report', s.venue, true)).toMatch(/_Turnierverlauf\.pdf$/);
    expect(docFileName('report', s.venue)).toMatch(/_Abschlussprotokoll\.pdf$/);
  });
});

describe('Spielstand als Absender', () => {
  it.each(['schedule', 'clipboard', 'refcards', 'doorsigns', 'fieldcards', 'report', 'certificates'] as DocKind[])('%s trägt die Adresse', async (kind) => {
    const text = await pdfText(await buildDoc(kind, inputOf(PRESETS[0].build(), true)));
    expect(text).toContain(BRAND_SITE);
    expect(text).toContain('Spielstand');
  });

  it('kein „Halle“ mehr in den Dokumenten (Turniere auch draußen)', async () => {
    const s = PRESETS[0].build();
    s.venue = { ...s.venue, title: 'Sommerturnier', hall: 'Sportplatz an der Au' };
    for (const kind of ['schedule', 'clipboard', 'report'] as DocKind[]) {
      const text = await pdfText(await buildDoc(kind, inputOf(s)));
      expect(text).not.toMatch(/Halle/);
    }
  });
});

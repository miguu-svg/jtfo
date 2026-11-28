import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { planTournaments } from '../src/engine/plan';
import { PRESETS, defaultVenue, newTournament } from '../src/engine/presets';
import { buildSchedule } from '../src/engine/scheduler';
import { simulateResults } from '../src/engine/simulate';
import type { AppState, Vote } from '../src/engine/types';
import { buildDoc, docFileName } from '../src/pdf/docs';
import type { DocInput, DocKind } from '../src/pdf/docs';
import { logoKey } from '../src/ui/logos';

/* ------------------------------------------------------------------ */
/* Hilfen                                                              */
/* ------------------------------------------------------------------ */

const preset = (id: string): AppState => (PRESETS.find((p) => p.id === id) ?? PRESETS[0]).build();

function inputOf(state: AppState, withResults = false, votes: Vote[] = []): DocInput {
  const plans = planTournaments(state);
  const schedule = buildSchedule(state.venue, plans, state.plan);
  return { venue: state.venue, plans, schedule, results: withResults ? simulateResults(state, 7) : {}, manual: {}, votes };
}

const pages = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

/** Anzahl eingebetteter Bilder (XObjects vom Typ Image). */
async function imageCount(bytes: Uint8Array): Promise<number> {
  const pdf = await PDFDocument.load(bytes);
  let n = 0;
  pdf.context.enumerateIndirectObjects().forEach(([, obj]) => {
    if (obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')) n++;
  });
  return n;
}

/** 1x1-PNG, rot */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

/** Großes Turnier: vier Turniere mit je sechs Mannschaften, jeder gegen jeden = 60 Spiele. */
function stress(): AppState {
  const base = preset('volley4');
  const venue = { ...defaultVenue(), courts: 4, courtNames: ['Feld 1', 'Feld 2', 'Feld 3', 'Feld 4'], title: 'Regionalfinale mit sehr vielen Spielen', end: '20:00' };
  const tournaments = (['handball', 'basketball', 'fussball', 'volleyball'] as const).map((sport, i) => ({
    ...newTournament(sport, 'U14', i % 2 ? 'w' : 'm', 6),
    format: 'rr' as const,
    teams: ['Gymnasium am Stadtpark Königs Wusterhausen', 'Oberschule Nord', 'Gesamtschule Lindenhof', 'Gymnasium Seeblick', 'Oberschule am Mühlenteich', 'Gesamtschule Süd'],
  }));
  return { ...base, venue, tournaments, results: {}, manual: {} };
}

const OUT = process.env.DOCS_OUT;
function keep(name: string, bytes: Uint8Array): void {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, name), bytes);
}

/* ------------------------------------------------------------------ */
/* Spielplan auf einer Seite                                           */
/* ------------------------------------------------------------------ */

describe('Spielplan auf einer A4-Seite', () => {
  it('passt für alle Beispiele in Hoch- und Querformat auf genau ein Blatt', async () => {
    for (const p of PRESETS) {
      for (const orientation of ['portrait', 'landscape'] as const) {
        const bytes = await buildDoc('schedule', inputOf(p.build(), true), { orientation });
        expect(await pages(bytes), `${p.id} ${orientation}`).toBe(1);
        keep(`schedule_${p.id}_${orientation}.pdf`, bytes);
        const page = (await PDFDocument.load(bytes)).getPage(0);
        const { width, height } = page.getSize();
        expect(width > height).toBe(orientation === 'landscape');
      }
    }
  });

  it('passt auch mit rund 60 Spielen auf ein Blatt', async () => {
    const input = inputOf(stress());
    expect(input.plans.reduce((n, tp) => n + tp.structure.matches.length, 0)).toBe(60);
    for (const orientation of ['portrait', 'landscape'] as const) {
      const bytes = await buildDoc('schedule', input, { orientation });
      expect(await pages(bytes), orientation).toBe(1);
      keep(`schedule_stress_${orientation}.pdf`, bytes);
    }
  });

  it('bricht erst um, wenn es wirklich nicht mehr passt, und wirft ohne Spiele nicht', async () => {
    const s = stress();
    const many: AppState = { ...s, tournaments: s.tournaments.map((t) => ({ ...t, teams: [...t.teams, 'Grundschule Mitte', 'Grundschule am Wald', 'Oberschule Ost', 'Gymnasium West', 'Oberschule Heide', 'Gymnasium Am Park'] })) };
    const input = inputOf(many);
    expect(input.plans.reduce((n, tp) => n + tp.structure.matches.length, 0)).toBe(264);
    const bytes = await buildDoc('schedule', input);
    expect(await pages(bytes)).toBeGreaterThan(1);
    keep('schedule_overflow.pdf', bytes);

    const empty = inputOf({ ...s, tournaments: [] });
    expect(await pages(await buildDoc('schedule', empty))).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* Schiedsrichterkarten                                                */
/* ------------------------------------------------------------------ */

describe('Schiedsrichterkarten', () => {
  it('druckt vier Karten je Blatt, eine je Spiel', async () => {
    for (const id of ['basket2', 'mix', 'volley4', 'handball1']) {
      const input = inputOf(preset(id));
      const n = input.plans.reduce((s, tp) => s + tp.structure.matches.length, 0);
      const bytes = await buildDoc('refcards', input);
      expect(await pages(bytes), id).toBe(Math.ceil(n / 4));
      keep(`refcards_${id}.pdf`, bytes);
    }
  });

  it('zeichnet den QR-Code nur mit Abstimmungsadresse und beschränkt sich auf ein Turnier', async () => {
    const state = preset('basket2');
    const input = inputOf(state);
    const plain = await buildDoc('refcards', input);
    const asked: number[] = [];
    const withQr = await buildDoc('refcards', input, {
      voteUrl: (nr) => {
        asked.push(nr);
        return `https://jtfo.vercel.app/?vote=ABC234&m=${nr}`;
      },
    });
    const total = input.plans.reduce((s, tp) => s + tp.structure.matches.length, 0);
    expect(asked).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    // der QR-Code besteht aus vielen Rechtecken: deutlich mehr Inhalt
    expect(withQr.length).toBeGreaterThan(plain.length * 1.5);
    keep('refcards_basket2_qr.pdf', withQr);

    const second = input.plans[1];
    const only = await buildDoc('refcards', input, { tId: second.cfg.id });
    expect(await pages(only)).toBe(Math.ceil(second.structure.matches.length / 4));
  });
});

/* ------------------------------------------------------------------ */
/* Kabinenschilder                                                     */
/* ------------------------------------------------------------------ */

describe('Kabinenschilder', () => {
  it('gibt jeder Mannschaft ein Blatt im Querformat', async () => {
    const state = preset('basket2');
    const input = inputOf(state);
    const teams = state.tournaments.reduce((n, t) => n + t.teams.length, 0);
    const bytes = await buildDoc('doorsigns', input);
    expect(await pages(bytes)).toBe(teams);
    const { width, height } = (await PDFDocument.load(bytes)).getPage(0).getSize();
    expect(width).toBeGreaterThan(height);
    expect(await imageCount(bytes)).toBe(0);
    expect(await pages(await buildDoc('doorsigns', input, { tId: state.tournaments[0].id }))).toBe(state.tournaments[0].teams.length);
  });

  it('bettet das Logo der Schule ein und übersteht kaputte Dateien', async () => {
    const state = preset('basket2');
    const input = inputOf(state);
    const school = state.tournaments[0].teams[0];
    const logos = { [logoKey(`  ${school.toUpperCase()} `)]: PNG, [logoKey(state.tournaments[0].teams[1])]: 'data:image/png;base64,AAAA', [logoKey(state.tournaments[0].teams[2])]: 'kein Bild' };
    const bytes = await buildDoc('doorsigns', input, { logos });
    expect(await imageCount(bytes)).toBeGreaterThanOrEqual(1);
    expect(await pages(bytes)).toBe(state.tournaments.reduce((n, t) => n + t.teams.length, 0));
    keep('doorsigns_basket2_logo.pdf', bytes);
  });
});

/* ------------------------------------------------------------------ */
/* Abschlussprotokoll                                                  */
/* ------------------------------------------------------------------ */

describe('Abschlussprotokoll', () => {
  it('entsteht ohne Ergebnisse und ohne Stimmen', async () => {
    for (const id of ['basket2', 'mix', 'volley4', 'handball1']) {
      const bytes = await buildDoc('report', inputOf(preset(id)));
      expect(await pages(bytes), id).toBeGreaterThanOrEqual(1);
      keep(`report_${id}_leer.pdf`, bytes);
    }
    const none = inputOf({ ...preset('basket2'), tournaments: [] });
    expect(await pages(await buildDoc('report', none))).toBe(1);
  });

  it('nimmt Ergebnisse und die Auszählung der Stimmen auf', async () => {
    const state = preset('handball1');
    const t = state.tournaments[0];
    const votes: Vote[] = [
      { id: 'a', tId: t.id, cat: 'player', team: 0, no: 7, at: 1 },
      { id: 'b', tId: t.id, cat: 'player', team: 0, no: 7, at: 2 },
      { id: 'c', tId: t.id, cat: 'player', team: 1, no: 11, at: 3 },
      { id: 'd', tId: t.id, cat: 'keeper', team: 2, no: 1, at: 4 },
      { id: 'e', tId: t.id, cat: 'keeper', team: 1, no: 12, at: 5 },
    ];
    const full = await buildDoc('report', inputOf(state, true, votes));
    const empty = await buildDoc('report', inputOf(state, false, []));
    expect(full.length).toBeGreaterThan(empty.length);
    keep('report_handball1_voll.pdf', full);
    for (const id of ['basket2', 'mix', 'volley4']) keep(`report_${id}_voll.pdf`, await buildDoc('report', inputOf(preset(id), true)));
  });
});

describe('Dateinamen', () => {
  it('nennen Veranstaltung, Datum und Dokument', () => {
    const venue = { ...defaultVenue(), title: 'Kreisfinale Fußball', date: '2026-10-07' };
    const names = (['schedule', 'refcards', 'doorsigns', 'report'] as DocKind[]).map((k) => docFileName(k, venue));
    expect(names).toEqual(['Kreisfinale-Fussball_2026-10-07_Spielplan-A4.pdf', 'Kreisfinale-Fussball_2026-10-07_Schiedsrichterkarten.pdf', 'Kreisfinale-Fussball_2026-10-07_Kabinenschilder.pdf', 'Kreisfinale-Fussball_2026-10-07_Abschlussprotokoll.pdf']);
    expect(docFileName('report', { ...venue, date: '' })).toContain('ohne-Datum');
  });
});

/* ------------------------------------------------------------------ */
/* Beispiele zum Ansehen (nur mit DOCS_OUT=<Ordner>)                   */
/* ------------------------------------------------------------------ */

describe.runIf(!!OUT)('Beispiel-PDFs', () => {
  it('schreibt je Dokument ein fertiges Beispiel', async () => {
    const basket = preset('basket2');
    const handball = preset('handball1');
    const ht = handball.tournaments[0];
    const votes: Vote[] = [
      { id: 'a', tId: ht.id, cat: 'player', team: 0, no: 7, at: 1 },
      { id: 'b', tId: ht.id, cat: 'player', team: 0, no: 7, at: 2 },
      { id: 'c', tId: ht.id, cat: 'player', team: 1, no: 11, at: 3 },
      { id: 'd', tId: ht.id, cat: 'keeper', team: 2, no: 1, at: 4 },
      { id: 'e', tId: ht.id, cat: 'keeper', team: 2, no: 1, at: 5 },
    ];
    const logoFile = path.join(OUT as string, 'logo.png');
    const logos = existsSync(logoFile) ? { [logoKey(basket.tournaments[0].teams[0])]: `data:image/png;base64,${readFileSync(logoFile).toString('base64')}` } : {};
    keep('Beispiel_Spielplan-A4.pdf', await buildDoc('schedule', inputOf(basket, true)));
    keep('Beispiel_Schiedsrichterkarten.pdf', await buildDoc('refcards', inputOf(handball), { voteUrl: (nr) => `https://jtfo.vercel.app/?vote=ABC234&m=${nr}` }));
    keep('Beispiel_Kabinenschilder.pdf', await buildDoc('doorsigns', inputOf(basket), { logos }));
    keep('Beispiel_Abschlussprotokoll.pdf', await buildDoc('report', inputOf(handball, true, votes)));
    const big = stress();
    keep('doorsigns_stress.pdf', await buildDoc('doorsigns', inputOf(big), { tId: big.tournaments[0].id }));
  });
});

/* ------------------------------------------------------------------ */
/* Klemmbrett                                                          */
/* ------------------------------------------------------------------ */

/** Turnier mit 8 Mannschaften jeder gegen jeden: 28 Spiele auf einem Blatt. */
function eightRoundRobin(sport: 'fussball' | 'volleyball'): AppState {
  const base = preset('verein8');
  const t = { ...newTournament(sport, 'Herren', 'm', 8), format: 'rr' as const, ruleset: base.tournaments[0].ruleset };
  return { ...base, tournaments: [t], results: {}, manual: {} };
}

describe('Klemmbrett', () => {
  it('hat je Turnier genau ein Blatt, für alle Beispiele mit und ohne Ergebnisse', async () => {
    for (const p of PRESETS) {
      for (const withResults of [false, true]) {
        const input = inputOf(p.build(), withResults);
        const bytes = await buildDoc('clipboard', input, { liveUrl: 'https://example.org/?live=ABC234' });
        expect(await pages(bytes), `${p.id} ${withResults}`).toBe(input.plans.length);
        if (withResults) keep(`clipboard_${p.id}.pdf`, bytes);
      }
    }
  });

  it('bleibt auch bei 8 Mannschaften jeder gegen jeden und bei Satzspielen auf einem Blatt', async () => {
    for (const sport of ['fussball', 'volleyball'] as const) {
      const state = eightRoundRobin(sport);
      const input = inputOf(state, true);
      expect(input.plans[0].structure.matches.length).toBe(28);
      const bytes = await buildDoc('clipboard', input, { liveUrl: 'https://example.org/?live=ABC234', orgLogo: PNG });
      expect(await pages(bytes), sport).toBe(1);
      keep(`clipboard_8rr_${sport}.pdf`, bytes);
    }
  });

  it('zeigt nur das gewählte Turnier', async () => {
    const state = preset('basket2');
    const input = inputOf(state);
    const bytes = await buildDoc('clipboard', input, { tId: state.tournaments[1].id });
    expect(await pages(bytes)).toBe(1);
  });

  it('bettet das Logo des Veranstalters ein und übersteht ein kaputtes Logo', async () => {
    const input = inputOf(preset('verein8'));
    expect(await imageCount(await buildDoc('clipboard', input, {}))).toBe(0);
    expect(await imageCount(await buildDoc('clipboard', input, { orgLogo: PNG }))).toBe(1);
    // kaputte oder fremde Angaben: ohne Logo, aber ohne Fehler
    for (const bad of ['data:image/png;base64,AAAA', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', 'https://example.org/logo.png']) {
      const bytes = await buildDoc('clipboard', input, { orgLogo: bad });
      expect(await pages(bytes)).toBe(1);
      expect(await imageCount(bytes)).toBe(0);
    }
    // auch Spielplan, Protokoll und Kabinenschilder tragen es
    for (const kind of ['schedule', 'report', 'doorsigns'] as DocKind[]) {
      expect(await imageCount(await buildDoc(kind, input, { orgLogo: PNG })), kind).toBeGreaterThanOrEqual(1);
    }
  });

  it('enthält den QR-Code nur mit Adresse und heißt …_Klemmbrett.pdf', async () => {
    const input = inputOf(preset('verein8'));
    const withQr = await buildDoc('clipboard', input, { liveUrl: 'https://example.org/?live=ABC234' });
    const without = await buildDoc('clipboard', input, {});
    // ein QR-Code besteht aus vielen Rechtecken: die Datei wird deutlich größer
    expect(withQr.length).toBeGreaterThan(without.length + 1500);
    expect(docFileName('clipboard', input.venue)).toMatch(/_Klemmbrett\.pdf$/);
  });

  it('schreibt für ein leeres Turnier keine leere Datei', async () => {
    const state = preset('verein8');
    const input = inputOf({ ...state, tournaments: [] });
    expect(await pages(await buildDoc('clipboard', input, {}))).toBe(1);
  });
});

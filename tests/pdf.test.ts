import { describe, expect, it, vi } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { jtCells } from '../src/engine/core/standings-core.js';
import { planTournament, planTournaments, resolvePlan, toCore } from '../src/engine/plan';
import { PRESETS, defaultVenue, newTournament } from '../src/engine/presets';
import { matchMinutes } from '../src/engine/rules';
import { rng, toMin } from '../src/engine/time';
import type { AppState, FormatId, PdfOptions, RawResult, ScheduleItem, ScheduleResult, SportId, TournamentPlan, Venue } from '../src/engine/types';
import { buildPdf, pdfFileName } from '../src/pdf/buildPdf';
import type { PdfInput } from '../src/pdf/buildPdf';
import { prepare } from '../src/pdf/model';
import { KEYSTROKE_JS, VALIDATE_JS, coreForPdf } from '../src/pdf/pdfScript';
import { isWinAnsi, slug, winAnsi } from '../src/pdf/winansi';

/* ------------------------------------------------------------------ */
/* Hilfen                                                              */
/* ------------------------------------------------------------------ */

/** Einfacher Zeitplan: erst alle Vorrundenspiele, dann die Finalrunden, immer auf das früheste freie Feld. */
function seqSchedule(venue: Venue, plans: TournamentPlan[]): ScheduleResult {
  const first = toMin(venue.start) + venue.setupMin + venue.openingMin;
  const free: number[] = Array.from({ length: venue.courts }, () => first);
  const items: ScheduleItem[] = [];
  const byId: Record<string, ScheduleItem> = {};
  const windows: ScheduleResult['windows'] = {};
  const queue = [
    ...plans.flatMap((tp) => tp.structure.matches.filter((m) => m.phase === 'group').map((m) => ({ tp, m }))),
    ...plans.flatMap((tp) => tp.structure.matches.filter((m) => m.phase === 'ko').map((m) => ({ tp, m }))),
  ];
  for (const { tp, m } of queue) {
    const allowed = (tp.cfg.courts ?? free.map((_, i) => i)).filter((c) => c < venue.courts);
    const span = Math.min(Math.max(1, tp.rules.params.courtSpan), venue.courts);
    let court = allowed[0] ?? 0;
    for (const c of allowed) if (free[c] < free[court]) court = c;
    if (court + span > venue.courts) court = venue.courts - span;
    const start = Math.max(...free.slice(court, court + span));
    const end = start + matchMinutes(tp.rules.params, m.phase === 'ko');
    const slotEnd = end + tp.rules.params.changeoverMin;
    for (let c = court; c < court + span; c++) free[c] = slotEnd;
    const item: ScheduleItem = { matchId: m.id, tId: tp.cfg.id, court, span, start, end, slotEnd };
    items.push(item);
    byId[m.id] = item;
    const w = windows[tp.cfg.id] ?? { start, end, games: 0 };
    windows[tp.cfg.id] = { start: Math.min(w.start, start), end: Math.max(w.end, end), games: w.games + 1 };
  }
  const endOfPlay = Math.max(first, ...items.map((i) => i.end));
  const latestEnd = toMin(venue.end) - venue.teardownMin - venue.ceremonyMin - venue.reserveMin;
  return { items, byId, unscheduled: [], firstStart: first, latestEnd, endOfPlay, overrun: Math.max(0, endOfPlay - latestEnd), teamStats: [], windows, courtLoad: free.map(() => 0), cost: 0 };
}

function randomRaw(tp: TournamentPlan, ko: boolean, r: () => number, small: boolean): RawResult {
  const t = tp.rules.sport.scoring;
  if (t === 'sets') {
    const need = Math.max(1, tp.rules.params.setsToWin);
    const out: RawResult = [];
    let a = 0;
    let b = 0;
    while (a < need && b < need) {
      const lose = small ? 20 + Math.floor(r() * 3) : Math.floor(r() * 24);
      if (r() < 0.5) {
        out.push(25, lose);
        a++;
      } else {
        out.push(lose, 25);
        b++;
      }
    }
    while (out.length < (need * 2 - 1) * 2) out.push(null);
    return out;
  }
  if (t === 'agg') {
    const g = small ? 3 + Math.floor(r() * 2) : Math.floor(r() * 8);
    return [g, 7 - g, g * 2 + (small ? 0 : Math.floor(r() * 3)), (7 - g) * 2 + (small ? 0 : Math.floor(r() * 3)), small ? 200 : 150 + Math.floor(r() * 99), small ? 200 : 150 + Math.floor(r() * 99)];
  }
  const max = small ? 2 : 14;
  const x = Math.floor(r() * (max + 1));
  const y = Math.floor(r() * (max + 1));
  if (ko && x === y) return r() < 0.5 ? [x, y, 4, 3] : [x, y, 2, 5];
  return ko ? [x, y, null, null] : [x, y];
}

/** Ergebnisse für einen Anteil der Spiele; Finalrunde nur, wenn es auch Vorrundenergebnisse gibt. */
function randomResults(plans: TournamentPlan[], seed: number, share: number, small: boolean): { results: Record<string, RawResult>; manual: Record<string, Record<number, number>> } {
  const r = rng(seed);
  const results: Record<string, RawResult> = {};
  const manual: Record<string, Record<number, number>> = {};
  plans.forEach((tp) => {
    tp.structure.matches.forEach((m) => {
      if (r() < share) results[m.id] = randomRaw(tp, m.phase === 'ko', r, small);
    });
    if (small && tp.rules.params.tiebreakers.includes('manual')) {
      const man: Record<number, number> = {};
      tp.cfg.teams.forEach((_, i) => {
        if (r() < 0.7) man[i] = 1 + Math.floor(r() * 4);
      });
      manual[tp.cfg.id] = man;
    }
  });
  return { results, manual };
}

function inputOf(state: AppState, results: Record<string, RawResult> = {}, manual: Record<string, Record<number, number>> = {}): PdfInput {
  const plans = planTournaments(state);
  return { venue: state.venue, plans, schedule: seqSchedule(state.venue, plans), results, manual };
}

const OPT = (mode: PdfOptions['mode'], orientation: PdfOptions['orientation'] = 'portrait', includeResults = true): PdfOptions => ({ mode, orientation, includeResults, includeRules: true });

interface Extracted {
  doc: PDFDocument;
  pages: number;
  docScript: string;
  /** Feldname -> Aktionen und Anfangswert */
  fields: Map<string, { K?: string; V?: string; C?: string; value: string; widgets: number; readOnly: boolean }>;
  co: number;
}

function jsOf(dict: PDFDict | undefined, key: string): string | undefined {
  const act = dict?.lookupMaybe(PDFName.of(key), PDFDict);
  const js = act?.lookup(PDFName.of('JS'));
  if (js instanceof PDFString || js instanceof PDFHexString) return js.decodeText();
  return undefined;
}

async function extract(bytes: Uint8Array): Promise<Extracted> {
  const doc = await PDFDocument.load(bytes);
  let docScript = '';
  const names = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const jsTree = names?.lookupMaybe(PDFName.of('JavaScript'), PDFDict);
  const arr = jsTree?.lookupMaybe(PDFName.of('Names'), PDFArray);
  if (arr) {
    for (let i = 1; i < arr.size(); i += 2) {
      const act = arr.lookup(i, PDFDict);
      const js = act.lookup(PDFName.of('JS'));
      if (js instanceof PDFString || js instanceof PDFHexString) docScript += js.decodeText() + '\n';
    }
  }
  const fields: Extracted['fields'] = new Map();
  let co = 0;
  const acro = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (acro) {
    const form = doc.getForm();
    form.getFields().forEach((f) => {
      const aa = f.acroField.dict.lookupMaybe(PDFName.of('AA'), PDFDict);
      const tf = form.getTextField(f.getName());
      fields.set(f.getName(), { K: jsOf(aa, 'K'), V: jsOf(aa, 'V'), C: jsOf(aa, 'C'), value: tf.getText() ?? '', widgets: f.acroField.getWidgets().length, readOnly: f.isReadOnly() });
    });
    co = acro.lookupMaybe(PDFName.of('CO'), PDFArray)?.size() ?? 0;
  }
  return { doc, pages: doc.getPageCount(), docScript, fields, co };
}

/** Nachgebaute Acrobat-Umgebung: Dokument-Skript läuft mit this = Dokument, Feld-Skripte im selben Gültigkeitsbereich. */
function acrobat(ex: Extracted, style: 'valueAsString' | 'value') {
  const store = new Map<string, string>();
  ex.fields.forEach((f, name) => store.set(name, f.value));
  const doc = {
    getField(name: string) {
      if (!store.has(name)) return null;
      const s = store.get(name) as string;
      // Acrobat liefert über .value Zahlen, wenn der Inhalt wie eine Zahl aussieht
      const value = s !== '' && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s;
      return style === 'valueAsString' ? { value, valueAsString: s } : { value };
    },
  };
  const evaluator = new Function(`${ex.docScript}\nreturn function (__code, event) { return eval(__code); };`).call(doc) as (code: string, event: Record<string, unknown>) => unknown;
  return {
    store,
    /** Eingabe wie im Viewer: Wert setzen, Validate ausführen, dann alle berechneten Felder neu rechnen. */
    commit(name: string, value: string) {
      const f = ex.fields.get(name);
      if (!f) throw new Error(`Feld fehlt: ${name}`);
      // Validate entscheidet, ob der Viewer den Wert übernimmt
      const event = { value, rc: true };
      if (f.V) evaluator(f.V, event);
      if (event.rc) store.set(name, value);
      return event.rc;
    },
    calculate() {
      ex.fields.forEach((f, name) => {
        if (!f.C) return;
        const event = { value: store.get(name) ?? '', rc: true };
        evaluator(f.C, event);
        store.set(name, String(event.value));
      });
    },
    run: evaluator,
  };
}

function expectedCells(plans: TournamentPlan[], results: Record<string, RawResult>, manual: Record<string, Record<number, number>>): Record<string, string> {
  const out: Record<string, string> = {};
  plans.forEach((tp, ti) => {
    const res = resolvePlan(tp, results, manual[tp.cfg.id] ?? null);
    const cells = jtCells(toCore(tp), res, `t${ti}_`);
    Object.keys(cells).forEach((k) => {
      // ohne Unentschieden gibt es im PDF keine Spalte "U"
      if (k.endsWith('_d') && !tp.rules.params.allowDraw) return;
      out[k] = cells[k];
    });
  });
  return out;
}

function stateFor(sport: SportId, cls: string, teams: number, format: FormatId, extra: { place3?: boolean; placement?: boolean } = {}): AppState {
  const names = Array.from({ length: teams }, (_, i) => `Schule ${String.fromCharCode(65 + i)}`);
  const venue = { ...defaultVenue(), courts: 2, courtNames: ['Feld 1', 'Feld 2'] };
  return {
    v: 1,
    step: 0,
    venue,
    tournaments: [newTournament(sport, cls, 'm', names, { format, place3: extra.place3 ?? true, placement: extra.placement ?? false })],
    results: {},
    manual: {},
    plan: { mode: 'parallel', seed: 0, lookahead: 0, wRound: 1, wWait: 1, wBalance: 1 },
    pdf: OPT('interactive'),
  };
}

/** Beispiel-PDFs schreiben: JTFO_PDF_OUT=/pfad npx vitest run tests/pdf.test.ts */
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const OUT = env.JTFO_PDF_OUT;
async function save(name: string, bytes: Uint8Array): Promise<void> {
  if (!OUT) return;
  const fsName = 'node:fs';
  const fs = (await import(/* @vite-ignore */ fsName)) as { mkdirSync: (p: string, o: { recursive: boolean }) => void; writeFileSync: (p: string, d: Uint8Array) => void };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/${name}`, bytes);
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe('Zeichensatz', () => {
  it('lässt nur Zeichen durch, die Helvetica darstellen kann', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let cp = 0; cp < 0x2200; cp++) {
      if (isWinAnsi(cp)) expect(() => font.encodeText(String.fromCodePoint(cp))).not.toThrow();
    }
    const wild = 'Grundschule 🏐 «Am Fließ» → Łódź/Čapek – Ω Школа 東京\t\n ½ ﬁ';
    const clean = winAnsi(wild);
    expect(() => font.encodeText(clean)).not.toThrow();
    expect(clean).toContain('Grundschule');
    expect(clean).toContain('Fließ');
    expect(clean).toContain('Lódz/Capek');
    expect(clean).toContain('->');
    expect(winAnsi('🏐🏐')).toBe('');
    expect(winAnsi(null)).toBe('');
  });

  it('bildet Dateinamen nur aus A–Z, a–z, 0–9, Punkt, Unterstrich, Bindestrich', () => {
    expect(slug('Kreisfinale Basketball')).toBe('Kreisfinale-Basketball');
    expect(slug('Fußball & Übung / Größe')).toBe('Fussball-Uebung-Groesse');
    expect(slug('🏐')).toBe('Turnierplan');
    const v = { ...defaultVenue(), title: 'Kreisfinale Basketball', date: '2026-12-03' };
    expect(pdfFileName(v, OPT('interactive'))).toBe('Kreisfinale-Basketball_2026-12-03_interaktiv.pdf');
    expect(pdfFileName({ ...v, title: 'Über/Größe: "Test"', date: 'kaputt' }, OPT('print'))).toMatch(/^[A-Za-z0-9._-]+_druck\.pdf$/);
  });
});

describe('Skript im PDF', () => {
  it('Kern ohne Kommentare und ohne export, sonst unverändert lauffähig', () => {
    const src = coreForPdf();
    expect(src).not.toMatch(/\bexport\b/);
    expect(src).not.toMatch(/\/\*/);
    expect(src).toMatch(/function jtResolve\(/);
    // ES5: keine Pfeilfunktionen, kein let/const, keine Template-Strings
    expect(src).not.toMatch(/=>|\blet\b|\bconst\b|`/);
    expect(() => new Function(src)).not.toThrow();
  });

  it('Tastatur-Aktion lässt nur Ziffern zu', () => {
    const run = (change: string, willCommit = false) => {
      const event = { change, willCommit, rc: true };
      new Function('event', KEYSTROKE_JS)(event);
      return event.rc;
    };
    expect(run('5')).toBe(true);
    expect(run('12')).toBe(true);
    expect(run('')).toBe(true);
    expect(run('a')).toBe(false);
    expect(run('-')).toBe(false);
    expect(run('1.5')).toBe(false);
    expect(run(' ')).toBe(false);
    expect(run('abc', true)).toBe(true);
  });
});

describe('Erzeugung', () => {
  for (const preset of PRESETS) {
    for (const mode of ['interactive', 'print'] as const) {
      for (const orientation of ['portrait', 'landscape'] as const) {
        it(`${preset.id}: ${mode}, ${orientation}`, async () => {
          const state = preset.build();
          const input = inputOf(state);
          const bytes = await buildPdf(input, OPT(mode, orientation));
          expect(bytes.byteLength).toBeGreaterThan(3000);
          const ex = await extract(bytes);
          expect(ex.pages).toBeGreaterThan(1);
          const size = ex.doc.getPage(0).getSize();
          expect(size.width > size.height).toBe(orientation === 'landscape');
          const matches = input.plans.reduce((n, tp) => n + tp.structure.matches.length, 0);
          if (mode === 'print') {
            expect(ex.fields.size).toBe(0);
            expect(ex.docScript).toBe('');
          } else {
            const inputs = [...ex.fields.entries()].filter(([n]) => n.startsWith('r_'));
            const calcs = [...ex.fields.entries()].filter(([n]) => n.startsWith('o_'));
            expect(inputs.length).toBeGreaterThanOrEqual(matches * 2);
            inputs.forEach(([, f]) => {
              expect(f.K).toBe(KEYSTROKE_JS);
              expect(f.V).toBe(VALIDATE_JS);
              expect(f.readOnly).toBe(false);
              expect(f.widgets).toBe(2); // Gesamtplan + Turnierblatt
            });
            // jedes berechnete Feld: eigene Calculate-Aktion, schreibgeschützt, im /CO-Array
            const want = expectedCells(input.plans, {}, {});
            expect(calcs.length).toBe(Object.keys(want).length);
            expect(ex.co).toBe(calcs.length);
            calcs.forEach(([name, f]) => {
              const key = name.slice(2);
              expect(f.C).toBe(`event.value=JT_v("${key}");`);
              expect(f.readOnly).toBe(true);
              expect(f.value).toBe(want[key]);
            });
            expect(ex.docScript).toContain('function jtResolve(');
            expect(ex.docScript).toContain('var JT_CFG = [');
            // reines ASCII: jeder Viewer liest das Skript gleich
            expect(/^[\x20-\x7e\n]*$/.test(ex.docScript)).toBe(true);
          }
          await save(`${preset.id}_${mode === 'interactive' ? 'interaktiv' : 'druck'}_${orientation === 'portrait' ? 'hoch' : 'quer'}.pdf`, bytes);
        });
      }
    }
  }

  it('übernimmt eingetragene Ergebnisse und rechnet die Anfangswerte vor', async () => {
    const state = (PRESETS.find((p) => p.id === 'handball1') ?? PRESETS[0]).build(); // Handball, 6 + 3 Teams
    const plans = planTournaments(state);
    const { results, manual } = randomResults(plans, 7, 1, false);
    const input: PdfInput = { venue: state.venue, plans, schedule: seqSchedule(state.venue, plans), results, manual };
    const bytes = await buildPdf(input, OPT('interactive'));
    await save('handball1_interaktiv_mit_ergebnissen.pdf', bytes);
    const ex = await extract(bytes);
    const want = expectedCells(plans, results, manual);
    let checked = 0;
    ex.fields.forEach((f, name) => {
      if (!name.startsWith('o_')) return;
      expect(f.value, name).toBe(want[name.slice(2)]);
      checked++;
    });
    expect(checked).toBeGreaterThan(50);
    // Eingabefelder tragen die Ergebnisse
    const prep = prepare(input, OPT('interactive'));
    prep.rows.forEach((r) => {
      (results[r.m.id] ?? []).forEach((v, i) => {
        if (v === null || v === undefined) return;
        expect(ex.fields.get(`r_${r.mk}_${i}`)?.value).toBe(String(v));
      });
    });
    // ohne includeResults bleibt alles leer
    const blank = await extract(await buildPdf(input, OPT('interactive', 'portrait', false)));
    blank.fields.forEach((f, name) => {
      if (name.startsWith('r_')) expect(f.value).toBe('');
    });
    const printed = await buildPdf(input, OPT('print', 'landscape'));
    await save('handball1_druck_mit_ergebnissen_quer.pdf', printed);
    expect((await extract(printed)).fields.size).toBe(0);
  });

  it('verkraftet Teamnamen mit Emoji, fremden Schriften und Überlänge', async () => {
    const state = stateFor('volleyball', 'U14', 6, 'auto');
    state.tournaments[0].teams = ['🏐 Volley-Füchse 🦊', 'Школа №5', '東京学校', 'Łódź «Čapek» → Ωmega', '', 'Gymnasium mit einem wirklich außerordentlich langen Namen am Rande der Kreisstadt (Sekundarstufe I und II)'];
    state.venue.title = 'Schulsporttag 🏆 – „Große Halle“';
    state.venue.hall = 'Halle\tmit\nUmbruch';
    state.venue.courtNames = ['Feld 🅰', 'Netz 2'];
    for (const mode of ['interactive', 'print'] as const) {
      const bytes = await buildPdf(inputOf(state), OPT(mode));
      const ex = await extract(bytes);
      expect(ex.pages).toBeGreaterThan(1);
      if (mode === 'interactive') {
        // Namen im Skript sind bereits druckbar – der Viewer kann sie mit Helvetica zeichnen
        const font = await ex.doc.embedFont(StandardFonts.Helvetica);
        ex.fields.forEach((f) => expect(() => font.encodeText(f.value)).not.toThrow());
        expect(ex.fields.get('o_t0_g0r2_nm')?.value).toBe('Team 5');
        await save('sonderzeichen_interaktiv.pdf', bytes);
      }
    }
  });

  it('kommt mit leerem Turniertag und fehlendem Zeitplan zurecht', async () => {
    const state = stateFor('handball', 'U14', 4, 'rr');
    const plans = planTournaments(state);
    const empty: ScheduleResult = { items: [], byId: {}, unscheduled: plans[0].structure.matches.map((m) => m.id), firstStart: 600, latestEnd: 900, endOfPlay: 600, overrun: 0, teamStats: [], windows: {}, courtLoad: [], cost: 0 };
    for (const mode of ['interactive', 'print'] as const) {
      expect((await buildPdf({ venue: state.venue, plans, schedule: empty, results: {}, manual: {} }, OPT(mode))).byteLength).toBeGreaterThan(2000);
      expect((await buildPdf({ venue: state.venue, plans: [], schedule: empty, results: {}, manual: {} }, OPT(mode))).byteLength).toBeGreaterThan(1000);
    }
  });
});

describe('JavaScript im PDF rechnet wie die App', () => {
  const cases: { name: string; state: () => AppState }[] = [
    { name: 'Badminton, 4 Teams, jeder gegen jeden', state: () => stateFor('badminton', 'U14', 4, 'rr') },
    { name: 'Basketball, 6 Teams, Staffeln + Halbfinale', state: () => stateFor('basketball', 'U15', 6, 'auto') },
    { name: 'Handball, 7 Teams, Staffeln + Halbfinale + Platzierungsspiele', state: () => stateFor('handball', 'U14', 7, 'groups_sf', { placement: true }) },
    { name: 'Handball, 8 Teams, Staffeln ohne Spiel um Platz 3', state: () => stateFor('handball', 'U16', 8, 'groups_sf', { place3: false }) },
    { name: 'Zweifelderball, 5 Teams, Rückrunde', state: () => stateFor('zweifelderball', 'U14', 5, 'rr2') },
    { name: 'Zweifelderball, 8 Teams, Platzierungsspiele direkt', state: () => stateFor('zweifelderball', 'U14', 8, 'groups_cross', { placement: true }) },
    { name: 'Fußball U15, 5 Teams', state: () => stateFor('fussball', 'U15', 5, 'rr') },
    { name: 'Fußball U13 (DFB-Schul-Cup), 6 Teams', state: () => stateFor('fussball', 'U13', 6, 'auto') },
    { name: 'Volleyball, 6 Teams, Staffeln + Halbfinale', state: () => stateFor('volleyball', 'U16', 6, 'auto', { placement: true }) },
    { name: 'Volleyball, 3 Teams', state: () => stateFor('volleyball', 'U14', 3, 'rr') },
    { name: 'Vier Turniere gemischt', state: () => (PRESETS.find((p) => p.id === 'volley4') ?? PRESETS[0]).build() },
    { name: 'Zwei Sportarten', state: () => (PRESETS.find((p) => p.id === 'mix') ?? PRESETS[0]).build() },
  ];

  for (const c of cases) {
    it(c.name, async () => {
      const state = c.state();
      const plans = planTournaments(state);
      const input: PdfInput = { venue: state.venue, plans, schedule: seqSchedule(state.venue, plans), results: {}, manual: {} };
      const opts = OPT('interactive');
      const ex = await extract(await buildPdf(input, opts));
      const prep = prepare(input, opts);
      let compared = 0;

      for (const style of ['valueAsString', 'value'] as const) {
        for (let round = 0; round < 6; round++) {
          const env = acrobat(ex, style);
          // knappe Ergebnisse erzeugen viele Gleichstände, volle Runden lösen die Finalrunde auf
          const small = round % 2 === 1;
          const share = round < 2 ? 1 : round < 4 ? 0.6 : 0.25;
          const { results, manual } = randomResults(plans, 100 + round * 17 + (style === 'value' ? 1000 : 0), share, small);
          prep.rows.forEach((r) => {
            const raw = results[r.m.id];
            if (!raw) return;
            raw.forEach((v, i) => {
              if (v !== null && v !== undefined) env.commit(`r_${r.mk}_${i}`, String(v));
            });
          });
          plans.forEach((tp, ti) => {
            Object.entries(manual[tp.cfg.id] ?? {}).forEach(([team, rank]) => env.commit(`e_t${ti}_${team}`, String(rank)));
          });
          env.calculate();
          const want = expectedCells(plans, results, manual);
          Object.keys(want).forEach((key) => {
            expect(env.store.get(`o_${key}`), `${style}/${round}/${key}`).toBe(want[key]);
            compared++;
          });
        }
      }
      expect(compared).toBeGreaterThan(100);
    });
  }

  it('rechnet auch ohne Validate-Aktion neu, sobald der Zwischenspeicher älter als 250 ms ist', async () => {
    const state = stateFor('handball', 'U14', 3, 'rr');
    const plans = planTournaments(state);
    const input: PdfInput = { venue: state.venue, plans, schedule: seqSchedule(state.venue, plans), results: {}, manual: {} };
    const ex = await extract(await buildPdf(input, OPT('interactive')));
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
      const env = acrobat(ex, 'valueAsString');
      env.calculate();
      expect(env.store.get('o_t0_g0r0_pts')).toBe('0');
      // Wert ändern, ohne dass der Viewer Validate auslöst
      env.store.set('r_m0_0', '9');
      env.store.set('r_m0_1', '2');
      env.calculate();
      expect(env.store.get('o_t0_g0r0_pts')).toBe('0'); // noch der Zwischenspeicher
      vi.advanceTimersByTime(300);
      env.calculate();
      expect(env.store.get('o_t0_g0r0_pts')).toBe('2');
      expect(env.store.get('o_t0_g0r0_v0')).toBe('9:2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('weist beim Bestätigen alles ab, was keine Zahl ist', async () => {
    const state = stateFor('handball', 'U14', 3, 'rr');
    const plans = planTournaments(state);
    const input: PdfInput = { venue: state.venue, plans, schedule: seqSchedule(state.venue, plans), results: {}, manual: {} };
    const ex = await extract(await buildPdf(input, OPT('interactive')));
    const env = acrobat(ex, 'valueAsString');
    expect(env.commit('r_m0_0', '8x')).toBe(false);
    expect(env.commit('r_m0_0', '-3')).toBe(false);
    expect(env.commit('r_m0_0', '1.5')).toBe(false);
    expect(env.store.get('r_m0_0')).toBe('');
    expect(env.commit('r_m0_0', '8')).toBe(true);
    expect(env.commit('r_m0_1', '')).toBe(true);
    expect(env.commit('r_m0_1', '5')).toBe(true);
    env.calculate();
    expect(env.store.get('o_t0_g0r0_v0')).toBe('8:5');
    // Feld wieder leeren -> Spiel gilt als nicht gespielt
    expect(env.commit('r_m0_1', '')).toBe(true);
    env.calculate();
    expect(env.store.get('o_t0_g0r0_v0')).toBe('0:0');
  });

  it('löst Finalpaarungen und Endplatzierung erst mit vollständiger Vorrunde auf', async () => {
    const tp = planTournament(newTournament('handball', 'U14', 'm', ['A', 'B', 'C', 'D', 'E', 'F']), 0);
    const venue = defaultVenue();
    const input: PdfInput = { venue, plans: [tp], schedule: seqSchedule(venue, [tp]), results: {}, manual: {} };
    const ex = await extract(await buildPdf(input, OPT('interactive')));
    const env = acrobat(ex, 'valueAsString');
    const prep = prepare(input, OPT('interactive'));
    env.calculate();
    expect(env.store.get('o_t0_kSF1_a')).toBe('1. Staffel A');
    expect(env.store.get('o_t0_kF_a')).toBe('Sieger Halbfinale 1');
    expect(env.store.get('o_t0_p0')).toBe('');
    // Vorrunde: das Team mit dem kleineren Index gewinnt immer
    prep.rows.filter((r) => r.m.phase === 'group').forEach((r) => {
      const lowFirst = (r.m.a as number) < (r.m.b as number);
      env.commit(`r_${r.mk}_0`, lowFirst ? '10' : '5');
      env.commit(`r_${r.mk}_1`, lowFirst ? '5' : '10');
    });
    env.calculate();
    expect(env.store.get('o_t0_kSF1_a')).toBe('A');
    expect(env.store.get('o_t0_kSF1_b')).toBe('D');
    expect(env.store.get('o_t0_g0r0_rk')).toBe('1.');
    const mk = (ko: string) => prep.rows.find((r) => r.m.koId === ko)!.mk;
    // Halbfinale 1 unentschieden -> Entscheid; Halbfinale 2 klar
    env.commit(`r_${mk('SF1')}_0`, '12');
    env.commit(`r_${mk('SF1')}_1`, '12');
    env.calculate();
    expect(env.store.get('o_t0_kF_a')).toBe('Sieger Halbfinale 1');
    env.commit(`r_${mk('SF1')}_2`, '4');
    env.commit(`r_${mk('SF1')}_3`, '3');
    env.commit(`r_${mk('SF2')}_0`, '9');
    env.commit(`r_${mk('SF2')}_1`, '14');
    env.commit(`r_${mk('P3')}_0`, '7');
    env.commit(`r_${mk('P3')}_1`, '6');
    env.commit(`r_${mk('F')}_0`, '11');
    env.commit(`r_${mk('F')}_1`, '13');
    env.calculate();
    expect(env.store.get('o_t0_kF_a')).toBe('A');
    expect(env.store.get('o_t0_kF_b')).toBe('C');
    expect([0, 1, 2, 3, 4, 5].map((i) => env.store.get(`o_t0_p${i}`))).toEqual(['C', 'A', 'D', 'B', 'E', 'F']);
  });
});

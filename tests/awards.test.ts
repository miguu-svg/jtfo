import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { initialStore, storeReducer, type Action, type Store } from '../src/state/store';
import { planTournaments } from '../src/engine/plan';
import { PRESETS } from '../src/engine/presets';
import { buildSchedule } from '../src/engine/scheduler';
import type { AppState, Award, Vote } from '../src/engine/types';
import { buildDoc } from '../src/pdf/docs';

const preset = (id: string): AppState => {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Beispiel ${id} fehlt`);
  return p.build();
};

function play(st: Store, steps: Array<Action | [Action, number]>, start = 1_000_000): Store {
  let at = start;
  return steps.reduce<Store>((acc, s) => {
    const [action, gap] = Array.isArray(s) ? s : [s, 5000];
    at += gap;
    return storeReducer(acc, { action, at });
  }, st);
}

const A = (team: number | null, no: number | null, name = ''): Award => ({ team, no, name });

/* ------------------------------------------------------------------ */
/* Zustand                                                             */
/* ------------------------------------------------------------------ */

describe('Auszeichnungen im Zustand', () => {
  const base = preset('verein8');
  const tId = base.tournaments[0].id;

  it('setzt, ändert, leert und nimmt zurück', () => {
    let st = play(initialStore(base), [{ type: 'award', tId, cat: 'player', value: A(2, 7, 'Lena') }]);
    expect(st.present.awards?.[tId]?.player).toEqual(A(2, 7, 'Lena'));
    expect(st.past.at(-1)?.label).toBe('Auszeichnung');

    st = play(st, [{ type: 'award', tId, cat: 'keeper', value: A(1, 1) }]);
    expect(st.present.awards?.[tId]?.keeper).toEqual(A(1, 1));

    st = play(st, [{ type: 'award', tId, cat: 'player', value: null }]);
    expect(st.present.awards?.[tId]?.player).toBeUndefined();
    expect(st.present.awards?.[tId]?.keeper).toEqual(A(1, 1));

    st = play(st, [{ type: 'undo' }]);
    expect(st.present.awards?.[tId]?.player).toEqual(A(2, 7, 'Lena'));
  });

  it('fasst Tippen im Namen zu einem Schritt zusammen und kürzt lange Namen', () => {
    let st = play(initialStore(base), [
      [{ type: 'award', tId, cat: 'player', value: A(0, 9, 'L') }, 5000],
      [{ type: 'award', tId, cat: 'player', value: A(0, 9, 'Le') }, 200],
      [{ type: 'award', tId, cat: 'player', value: A(0, 9, 'Lea') }, 200],
    ]);
    expect(st.past).toHaveLength(1);
    st = play(st, [{ type: 'award', tId, cat: 'player', value: A(0, 9, 'x'.repeat(90)) }], 9_000_000);
    expect(st.present.awards?.[tId]?.player?.name).toHaveLength(60);
  });

  it('räumt auf, wenn das Turnier entfernt wird oder die Sportart wechselt', () => {
    const two = preset('mix');
    const [t1, t2] = two.tournaments;
    let st = play(initialStore(two), [
      { type: 'award', tId: t1.id, cat: 'player', value: A(0, 4) },
      { type: 'award', tId: t2.id, cat: 'player', value: A(1, 5) },
      { type: 'removeTournament', id: t1.id },
    ]);
    expect(st.present.awards?.[t1.id]).toBeUndefined();
    expect(st.present.awards?.[t2.id]?.player).toEqual(A(1, 5));

    const other = t2.sport === 'handball' ? 'basketball' : 'handball';
    st = play(st, [{ type: 'tournament', id: t2.id, patch: { sport: other } }]);
    expect(st.present.awards?.[t2.id]).toBeUndefined();
    st = play(st, [{ type: 'undo' }]);
    expect(st.present.awards?.[t2.id]?.player).toEqual(A(1, 5));
  });

  it('übersteht alte gespeicherte Stände ohne Auszeichnungen', () => {
    const old = { ...base } as AppState;
    delete old.awards;
    const st = play(initialStore(old), [{ type: 'award', tId, cat: 'player', value: A(0, 3) }]);
    expect(st.present.awards).toEqual({ [tId]: { player: A(0, 3) } });
  });
});

/* ------------------------------------------------------------------ */
/* Abschlussprotokoll                                                  */
/* ------------------------------------------------------------------ */

/** Text eines PDFs: Inhaltsströme entpacken, Hex-Strings der Standardschriften (WinAnsi) lesen. */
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
    for (const m of src.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) out.push(m[1]);
  });
  return out.join('\n');
}

async function report(state: AppState, opts: { votes?: Vote[]; awards?: AppState['awards']; fairness?: AppState['fairness']; results?: AppState['results'] } = {}): Promise<string> {
  const plans = planTournaments(state);
  const schedule = buildSchedule(state.venue, plans, state.plan);
  const input = { venue: state.venue, plans, schedule, results: opts.results ?? {}, manual: {}, votes: opts.votes ?? [], awards: opts.awards ?? {}, fairness: opts.fairness };
  const bytes = await buildDoc('report', input);
  return pdfText(bytes);
}

const vote = (tId: string, id: string, team: number, no: number, cat: Vote['cat'] = 'player'): Vote => ({ id, tId, cat, team, no, at: 1 });

describe('Auszeichnungen im Abschlussprotokoll', () => {
  it('nimmt die eingetragene Auszeichnung vor der Abstimmung', async () => {
    const s = preset('verein8');
    const tId = s.tournaments[0].id;
    const team2 = s.tournaments[0].teams[2];
    const text = await report(s, {
      votes: [vote(tId, 'a', 0, 11), vote(tId, 'b', 0, 11)],
      awards: { [tId]: { player: A(2, 7, 'Lena Schulz') } },
    });
    expect(text).toContain(`Lena Schulz, ${team2}, Nr. 7`);
    expect(text).toContain('eingetragen von der Turnierleitung');
    expect(text).toMatch(/Abstimmung: 2 Stimmen, vorn .*Nr\. 11 \(2\)/);
  });

  it('zeigt bei Gleichstand der Abstimmung alle Erstplatzierten', async () => {
    const s = preset('verein8');
    const tId = s.tournaments[0].id;
    const text = await report(s, { votes: [vote(tId, 'a', 0, 4), vote(tId, 'b', 1, 8)] });
    expect(text).toContain('Gleichstand: Die Turnierleitung entscheidet.');
    expect(text).toContain('nach der Abstimmung per QR-Code');
  });

  it('lässt ohne Eintrag und Stimmen Platz für Mannschaft, Nummer und Name', async () => {
    const text = await report(preset('verein8'));
    expect(text).toContain('Mannschaft');
    expect(text).toContain('Name');
    expect(text).toContain('Beste Torhüterin / bester Torwart');
  });

  it('fragt den Torwart nur bei Sportarten mit Tor ab', async () => {
    const volley = await report(preset('volley4'));
    expect(volley).toContain('Beste Spielerin / bester Spieler');
    expect(volley).not.toContain('Torwart');
  });
});

describe('Fair-Play-Wertung im Abschlussprotokoll', () => {
  const s = preset('verein8');
  const tp = planTournaments(s)[0];
  // Gruppenspiele mit fester Paarung
  const group = tp.structure.matches.filter((m) => m.phase !== 'ko');
  const name = (i: number) => s.tournaments[0].teams[i];

  it('lässt ohne Noten eine Schreiblinie für die fairste Mannschaft', async () => {
    const text = await report(s);
    expect(text).toContain('Fair-Play-Wertung');
    expect(text).toContain('Fairste Mannschaft');
    expect(text).not.toContain('vorläufig');
  });

  it('nennt die fairste Mannschaft mit Durchschnitt und kennzeichnet unvollständige Bewertung als vorläufig', async () => {
    const m = group[0];
    const fairness = { [m.id]: [1, 3] };
    const text = await report(s, { fairness });
    expect(text).toContain(name(m.a as number));
    expect(text).toContain('Ø 1,0 aus 1 Spiel');
    expect(text).toContain('vorläufig');
  });

  it('zeigt bei gleichem Durchschnitt alle Erstplatzierten', async () => {
    const m = group[0];
    const text = await report(s, { fairness: { [m.id]: [2, 2] } });
    expect(text).toContain(name(m.a as number));
    expect(text).toContain(name(m.b as number));
    expect(text).toContain('Gleicher Durchschnitt: Die Turnierleitung entscheidet.');
  });
});

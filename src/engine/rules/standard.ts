/**
 * Allgemeines Regelwerk: der Ausgangspunkt für jedes Turnier, das nicht nach einer festen Ausschreibung läuft.
 *
 * Die Werte orientieren sich an gängigen Verbands- und Turnierregeln und sind alle anpassbar
 * (Herkunft 'standard'). Klassen sind freie Bezeichnungen; es gibt keine Jahrgangsvorgaben.
 */
import type { ParamKey, ParamMeta, RuleParams, Ruleset, SportId, SportModule } from '../types';
import { JTFO_BB_2026 } from './jtfo';

const S = (note?: string): ParamMeta => ({ source: 'standard', note });

const restNote = 'Üblich ist etwa eine Spiellänge, damit niemand zweimal hintereinander spielt.';
const changeNote = 'Zeit zwischen zwei Spielen auf demselben Feld: räumen, einlaufen, aufstellen.';
const spanNote = 'Meist 1. Mehr nur, wenn ein Spiel mehrere Felder auf einmal braucht, zum Beispiel Handball über zwei Hallendrittel.';

/** Für alle Werte ohne eigenen Hinweis. */
const allStandard = (notes: Partial<Record<ParamKey, string>> = {}): Partial<Record<ParamKey, ParamMeta>> => {
  const keys: ParamKey[] = ['periods', 'periodMin', 'koPeriodMin', 'breakMin', 'estMatchMin', 'estKoMatchMin', 'changeoverMin', 'minRestMin', 'setsToWin', 'setPoints', 'decidingSetPoints', 'ptsWin', 'ptsDraw', 'ptsLoss', 'allowDraw', 'tiebreakers', 'courtSpan'];
  const out: Partial<Record<ParamKey, ParamMeta>> = {};
  keys.forEach((k) => {
    out[k] = S(notes[k]);
  });
  out.changeoverMin = S(notes.changeoverMin ?? changeNote);
  out.minRestMin = S(notes.minRestMin ?? restNote);
  out.courtSpan = S(notes.courtSpan ?? spanNote);
  return out;
};

/** Übernimmt Zählweise, Ebenen und Feldbild aus dem Modul der Vorlage und ersetzt alles Ausschreibungsspezifische. */
function general(sport: SportId, m: { defaults: Partial<RuleParams>; meta?: Partial<Record<ParamKey, string>>; tbLabels?: SportModule['tbLabels']; manualLabel: string; notes: string[]; courtHint: string; pointsAsRatio?: boolean }): SportModule {
  const src = JTFO_BB_2026.sports[sport];
  return {
    id: sport,
    name: src.name,
    section: '',
    page: 0,
    scoring: src.scoring,
    levels: src.levels,
    pointsAsRatio: m.pointsAsRatio ?? false,
    defaults: { ...src.defaults, ...m.defaults },
    meta: allStandard(m.meta),
    classes: [],
    tbLabels: m.tbLabels ?? {},
    manualLabel: m.manualLabel,
    notes: m.notes,
    courtHint: m.courtHint,
  };
}

const SPORTS: Record<SportId, SportModule> = {
  fussball: general('fussball', {
    defaults: { periods: 1, periodMin: 12, koPeriodMin: 12, breakMin: 0, changeoverMin: 3, minRestMin: 12, ptsWin: 3, ptsDraw: 1, ptsLoss: 0, allowDraw: true, tiebreakers: ['pts', 'diff0', 'for0', 'h2hPts', 'manual'] },
    meta: { periods: 'Hallen- und Kleinfeldturniere spielen meist eine Halbzeit ohne Seitenwechsel.', ptsWin: 'Drei-Punkte-Regel wie im Ligabetrieb.', tiebreakers: 'Üblich: Punkte, Tordifferenz, mehr Tore, direkter Vergleich, Entscheidungsschießen.' },
    tbLabels: { manual: 'Entscheidungsschießen' },
    manualLabel: 'Entscheidungsschießen',
    notes: ['Bei Gleichstand nach einem Finalrundenspiel entscheidet ein Neun- oder Siebenmeterschießen.', 'Auswechseln fliegend, Rückwechsel erlaubt.'],
    courtHint: 'Ein Feld im Plan steht für ein Spielfeld: ein Hallendrittel oder ein Kleinfeld auf dem Sportplatz.',
  }),
  handball: general('handball', {
    defaults: { periods: 2, periodMin: 10, koPeriodMin: 10, breakMin: 2, changeoverMin: 3, minRestMin: 12, ptsWin: 2, ptsDraw: 1, ptsLoss: 0, allowDraw: true, tiebreakers: ['pts', 'h2hPts', 'h2hDiff0', 'diff0', 'for0', 'manual'] },
    meta: { ptsWin: 'Zwei-Punkte-Regel wie im Ligabetrieb.' },
    tbLabels: { manual: 'Siebenmeterwerfen' },
    manualLabel: 'Siebenmeterwerfen',
    notes: ['Bei Gleichstand nach einem Finalrundenspiel entscheidet ein Siebenmeterwerfen.'],
    courtHint: 'Ein Feld im Plan steht für ein Handballfeld. In einer Dreifeldhalle ist das meist die ganze Fläche.',
  }),
  basketball: general('basketball', {
    defaults: { periods: 2, periodMin: 10, koPeriodMin: 10, breakMin: 2, changeoverMin: 4, minRestMin: 12, ptsWin: 2, ptsDraw: 0, ptsLoss: 1, allowDraw: false, tiebreakers: ['pts', 'h2hPts', 'h2hDiff0', 'diff0', 'for0', 'manual'] },
    meta: { ptsWin: 'Wie im Ligabetrieb: Sieg 2, Niederlage 1 Punkt.', ptsLoss: 'Wie im Ligabetrieb: Auch eine Niederlage zählt einen Punkt.', allowDraw: 'Bei Gleichstand wird verlängert, bis es einen Sieger gibt.' },
    manualLabel: 'Entscheid der Turnierleitung',
    notes: ['Bei Gleichstand: Verlängerung, bis es einen Sieger gibt.'],
    courtHint: 'Ein Feld im Plan steht für ein Basketballfeld. Querfelder, zum Beispiel in einem Hallendrittel, zählen einzeln.',
  }),
  volleyball: general('volleyball', {
    defaults: { periods: 0, periodMin: 0, koPeriodMin: 0, breakMin: 0, estMatchMin: 40, estKoMatchMin: 45, changeoverMin: 5, minRestMin: 10, setsToWin: 2, setPoints: 25, decidingSetPoints: 15, ptsWin: 2, ptsDraw: 0, ptsLoss: 0, allowDraw: false, tiebreakers: ['pts', 'diff0', 'diff1', 'h2hPts', 'manual'] },
    meta: { setsToWin: 'Turniere spielen meist auf zwei Gewinnsätze.', setPoints: 'Sätze bis 25, mit zwei Punkten Vorsprung.', decidingSetPoints: 'Entscheidungssatz bis 15.', estMatchMin: 'Schätzwert für zwei Gewinnsätze bis 25.' },
    manualLabel: 'Losentscheid',
    notes: ['Rally-Point-Zählweise.'],
    courtHint: 'Ein Feld im Plan steht für ein Netz.',
  }),
  badminton: general('badminton', {
    defaults: { periods: 0, periodMin: 0, koPeriodMin: 0, breakMin: 0, estMatchMin: 50, estKoMatchMin: 60, changeoverMin: 5, minRestMin: 10, setsToWin: 2, setPoints: 21, decidingSetPoints: 21, ptsWin: 2, ptsDraw: 0, ptsLoss: 0, allowDraw: false, tiebreakers: ['pts', 'diff0', 'diff1', 'diff2', 'h2hPts', 'manual'] },
    meta: { estMatchMin: 'Schätzwert für eine Mannschaftsbegegnung aus mehreren Spielen auf 2 bis 3 Badmintonfeldern.', setPoints: 'Sätze bis 21, mit zwei Punkten Vorsprung, höchstens 30.' },
    manualLabel: 'Losentscheid',
    notes: ['Eine Begegnung besteht aus mehreren Spielen (Einzel und Doppel); eingetragen werden gewonnene Spiele, Sätze und Punkte.'],
    courtHint: 'Ein Feld im Plan steht für die Spielfläche einer Begegnung (2 bis 3 Badmintonfelder).',
  }),
  zweifelderball: general('zweifelderball', {
    defaults: { periods: 1, periodMin: 8, koPeriodMin: 8, breakMin: 0, changeoverMin: 2, minRestMin: 5, ptsWin: 2, ptsDraw: 1, ptsLoss: 0, allowDraw: true, tiebreakers: ['pts', 'h2hPts', 'diff0', 'manual'] },
    meta: { periodMin: 'Zeitlimit zur Planung; läuft es ab, zählen die verbliebenen Spielerinnen und Spieler.' },
    manualLabel: 'Losentscheid',
    notes: ['Spielstand: verbliebene Spielerinnen und Spieler im Feld.'],
    courtHint: 'Ein Feld im Plan steht für ein Zweifelderballfeld. In ein Hallendrittel passt meist eines.',
  }),
};

export const STANDARD: Ruleset = {
  id: 'standard',
  name: 'Allgemein',
  long: 'Allgemeine Regeln',
  description: 'Übliche Werte als Ausgangspunkt, alles frei einstellbar. Klassen und Wettbewerbe benennst du selbst.',
  basis: 'Wertung nach den eingestellten Turnierregeln',
  freeClasses: true,
  classSuggestions: ['Offen', 'Herren', 'Damen', 'Mixed', 'Jugend', 'U10', 'U12', 'U14', 'U16', 'U18', 'Senioren', 'Firmenteams', 'Freizeit'],
  groupsFrom: 6,
  sports: SPORTS,
};

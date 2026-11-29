import type { AppState, Gender, PdfOptions, PlanOptions, RulesetId, SportId, TournamentCfg, Venue } from './types';
import { MAX_TEAMS, MIN_TEAMS } from './formats';
import { DEFAULT_RULESET, LEGACY_RULESET, gendersFor, isRulesetId, resolveRules } from './rules';

export const MAX_TOURNAMENTS = 4;

export const DEFAULT_PLAN: PlanOptions = { mode: 'parallel', seed: 0, lookahead: 0, wRound: 1, wWait: 1, wBalance: 1 };
export const DEFAULT_PDF: PdfOptions = { mode: 'interactive', orientation: 'portrait', includeResults: true, includeRules: true };

/** Ein Turniertag mit Aufbau, Eröffnung und Siegerehrung. */
export function defaultVenue(): Venue {
  return {
    title: 'Turniertag',
    date: '2026-12-05',
    hall: 'Sporthalle am Sportpark',
    organizer: '',
    courts: 2,
    courtNames: ['Feld 1', 'Feld 2'],
    start: '09:30',
    end: '16:00',
    setupMin: 30,
    openingMin: 10,
    ceremonyMin: 15,
    teardownMin: 0,
    bufferMin: 0,
    reserveMin: 0,
  };
}

export function courtNames(n: number, existing: string[] = []): string[] {
  return Array.from({ length: n }, (_, i) => (existing[i] && existing[i].trim() ? existing[i] : `Feld ${i + 1}`));
}

export function placeholderTeams(n: number, existing: string[] = []): string[] {
  const count = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, n));
  return Array.from({ length: count }, (_, i) => existing[i] ?? `Team ${i + 1}`);
}

let counter = 0;
export function newId(): string {
  counter += 1;
  return `t${Date.now().toString(36)}${counter.toString(36)}`;
}

export function newTournament(sport: SportId, classId: string, gender: Gender, teams: string[] | number, extra: Partial<TournamentCfg> = {}): TournamentCfg {
  const ruleset: RulesetId = extra.ruleset ?? DEFAULT_RULESET;
  const allowed = gendersFor(resolveRules(sport, classId, {}, ruleset));
  const g: Gender = allowed.includes(gender) ? gender : allowed[0];
  return {
    id: newId(),
    ruleset,
    sport,
    classId,
    gender: g,
    teams: typeof teams === 'number' ? placeholderTeams(teams) : teams,
    format: 'auto',
    place3: true,
    placement: false,
    overrides: {},
    courts: null,
    notBefore: null,
    ...extra,
  };
}

/** Turnier nach der Vorlage „Jugend trainiert für Olympia (Brandenburg 2026/27)“. */
export function jtfoTournament(sport: SportId, classId: string, gender: Gender, teams: string[] | number, extra: Partial<TournamentCfg> = {}): TournamentCfg {
  return newTournament(sport, classId, gender, teams, { ruleset: 'jtfo-bb-2026', ...extra });
}

const CLUBS = ['SV Grün-Weiß', 'TSV Lindenhof', 'FC Seeblick', 'SG Mühlenteich', 'Sportfreunde Nord', 'VfL Altstadt', 'TuS Wiesengrund', 'SC Kastanienallee'];
const VOLLEY = ['Netzroller', 'Blockparty', 'Die Baggerfahrer', 'Smash Bros.', 'Sandkasten', 'Aufschlag Ost'];
const FIRMS = ['Stadtwerke', 'Kreissparkasse', 'Klinikum', 'Bauhof', 'Rathaus', 'Feuerwehr'];

const SCHOOLS_A = ['Gymnasium am Stadtpark', 'Oberschule Nord', 'Gesamtschule Lindenhof', 'Gymnasium Seeblick', 'Oberschule am Mühlenteich', 'Gesamtschule Süd', 'Oberschule Wiesengrund', 'Gymnasium Altstadt'];
const SCHOOLS_B = ['Grundschule Sonnenhügel', 'Grundschule am Wald', 'Grundschule Mitte', 'Grundschule Kastanienallee', 'Grundschule am Fließ', 'Grundschule Bergstraße'];

/** Rahmen für Beispiele der JTFO-Vorlage: Zeiten wie in der Broschüre (Abschnitt 2). */
const JTFO_DAY: Partial<Venue> = { date: '2026-12-03', start: '09:30', end: '16:00', setupMin: 30, openingMin: 10, ceremonyMin: 15 };

function base(venue: Partial<Venue>, tournaments: TournamentCfg[]): AppState {
  const v = { ...defaultVenue(), ...venue };
  v.courtNames = courtNames(v.courts, venue.courtNames);
  return { v: 1, step: 0, venue: v, tournaments, results: {}, manual: {}, plan: { ...DEFAULT_PLAN }, pdf: { ...DEFAULT_PDF } };
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  /** Gruppe in Auswahllisten: allgemeine Beispiele oder eine Vorlage. */
  group: 'Beispiele' | 'Vorlage Jugend trainiert für Olympia';
  build: () => AppState;
}

const JTFO_GROUP = 'Vorlage Jugend trainiert für Olympia' as const;

export const PRESETS: Preset[] = [
  {
    id: 'verein8',
    name: 'Vereinsturnier Fußball, 8 Mannschaften',
    description: 'Hallenfußball auf zwei Feldern: zwei Staffeln zu vier, danach Halbfinals, Spiel um Platz 3 und Finale.',
    group: 'Beispiele',
    build: () =>
      base({ title: 'Hallencup Fußball', hall: 'Sporthalle am Sportpark', courts: 2 }, [newTournament('fussball', 'Herren', 'open', CLUBS.slice(0, 8))]),
  },
  {
    id: 'volleycup',
    name: 'Hallencup Volleyball, zwei Turniere',
    description: 'Mixed-Turnier mit 6 Mannschaften und Freizeitrunde mit 4 Mannschaften auf drei Netzen. Beide Turniere laufen ineinander.',
    group: 'Beispiele',
    build: () =>
      base({ title: 'Hallencup Volleyball', hall: 'Dreifeldhalle Sportpark', courts: 3 }, [
        newTournament('volleyball', 'Mixed', 'open', VOLLEY.slice(0, 6)),
        newTournament('volleyball', 'Freizeit', 'open', ['Team Sonne', 'Team Mond', 'Team Sterne', 'Team Komet']),
      ]),
  },
  {
    id: 'firmen',
    name: 'Firmenturnier mit zwei Sportarten',
    description: 'Fußball und Volleyball in einer Halle: je 6 Firmenteams, Fußball auf zwei Feldern, Volleyball auf zwei Netzen.',
    group: 'Beispiele',
    build: () =>
      base({ title: 'Firmencup', hall: 'Dreifeldhalle Sportpark', courts: 4, courtNames: ['Feld 1', 'Feld 2', 'Netz 1', 'Netz 2'] }, [
        newTournament('fussball', 'Firmenteams', 'open', FIRMS, { courts: [0, 1] }),
        newTournament('volleyball', 'Firmenteams', 'open', FIRMS, { courts: [2, 3] }),
      ]),
  },
  {
    id: 'basket2',
    name: 'U14 m und U12 w, zwei Felder',
    description: 'Basketball auf zwei Querfeldern: U14 männlich mit 6 Mannschaften, U12 weiblich mit 3 Mannschaften. Beide Turniere laufen ineinander.',
    group: JTFO_GROUP,
    build: () =>
      base({ ...JTFO_DAY, title: 'Kreisfinale Basketball', hall: 'Dreifeldhalle am Schulzentrum', courts: 2 }, [
        jtfoTournament('basketball', 'U14', 'm', SCHOOLS_A.slice(0, 6)),
        jtfoTournament('basketball', 'U12', 'w', SCHOOLS_B.slice(0, 3)),
      ]),
  },
  {
    id: 'handball1',
    name: 'Ein Feld, zu wenig Zeit',
    description: 'Handball auf einem Feld: U14 männlich mit 6 Mannschaften und U12 weiblich mit 3 Mannschaften. Der Tag ist zu kurz – der Smart-Check rechnet Auswege vor.',
    group: JTFO_GROUP,
    build: () =>
      base({ ...JTFO_DAY, title: 'Kreisfinale Handball', hall: 'Sporthalle am Schulzentrum', courts: 1 }, [
        jtfoTournament('handball', 'U14', 'm', SCHOOLS_A.slice(0, 6)),
        jtfoTournament('handball', 'U12', 'w', SCHOOLS_B.slice(0, 3)),
      ]),
  },
  {
    id: 'volley4',
    name: 'Vier Turniere, drei Netze',
    description: 'Volleyball-Tag mit U14 und U16, jeweils Jungen und Mädchen, auf drei Feldern.',
    group: JTFO_GROUP,
    build: () =>
      base({ ...JTFO_DAY, title: 'Kreisfinale Volleyball', hall: 'Dreifeldhalle Sportpark', courts: 3 }, [
        jtfoTournament('volleyball', 'U14', 'm', SCHOOLS_A.slice(0, 4)),
        jtfoTournament('volleyball', 'U14', 'w', SCHOOLS_A.slice(2, 6)),
        jtfoTournament('volleyball', 'U16', 'm', SCHOOLS_A.slice(4, 7)),
        jtfoTournament('volleyball', 'U16', 'w', SCHOOLS_A.slice(1, 4)),
      ]),
  },
  {
    id: 'mix',
    name: 'Zweifelderball und Badminton',
    description: 'Zwei Sportarten in einer Halle: Zweifelderball U14 mit 8 Mannschaften auf zwei Feldern, daneben Badminton U14 mit 4 Mannschaften auf zwei Badmintonflächen.',
    group: JTFO_GROUP,
    build: () =>
      base({ ...JTFO_DAY, title: 'Schulsporttag', hall: 'Dreifeldhalle Sportpark', courts: 4, courtNames: ['Feld 1', 'Feld 2', 'Badminton 1', 'Badminton 2'] }, [
        jtfoTournament('zweifelderball', 'U14', 'mixed', [...SCHOOLS_B, 'Grundschule Am Park', 'Grundschule Neustadt'], { courts: [0, 1] }),
        jtfoTournament('badminton', 'U14', 'mixed', SCHOOLS_A.slice(0, 4), { courts: [2, 3] }),
      ]),
  },
];

/**
 * Gespeicherte oder empfangene Stände aus der Zeit vor den Regelwerken: Turniere ohne Regelwerk
 * wurden nach der JTFO-Broschüre geplant und bleiben dabei.
 */
export function withRulesets(tournaments: TournamentCfg[]): TournamentCfg[] {
  return tournaments.map((t) => (t.ruleset && isRulesetId(t.ruleset) ? t : { ...t, ruleset: LEGACY_RULESET }));
}

/** Beim ersten Start: ein allgemeines Beispiel. */
export function defaultState(): AppState {
  return PRESETS[0].build();
}

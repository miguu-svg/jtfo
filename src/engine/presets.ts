import type { AppState, Gender, PdfOptions, PlanOptions, SportId, TournamentCfg, Venue } from './types';
import { MAX_TEAMS, MIN_TEAMS } from './formats';
import { SPORTS } from './rules';

export const MAX_TOURNAMENTS = 4;

export const DEFAULT_PLAN: PlanOptions = { mode: 'parallel', seed: 0, lookahead: 0, wRound: 1, wWait: 1, wBalance: 1 };
export const DEFAULT_PDF: PdfOptions = { mode: 'interactive', orientation: 'portrait', includeResults: true, includeRules: true };

/** Rahmenzeitplan der Broschüre (Abschnitt 2): Anreise bis 9.30, Eröffnung 10.00, Wettkampf 10.10–16.00 mit Siegerehrung. */
export function defaultVenue(): Venue {
  return {
    title: 'Kreisfinale Jugend trainiert für Olympia',
    date: '2026-12-03',
    hall: 'Sporthalle am Schulzentrum',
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
  const mod = SPORTS[sport];
  const cls = mod.classes.find((c) => c.id === classId);
  const g: Gender = cls && !cls.genders.includes(gender) ? cls.genders[0] : gender;
  return {
    id: newId(),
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

const SCHOOLS_A = ['Gymnasium am Stadtpark', 'Oberschule Nord', 'Gesamtschule Lindenhof', 'Gymnasium Seeblick', 'Oberschule am Mühlenteich', 'Gesamtschule Süd', 'Oberschule Wiesengrund', 'Gymnasium Altstadt'];
const SCHOOLS_B = ['Grundschule Sonnenhügel', 'Grundschule am Wald', 'Grundschule Mitte', 'Grundschule Kastanienallee', 'Grundschule am Fließ', 'Grundschule Bergstraße'];

function base(venue: Partial<Venue>, tournaments: TournamentCfg[]): AppState {
  const v = { ...defaultVenue(), ...venue };
  v.courtNames = courtNames(v.courts, venue.courtNames);
  return { v: 1, step: 0, venue: v, tournaments, results: {}, manual: {}, plan: { ...DEFAULT_PLAN }, pdf: { ...DEFAULT_PDF } };
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  build: () => AppState;
}

export const PRESETS: Preset[] = [
  {
    id: 'basket2',
    name: 'U14 m und U12 w, zwei Felder',
    description: 'Basketball auf zwei Querfeldern: U14 männlich mit 6 Teams, U12 weiblich mit 3 Teams. Beide Turniere laufen ineinander.',
    build: () =>
      base({ title: 'Kreisfinale Basketball', hall: 'Dreifeldhalle am Schulzentrum', courts: 2 }, [
        newTournament('basketball', 'U14', 'm', SCHOOLS_A.slice(0, 6)),
        newTournament('basketball', 'U12', 'w', SCHOOLS_B.slice(0, 3)),
      ]),
  },
  {
    id: 'handball1',
    name: 'Ein Feld, zu wenig Zeit',
    description: 'Handball auf einem Feld: U14 männlich mit 6 Teams und U12 weiblich mit 3 Teams. Der Tag ist zu kurz – der Smart-Check rechnet Auswege vor.',
    build: () =>
      base({ title: 'Kreisfinale Handball', hall: 'Sporthalle am Schulzentrum', courts: 1 }, [
        newTournament('handball', 'U14', 'm', SCHOOLS_A.slice(0, 6)),
        newTournament('handball', 'U12', 'w', SCHOOLS_B.slice(0, 3)),
      ]),
  },
  {
    id: 'volley4',
    name: 'Vier Turniere, drei Netze',
    description: 'Volleyball-Tag mit U14 und U16, jeweils Jungen und Mädchen, auf drei Feldern.',
    build: () =>
      base({ title: 'Kreisfinale Volleyball', hall: 'Dreifeldhalle Sportpark', courts: 3 }, [
        newTournament('volleyball', 'U14', 'm', SCHOOLS_A.slice(0, 4)),
        newTournament('volleyball', 'U14', 'w', SCHOOLS_A.slice(2, 6)),
        newTournament('volleyball', 'U16', 'm', SCHOOLS_A.slice(4, 7)),
        newTournament('volleyball', 'U16', 'w', SCHOOLS_A.slice(1, 4)),
      ]),
  },
  {
    id: 'mix',
    name: 'Zweifelderball und Badminton',
    description: 'Zwei Sportarten in einer Halle: Zweifelderball U14 mit 8 Teams auf zwei Feldern, daneben Badminton U14 mit 4 Teams auf zwei Badmintonflächen.',
    build: () =>
      base({ title: 'Schulsporttag', hall: 'Dreifeldhalle Sportpark', courts: 4, courtNames: ['Feld 1', 'Feld 2', 'Badminton 1', 'Badminton 2'] }, [
        newTournament('zweifelderball', 'U14', 'mixed', [...SCHOOLS_B, 'Grundschule Am Park', 'Grundschule Neustadt'], { courts: [0, 1] }),
        newTournament('badminton', 'U14', 'mixed', SCHOOLS_A.slice(0, 4), { courts: [2, 3] }),
      ]),
  },
];

export function defaultState(): AppState {
  return PRESETS[0].build();
}

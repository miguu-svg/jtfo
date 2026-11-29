/**
 * Gemeinsames Datenmodell von „Spielstand – Der Turnierplaner".
 *
 * Schichten:
 *   rules/      Regelwerke (allgemeiner Standard, Vorlagen wie Jugend trainiert für Olympia)
 *               mit Regelmodulen je Sportart (Werte + Herkunft)
 *   formats.ts  Spielmodus -> Turnierstruktur (Staffeln, Spiele, Platzierungen)
 *   scheduler   Mehr-Turnier-Belegung der Halle (Felder x Zeit)
 *   smartcheck  Prüfungen + durchgerechnete Optimierungsvorschläge
 *   core/       Wertungs-Kern in ES5 (identisch in App und interaktivem PDF)
 */

export type SportId = 'badminton' | 'basketball' | 'handball' | 'zweifelderball' | 'fussball' | 'volleyball';
/** Wettbewerb: 'open' = ohne Angabe (z. B. bei freien Turnieren). */
export type Gender = 'm' | 'w' | 'mixed' | 'open';

/** Regelwerk, nach dem ein Turnier gespielt wird. */
export type RulesetId = 'standard' | 'jtfo-bb-2026';

/** Wie ein Ergebnis erfasst wird. */
export type ScoringType =
  | 'goals' // ein Wert je Team (Tore, Körbe, kleine Punkte)
  | 'sets' //  Satzergebnisse (Volleyball)
  | 'agg'; //  Summen einer Mannschaftsbegegnung: Spiele, Sätze, Spielpunkte (Badminton)

/** Wertungskriterien in der Reihenfolge, in der sie eine Tabelle sortieren. */
export type TiebreakKey =
  | 'pts' //      Wertungspunkte
  | 'fewer' //    geringere Anzahl an Spielen
  | 'wins' //     Anzahl Siege
  | 'h2hPts' //   Punkte aus den Spielen der beteiligten Teams untereinander
  | 'h2hDiff0' // Differenz Ebene 0 (Tore/Körbe/…) im direkten Vergleich
  | 'h2hFor0' //  Erzielte Ebene 0 im direkten Vergleich
  | 'diff0' | 'diff1' | 'diff2' // Differenz je Ebene (alle Spiele)
  | 'for0' | 'for1' | 'for2' //    erzielte Werte je Ebene (alle Spiele)
  | 'quot0' | 'quot1' //           Quotient je Ebene (alle Spiele)
  | 'bbConc' //   Basketball § 42 d): weniger erhaltene bzw. mehr erzielte Korbpunkte
  | 'manual'; //  Entscheidungsschießen / Siebenmeterwerfen / Los (Eingabe der Turnierleitung)

export interface RuleParams {
  /** Anzahl Spielabschnitte bei Zeitspielen (0 = Satzspiel, Dauer wird geschätzt). */
  periods: number;
  /** Minuten je Abschnitt in der Vorrunde. */
  periodMin: number;
  /** Minuten je Abschnitt in Halbfinale, Platzierungs- und Endspiel. */
  koPeriodMin: number;
  /** Pause zwischen den Abschnitten. */
  breakMin: number;
  /** Geschätzte Gesamtdauer eines Vorrundenspiels bei Satzspielen. */
  estMatchMin: number;
  /** Geschätzte Gesamtdauer eines Finalrundenspiels bei Satzspielen. */
  estKoMatchMin: number;
  /** Wechselzeit auf dem Feld nach jedem Spiel (Räumen, Einspielen). */
  changeoverMin: number;
  /** Mindestpause einer Mannschaft zwischen zwei Spielen. */
  minRestMin: number;
  /** Gewinnsätze (Satzspiele). */
  setsToWin: number;
  /** Punkte je Satz. */
  setPoints: number;
  /** Punkte im Entscheidungssatz. */
  decidingSetPoints: number;
  ptsWin: number;
  ptsDraw: number;
  ptsLoss: number;
  /** Unentschieden in der Vorrunde möglich? */
  allowDraw: boolean;
  /** Wertungsreihenfolge. */
  tiebreakers: TiebreakKey[];
  /** Wie viele nebeneinanderliegende Felder ein Spiel belegt. */
  courtSpan: number;
}

export type ParamKey = keyof RuleParams;

export interface ParamMeta {
  /**
   * 'standard':   üblicher Wert des allgemeinen Regelwerks, frei anpassbar.
   * 'broschuere': Wert steht so in der Ausschreibung der Vorlage (bei JTFO: Schulsportbroschüre).
   * 'pruefbar':   die Vorlage legt nichts fest; Standardwert, vor Ort prüfen.
   */
  source: 'standard' | 'broschuere' | 'pruefbar';
  /** Fundstelle, z. B. "2.8 Spielmodus". */
  ref?: string;
  note?: string;
}

export interface ClassDef {
  id: string; // z. B. "U14"
  years: string; // Jahrgänge laut Broschüre
  genders: Gender[];
  program: 'Standardprogramm' | 'Ergänzungsprogramm' | 'Landesbestenermittlung';
  overrides?: Partial<RuleParams>;
  /** Überschreibt Herkunftsangaben für diese Klasse. */
  metaOverrides?: Partial<Record<ParamKey, ParamMeta>>;
  notes?: string[];
}

/** Eine Zählebene eines Ergebnisses, z. B. Tore, Sätze, Bälle. */
export interface LevelDef {
  name: string; // "Tore"
  short: string; // "T"
  diffName: string; // "Tordifferenz"
}

export interface SportModule {
  id: SportId;
  name: string;
  /** Abschnitt und Seite in der Ausschreibung der Vorlage ('' / 0 im allgemeinen Regelwerk). */
  section: string;
  page: number;
  scoring: ScoringType;
  levels: LevelDef[];
  /** Punkte als Verhältnis anzeigen (z. B. 4:2), wenn die Broschüre vom Punktverhältnis spricht. */
  pointsAsRatio: boolean;
  defaults: RuleParams;
  meta: Partial<Record<ParamKey, ParamMeta>>;
  classes: ClassDef[];
  /** Wortlaut der Wertungskriterien nach Broschüre. */
  tbLabels: Partial<Record<TiebreakKey, string>>;
  /** Bezeichnung des letzten, nicht berechenbaren Entscheids. */
  manualLabel: string;
  /** Kurzhinweise für die Regel-Legende. */
  notes: string[];
  /** Was ein "Feld" für diese Sportart bedeutet. */
  courtHint: string;
}

export interface Deviation {
  key: ParamKey;
  label: string;
  from: string;
  to: string;
}

/** Rahmen einer Ausschreibung: Zeiten des Tages und Regel für Staffeln. */
export interface RulesetFrame {
  arrival: string;
  briefing: string;
  opening: string;
  firstMatch: string;
  end: string;
  /** Ab so vielen Mannschaften zwei Staffeln mit Halbfinals. */
  groupsFrom: number;
  note: string;
}

/** Ein Regelwerk: Sportarten mit Werten, Klassen und Herkunft. Neue Regelwerke sind eine weitere Datei. */
export interface Ruleset {
  id: RulesetId;
  /** Kurzname in Auswahllisten: "Allgemein", "Jugend trainiert für Olympia". */
  name: string;
  /** Langform mit Geltungsbereich: "Jugend trainiert für Olympia & Paralympics, Brandenburg 2026/27". */
  long: string;
  /** Ein Satz für Auswahl und Hinweise. */
  description: string;
  /** Fußzeile der PDFs und Hinweis unter Tabellen: "Wertung nach …". */
  basis: string;
  /** Quelldokument der Vorlage; fehlt beim allgemeinen Regelwerk. */
  document?: { title: string; short: string; url: string; asOf: string };
  /** Klassen sind nur Vorschläge (Freitext); sonst Auswahl aus der Ausschreibung. */
  freeClasses: boolean;
  /** Vorschläge für die Klasse bei freien Klassen. */
  classSuggestions: string[];
  /** Rahmenzeitplan der Ausschreibung, falls es einen gibt. */
  frame?: RulesetFrame;
  /** Ab so vielen Mannschaften schlägt der automatische Spielmodus zwei Staffeln vor. */
  groupsFrom: number;
  sports: Record<SportId, SportModule>;
}

export interface ResolvedRules {
  ruleset: Ruleset;
  sport: SportModule;
  cls: ClassDef | null;
  /** true, wenn die Klasse so nicht in der Ausschreibung steht (bei freien Klassen immer). */
  customClass: boolean;
  params: RuleParams;
  meta: Record<ParamKey, ParamMeta>;
  /** Vom Nutzer geänderte Werte gegenüber dem Regelmodul. */
  deviations: Deviation[];
}

/* ------------------------------------------------------------------ */
/* Eingaben                                                            */
/* ------------------------------------------------------------------ */

export interface Venue {
  title: string;
  date: string; // ISO yyyy-mm-dd
  hall: string;
  organizer: string;
  courts: number;
  courtNames: string[];
  start: string; // "09:30" Hallenzeit beginnt
  end: string; //   "16:00" Hallenzeit endet
  setupMin: number; //    Aufbau, Anreise, Mannschaftsleitersitzung
  openingMin: number; //  Eröffnung
  ceremonyMin: number; // Siegerehrung
  teardownMin: number; // Abbau
  bufferMin: number; //   zusätzlicher Puffer nach jedem Spiel
  reserveMin: number; //  Tagesreserve vor der Siegerehrung
}

export type FormatId = 'auto' | 'rr' | 'rr2' | 'groups_sf' | 'groups_cross';
export type ResolvedFormatId = Exclude<FormatId, 'auto'>;

export interface TournamentCfg {
  id: string;
  /** Regelwerk; fehlt es (ältere Stände), gilt 'jtfo-bb-2026'. */
  ruleset?: RulesetId;
  sport: SportId;
  /** Klasse aus dem Regelmodul ("U14") oder frei benannt ("Herren"). */
  classId: string;
  gender: Gender;
  teams: string[];
  format: FormatId;
  /** Spiel um Platz 3 austragen. */
  place3: boolean;
  /** Platzierungsspiele ab Platz 5 austragen. */
  placement: boolean;
  overrides: Partial<RuleParams>;
  /** Erlaubte Felder (Index) oder null = alle. */
  courts: number[] | null;
  /** Frühester Spielbeginn dieses Turniers ("11:30") oder null. */
  notBefore: string | null;
}

export interface PlanOptions {
  /** parallel: Turniere greifen ineinander. staggered: Turniere laufen nacheinander. */
  mode: 'parallel' | 'staggered';
  /** Startwert des Zufallsgenerators der Optimierung (0 = reine Heuristik). */
  seed: number;
  /** Minuten, innerhalb derer Kandidaten als gleich früh gelten. */
  lookahead: number;
  wRound: number;
  wWait: number;
  wBalance: number;
}

export interface PdfOptions {
  mode: 'interactive' | 'print';
  orientation: 'portrait' | 'landscape';
  includeResults: boolean;
  includeRules: boolean;
}

/** Rohergebnis als flache Zahlenliste; Bedeutung je ScoringType siehe core/standings-core.js. */
export type RawResult = (number | null)[];

export type AwardCat = 'player' | 'keeper';

/** Auszeichnung im Protokoll: Mannschaft (Teamindex), Rückennummer und optional der Name. */
export interface Award {
  team: number | null;
  no: number | null;
  name: string;
}

/** Eine Stimme für die beste Spielerin / den besten Spieler oder den besten Torwart. */
export interface Vote {
  /** Kennung vom abstimmenden Gerät: Eine neue Stimme mit derselben Kennung ersetzt die alte. */
  id: string;
  /** Turnier */
  tId: string;
  cat: 'player' | 'keeper';
  /** Teamindex im Turnier */
  team: number;
  /** Rückennummer 0 bis 99 */
  no: number;
  /** Spielnummer, wenn über eine Schiedsrichterkarte abgestimmt wurde */
  matchNr?: number;
  at: number;
}

export interface AppState {
  v: 1;
  step: number;
  venue: Venue;
  tournaments: TournamentCfg[];
  /** matchId -> Ergebnis */
  results: Record<string, RawResult>;
  /** tournamentId -> Teamindex -> Rang aus Entscheidungsschießen/Los (1 = bester) */
  manual: Record<string, Record<number, number>>;
  plan: PlanOptions;
  pdf: PdfOptions;
  /** matchId -> Zwischenstand eines laufenden Spiels (zählt noch nicht für Tabellen) */
  running?: Record<string, RawResult>;
  /** Stimmen aus der Abstimmung per QR-Code */
  votes?: Vote[];
  /** tournamentId -> von der Turnierleitung eingetragene Auszeichnungen (gehen vor der Abstimmung) */
  awards?: Record<string, Partial<Record<AwardCat, Award>>>;
  /** matchId -> Fairness-Noten [erstgenannte, zweitgenannte Mannschaft], 1 = sehr fair bis 5 = unfair */
  fairness?: Record<string, (number | null)[]>;
  /** matchId -> Bemerkung aus dem Spielbericht der Schiedsrichterkarte */
  cardNotes?: Record<string, string>;
  /** matchId -> Fair-Play-Mannschaft des Spiels laut Schiedsrichter (0 = erstgenannte, 1 = zweitgenannte) */
  fairPick?: Record<string, 0 | 1>;
  /** Hinweise der Turnierleitung (Live-Ansicht, Vollbild, Aushänge) */
  notes?: TourNote[];
  /** matchId -> von Hand geändertes Feld bzw. geänderte Anfangszeit (geht vor dem errechneten Zeitplan) */
  schedEdits?: Record<string, SchedEdit>;
  /** tournamentId -> Auslosung der Staffeln per Handy */
  draw?: Record<string, DrawState>;
}

/** Eine Ziehung: Mannschaft (Index in der Liste der Auslosung) und geloste Staffel. */
export interface DrawPick {
  team: number;
  /** Staffel (0 = A, 1 = B) */
  group: number;
  /** Zeitpunkt (ms seit 1970) */
  at: number;
  /** Gezogen am Handy der Mannschaft oder von der Turnierleitung (z. B. „Rest zulosen“) */
  by: 'handy' | 'leitung';
  /** Zufällige Kennung des Handys; nur auf dem Gerät der Turnierleitung, geht nicht in den Live-Stand */
  device?: string;
}

/**
 * Auslosung der Staffeln: Die Verantwortlichen ziehen am Handy, das Los verteilt gleichmäßig.
 * Sind alle gezogen, stehen die Mannschaften in der Reihenfolge, die die gelosten Staffeln ergibt.
 */
export interface DrawState {
  /** open: Handys dürfen ziehen. closed: beendet (das Vollbild zeigt wieder den Spielbetrieb). */
  status: 'open' | 'closed';
  /** Mannschaften beim Öffnen; Ziehungen beziehen sich auf diese Liste */
  teams: string[];
  /** Anzahl der Staffeln */
  groups: number;
  picks: DrawPick[];
  openedAt: number;
}

/** Ein Hinweis der Turnierleitung, z. B. „Finale beginnt 15 Minuten später“. */
export interface TourNote {
  id: string;
  text: string;
  /** Nur für dieses Turnier; null oder fehlend = für alle */
  tId?: string | null;
  /** Oben anheften (wichtig) */
  pinned?: boolean;
  /** Erstellt (ms seit 1970) */
  at: number;
}

/** Handänderung am Zeitplan während des Turniers. Fehlende Felder bleiben wie errechnet. */
export interface SchedEdit {
  /** Feldindex (erstes belegtes Feld) */
  court?: number;
  /** Anfangszeit in Minuten seit Mitternacht */
  start?: number;
}

/* ------------------------------------------------------------------ */
/* Turnierstruktur                                                     */
/* ------------------------------------------------------------------ */

export interface MatchDef {
  /** Stabil über Neuplanungen: "<tId>:g0:1-4" bzw. "<tId>:ko:SF1". */
  id: string;
  tId: string;
  phase: 'group' | 'ko';
  /** Staffelindex (Vorrunde) oder -1. */
  group: number;
  /** Runde innerhalb der Staffel (0-basiert) bzw. KO-Stufe. */
  round: number;
  /** Teamindex oder null, solange der Teilnehmer aus einer Platzierung folgt. */
  a: number | null;
  b: number | null;
  /** Herkunft des Teilnehmers: "G0.1" = 1. der Staffel 0, "W:SF1" = Sieger, "L:SF1" = Verlierer. */
  refA: string | null;
  refB: string | null;
  /** KO-Kennung ("SF1", "F", "P3", "P5" …) oder null. */
  koId: string | null;
  /** "Staffel A", "Halbfinale 1", "Finale" … */
  label: string;
  /** Spiele, die vorher beendet sein müssen. */
  deps: string[];
  isFinal: boolean;
}

export interface PlaceDef {
  place: number;
  ref: string;
}

export interface Structure {
  format: ResolvedFormatId;
  groups: number[][];
  groupNames: string[];
  matches: MatchDef[];
  places: PlaceDef[];
}

export interface TournamentPlan {
  cfg: TournamentCfg;
  index: number; // 0..3 -> Farbe
  rules: ResolvedRules;
  structure: Structure;
  /** "Handball U14 männlich" */
  label: string;
  /** "U14 m" */
  short: string;
}

/* ------------------------------------------------------------------ */
/* Zeitplan                                                            */
/* ------------------------------------------------------------------ */

export interface ScheduleItem {
  matchId: string;
  tId: string;
  /** Erstes belegtes Feld (Index). */
  court: number;
  span: number;
  /** Minuten seit Mitternacht. */
  start: number;
  /** Spielende (ohne Wechselzeit). */
  end: number;
  /** Feld wieder frei. */
  slotEnd: number;
}

export interface TeamStat {
  tId: string;
  team: number;
  games: number;
  first: number;
  last: number;
  /** Längste Wartezeit zwischen zwei Spielen (Ende -> Beginn). */
  maxWait: number;
  /** Kürzeste Pause zwischen zwei Spielen. */
  minRest: number;
  totalWait: number;
}

export interface ScheduleResult {
  items: ScheduleItem[];
  byId: Record<string, ScheduleItem>;
  /** Spiele, die nicht platziert werden konnten (z. B. kein erlaubtes Feld). */
  unscheduled: string[];
  /** Frühester Spielbeginn laut Tagesrahmen. */
  firstStart: number;
  /** Spätestes zulässiges Spielende laut Tagesrahmen. */
  latestEnd: number;
  /** Tatsächliches Ende des letzten Spiels. */
  endOfPlay: number;
  /** Minuten über dem zulässigen Ende (0 = passt). */
  overrun: number;
  teamStats: TeamStat[];
  windows: Record<string, { start: number; end: number; games: number }>;
  /** Auslastung je Feld (0..1) zwischen firstStart und endOfPlay. */
  courtLoad: number[];
  /** Zielfunktion der Optimierung (kleiner = besser). */
  cost: number;
  /**
   * Nur bei Handänderungen: feste Spielnummern aus dem errechneten Plan (matchId -> Nr.).
   * Ein verlegtes Spiel behält so seine Nummer, wie sie auf Karten und Aushängen steht.
   */
  nr?: Record<string, number>;
  /** Nur bei Handänderungen: Spiele, deren Feld oder Anfangszeit von Hand geändert ist. */
  edited?: string[];
}

export type Severity = 'ok' | 'info' | 'warn' | 'error';

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  tId?: string;
}

export interface Suggestion {
  id: string;
  title: string;
  detail: string;
  /** Wirkung in Klartext, z. B. "Ende 15:35 statt 16:20". */
  effect: string;
  /** Passt der Plan nach Anwendung ins Zeitfenster? */
  fits: boolean;
  /** Gesparte Minuten gegenüber dem aktuellen Plan. */
  saves: number;
  /** Greift in Broschürenwerte ein? */
  deviates: boolean;
  /** Liefert den geänderten Zustand. */
  apply: (s: AppState) => AppState;
}

export interface SmartCheckReport {
  fits: boolean;
  findings: Finding[];
  suggestions: Suggestion[];
}

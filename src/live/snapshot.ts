/**
 * Live-Modus: der Turnierstand, der an die Handys geht.
 *
 * Übertragen wird nur, was die Handy-Ansicht zum Rechnen braucht (Spielort, Turniere, Ergebnisse,
 * Entscheide, Planoptionen, Handänderungen am Zeitplan) und die Hinweise der Turnierleitung. Zeitplan, Tabellen und Platzierungen rechnet das Handy mit derselben
 * Engine selbst – so kann die Anzeige nicht von der App der Turnierleitung abweichen.
 */
import type { AppState, DrawState, PlanOptions, RawResult, RuleParams, SchedEdit, TourNote, TournamentCfg, Venue } from '../engine/types';
import { planTournaments } from '../engine/plan';
import { DEFAULT_PDF, DEFAULT_PLAN, withRulesets } from '../engine/presets';

export interface LiveState {
  v: 1;
  venue: Venue;
  tournaments: TournamentCfg[];
  results: Record<string, RawResult>;
  manual: Record<string, Record<number, number>>;
  plan: PlanOptions;
  /** matchId -> Zwischenstand eines laufenden Spiels */
  running?: Record<string, RawResult>;
  /** tournamentId -> Auslosung der Staffeln (ohne Gerätekennungen) */
  draw?: Record<string, DrawState>;
  /* ---- Turniertag ---- */
  /** Hinweise der Turnierleitung */
  notes?: TourNote[];
  /** matchId -> von Hand geändertes Feld bzw. geänderte Anfangszeit */
  schedEdits?: Record<string, SchedEdit>;
}

const MAX_LIVE_NOTES = 30;
const MAX_NOTE_TEXT = 300;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Zustand der Turnierleitung -> Live-Stand. Der Ausrichter bleibt auf dem Gerät. */
export function toLiveState(s: AppState): LiveState {
  const plans = planTournaments(s);
  const matchIds = new Set<string>();
  plans.forEach((tp) => tp.structure.matches.forEach((m) => matchIds.add(m.id)));

  const results: Record<string, RawResult> = {};
  Object.keys(s.results).forEach((id) => {
    if (!matchIds.has(id)) return;
    const raw = s.results[id];
    if (!Array.isArray(raw) || !raw.some((v) => v !== null && v !== undefined)) return;
    results[id] = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  });

  const running: Record<string, RawResult> = {};
  Object.keys(s.running ?? {}).forEach((id) => {
    const raw = (s.running ?? {})[id];
    if (!matchIds.has(id) || !Array.isArray(raw)) return;
    running[id] = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  });

  const manual: Record<string, Record<number, number>> = {};
  s.tournaments.forEach((t) => {
    const m = s.manual[t.id];
    if (!m) return;
    const kept: Record<number, number> = {};
    Object.keys(m).forEach((k) => {
      const team = Number(k);
      const rank = m[team];
      if (Number.isInteger(team) && team >= 0 && team < t.teams.length && typeof rank === 'number' && Number.isFinite(rank)) kept[team] = rank;
    });
    if (Object.keys(kept).length) manual[t.id] = kept;
  });

  // Auslosung: wer in welcher Staffel ist; die Gerätekennungen bleiben auf dem Gerät der Turnierleitung
  const draw: Record<string, DrawState> = {};
  s.tournaments.forEach((t) => {
    const d = s.draw?.[t.id];
    if (!d) return;
    draw[t.id] = { status: d.status, teams: d.teams.slice(), groups: d.groups, openedAt: d.openedAt, picks: d.picks.map((p) => ({ team: p.team, group: p.group, at: p.at, by: p.by })) };
  });

  // Hinweise: nur Text, Turnier, Anheften und Zeit
  const notes: TourNote[] = (s.notes ?? [])
    .filter((n) => n && typeof n.text === 'string' && n.text.trim())
    .slice(-MAX_LIVE_NOTES)
    .map((n) => ({ id: n.id, text: n.text.trim().slice(0, MAX_NOTE_TEXT), at: n.at, ...(n.tId ? { tId: n.tId } : {}), ...(n.pinned ? { pinned: true } : {}) }));

  // Handänderungen am Zeitplan: nur für Spiele, die es gibt
  const schedEdits: Record<string, SchedEdit> = {};
  Object.keys(s.schedEdits ?? {}).forEach((id) => {
    const e = (s.schedEdits ?? {})[id];
    if (!matchIds.has(id) || !e) return;
    const out: SchedEdit = {};
    if (typeof e.court === 'number' && Number.isInteger(e.court) && e.court >= 0 && e.court < 8) out.court = e.court;
    if (typeof e.start === 'number' && Number.isFinite(e.start) && e.start >= 0 && e.start < 1440) out.start = Math.round(e.start);
    if (out.court !== undefined || out.start !== undefined) schedEdits[id] = out;
  });

  return {
    v: 1,
    venue: { ...clone(s.venue), organizer: '' },
    tournaments: clone(s.tournaments),
    results,
    manual,
    plan: { ...s.plan },
    running,
    ...(Object.keys(draw).length ? { draw } : {}),
    notes,
    schedEdits,
  };
}

/** Live-Stand -> vollständiger Zustand, mit dem die Engine rechnen kann. */
export function fromLiveState(l: LiveState): AppState {
  return {
    v: 1,
    step: 0,
    venue: { ...clone(l.venue), organizer: '' },
    tournaments: withRulesets(clone(l.tournaments)),
    results: clone(l.results),
    manual: clone(l.manual),
    plan: { ...DEFAULT_PLAN, ...l.plan },
    pdf: { ...DEFAULT_PDF },
    running: clone(l.running ?? {}),
    votes: [],
    ...(l.draw ? { draw: clone(l.draw) } : {}),
    notes: clone(l.notes ?? []),
    schedEdits: clone(l.schedEdits ?? {}),
  };
}

/* ------------------------------------------------------------------ */
/* Prüfung fremder Daten                                               */
/* ------------------------------------------------------------------ */

const MAX_TEXT = 80;
const SPORTS = ['badminton', 'basketball', 'handball', 'zweifelderball', 'fussball', 'volleyball'];
const GENDERS = ['m', 'w', 'mixed', 'open'];
const RULESETS = ['standard', 'jtfo-bb-2026'];
const FORMATS = ['auto', 'rr', 'rr2', 'groups_sf', 'groups_cross'];
const TIEBREAKERS = ['pts', 'fewer', 'wins', 'h2hPts', 'h2hDiff0', 'h2hFor0', 'diff0', 'diff1', 'diff2', 'for0', 'for1', 'for2', 'quot0', 'quot1', 'bbConc', 'manual'];
const RULE_NUMBERS: (keyof RuleParams)[] = ['periods', 'periodMin', 'koPeriodMin', 'breakMin', 'estMatchMin', 'estKoMatchMin', 'changeoverMin', 'minRestMin', 'setsToWin', 'setPoints', 'decidingSetPoints', 'ptsWin', 'ptsDraw', 'ptsLoss', 'courtSpan'];
const VENUE_NUMBERS: (keyof Venue)[] = ['setupMin', 'openingMin', 'ceremonyMin', 'teardownMin', 'bufferMin', 'reserveMin'];
const TIME = /^\d{1,2}:\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown, max = MAX_TEXT): x is string => typeof x === 'string' && x.length <= max;
/** Endliche Zahl im Bereich 0..max. */
const isNum = (x: unknown, max = 999): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
const isInt = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;

function isVenue(v: unknown): v is Venue {
  if (!isObj(v)) return false;
  if (!isText(v.title) || !isText(v.date) || !isText(v.hall) || !isText(v.organizer)) return false;
  if (!isInt(v.courts, 1, 8)) return false;
  if (!Array.isArray(v.courtNames) || v.courtNames.length > 8 || !v.courtNames.every((n) => isText(n))) return false;
  if (!isText(v.start, 5) || !TIME.test(v.start) || !isText(v.end, 5) || !TIME.test(v.end)) return false;
  return VENUE_NUMBERS.every((k) => isNum(v[k]));
}

function isOverrides(o: unknown): boolean {
  if (!isObj(o)) return false;
  return Object.keys(o).every((k) => {
    const val = o[k];
    if (k === 'allowDraw') return typeof val === 'boolean';
    if (k === 'tiebreakers') return Array.isArray(val) && val.length >= 1 && val.length <= 16 && val.every((t) => typeof t === 'string' && TIEBREAKERS.includes(t));
    return (RULE_NUMBERS as string[]).includes(k) && isNum(val);
  });
}

function isTournament(t: unknown): t is TournamentCfg {
  if (!isObj(t)) return false;
  if (typeof t.id !== 'string' || !ID.test(t.id)) return false;
  if (t.ruleset !== undefined && !(typeof t.ruleset === 'string' && RULESETS.includes(t.ruleset))) return false;
  if (typeof t.sport !== 'string' || !SPORTS.includes(t.sport)) return false;
  if (!isText(t.classId)) return false;
  if (typeof t.gender !== 'string' || !GENDERS.includes(t.gender)) return false;
  if (!Array.isArray(t.teams) || t.teams.length > 12 || !t.teams.every((n) => isText(n))) return false;
  if (typeof t.format !== 'string' || !FORMATS.includes(t.format)) return false;
  if (typeof t.place3 !== 'boolean' || typeof t.placement !== 'boolean') return false;
  if (!isOverrides(t.overrides)) return false;
  if (t.courts !== null && !(Array.isArray(t.courts) && t.courts.length <= 8 && t.courts.every((c) => isInt(c, 0, 7)))) return false;
  if (t.notBefore !== null && !(isText(t.notBefore, 5) && TIME.test(t.notBefore))) return false;
  return true;
}

function isResults(r: unknown): r is Record<string, RawResult> {
  if (!isObj(r)) return false;
  const keys = Object.keys(r);
  if (keys.length > 400) return false;
  return keys.every((k) => {
    const raw = r[k];
    return k.length <= 120 && Array.isArray(raw) && raw.length <= 12 && raw.every((v) => v === null || isInt(v, 0, 999));
  });
}

function isManual(m: unknown): m is Record<string, Record<number, number>> {
  if (!isObj(m)) return false;
  const keys = Object.keys(m);
  if (keys.length > 4) return false;
  return keys.every((tId) => {
    const forT = m[tId];
    if (!ID.test(tId) || !isObj(forT)) return false;
    const teams = Object.keys(forT);
    return teams.length <= 12 && teams.every((k) => /^\d{1,2}$/.test(k) && isInt(forT[k], 0, 999));
  });
}

function isPlan(p: unknown): p is PlanOptions {
  if (!isObj(p)) return false;
  if (p.mode !== 'parallel' && p.mode !== 'staggered') return false;
  return isInt(p.seed, 0, 4294967295) && isNum(p.lookahead) && isNum(p.wRound) && isNum(p.wWait) && isNum(p.wBalance);
}

function isDraw(d: unknown): d is DrawState {
  if (!isObj(d)) return false;
  if (d.status !== 'open' && d.status !== 'closed') return false;
  if (!Array.isArray(d.teams) || d.teams.length > 12 || !d.teams.every((n) => isText(n))) return false;
  if (!isInt(d.groups, 2, 8) || !isNum(d.openedAt, Number.MAX_SAFE_INTEGER)) return false;
  const n = d.teams.length;
  if (!Array.isArray(d.picks) || d.picks.length > n) return false;
  const seen = new Set<number>();
  return d.picks.every((p) => {
    if (!isObj(p) || !isInt(p.team, 0, n - 1) || seen.has(p.team) || !isInt(p.group, 0, (d.groups as number) - 1)) return false;
    seen.add(p.team);
    return isNum(p.at, Number.MAX_SAFE_INTEGER) && (p.by === 'handy' || p.by === 'leitung');
  });
}

function isDraws(x: unknown, ids: string[]): boolean {
  if (!isObj(x)) return false;
  return Object.keys(x).every((k) => ids.includes(k) && isDraw(x[k]));
}

function isNotes(n: unknown): n is TourNote[] {
  if (!Array.isArray(n) || n.length > MAX_LIVE_NOTES) return false;
  return n.every((x) => isObj(x) && typeof x.id === 'string' && ID.test(x.id) && isText(x.text, MAX_NOTE_TEXT) && typeof x.at === 'number' && Number.isFinite(x.at) && (x.tId === undefined || x.tId === null || (typeof x.tId === 'string' && ID.test(x.tId))) && (x.pinned === undefined || typeof x.pinned === 'boolean'));
}

function isSchedEdits(e: unknown): e is Record<string, SchedEdit> {
  if (!isObj(e)) return false;
  const keys = Object.keys(e);
  if (keys.length > 400) return false;
  return keys.every((k) => {
    const v = e[k];
    return k.length <= 120 && isObj(v) && (v.court === undefined || isInt(v.court, 0, 7)) && (v.start === undefined || isInt(v.start, 0, 1439));
  });
}

/** Prüft Daten, die von außen kommen, bevor die Engine damit rechnet. */
export function isLiveState(x: unknown): x is LiveState {
  if (!isObj(x) || x.v !== 1) return false;
  if (!isVenue(x.venue)) return false;
  if (!Array.isArray(x.tournaments) || x.tournaments.length > 4 || !x.tournaments.every(isTournament)) return false;
  const ids = x.tournaments.map((t) => t.id);
  if (new Set(ids).size !== ids.length) return false;
  if (x.running !== undefined && !isResults(x.running)) return false;
  if (x.draw !== undefined && !isDraws(x.draw, ids)) return false;
  if (x.notes !== undefined && !isNotes(x.notes)) return false;
  if (x.schedEdits !== undefined && !isSchedEdits(x.schedEdits)) return false;
  return isResults(x.results) && isManual(x.manual) && isPlan(x.plan);
}

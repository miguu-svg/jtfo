import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';
import type { AppState, ParamKey, PdfOptions, PlanOptions, RawResult, RuleParams, ScheduleResult, SmartCheckReport, TournamentCfg, TournamentPlan, Venue, Award, AwardCat, DrawState, SchedEdit, TourNote } from '../engine/types';
import { withDraw } from '../engine/draw';
import type { Resolved } from '../engine/plan';
import { planTournaments, resolvePlan } from '../engine/plan';
import { buildSchedule } from '../engine/scheduler';
import { applySchedEdits, schedConflicts, type SchedConflict } from '../engine/schedEdits';
import { smartCheck } from '../engine/smartcheck';
import { DEFAULT_PDF, DEFAULT_PLAN, MAX_TOURNAMENTS, courtNames, defaultState, newTournament, placeholderTeams, withRulesets } from '../engine/presets';
import { MAX_TEAMS, MIN_TEAMS } from '../engine/formats';
import { DEFAULT_RULESET, gendersFor, resolveRules, rulesetOf } from '../engine/rules';
import { markDataChange, notifyHistory } from '../ui/uiState';

const STORAGE_KEY = 'jtfo-turnierplaner:v1';
const MAX_UNDO = 60;
/** Tippen oder Ziehen im selben Feld gilt innerhalb dieser Spanne als ein Schritt. */
const COALESCE_MS = 1200;

export type Action =
  | { type: 'load'; state: AppState }
  | { type: 'step'; step: number }
  | { type: 'venue'; patch: Partial<Venue> }
  | { type: 'courts'; n: number }
  | { type: 'courtName'; index: number; name: string }
  | { type: 'addTournament' }
  | { type: 'removeTournament'; id: string }
  | { type: 'tournament'; id: string; patch: Partial<TournamentCfg> }
  | { type: 'teamCount'; id: string; n: number }
  | { type: 'override'; id: string; key: ParamKey; value: RuleParams[ParamKey] | undefined }
  | { type: 'resetOverrides'; id: string }
  | { type: 'result'; matchId: string; index: number; value: number | null }
  | { type: 'results'; results: Record<string, RawResult> }
  | { type: 'clearResults' }
  | { type: 'running'; matchId: string; raw: RawResult | null }
  | { type: 'clearVotes' }
  | { type: 'award'; tId: string; cat: AwardCat; value: Award | null }
  | { type: 'fairness'; matchId: string; side: 0 | 1; value: number | null }
  /* ---- Turniertag: Fair-Play-Mannschaft, Hinweise, Zeitplan von Hand ---- */
  | { type: 'fairPick'; matchId: string; value: 0 | 1 | null }
  /** Hinweis anlegen oder ändern (gleiche id) */
  | { type: 'note'; note: TourNote }
  | { type: 'removeNote'; id: string }
  /** Handänderungen am Zeitplan setzen (null = Spiel wieder wie errechnet); label erscheint bei „Rückgängig“ */
  | { type: 'schedEdit'; set: Record<string, SchedEdit | null>; label: string; coalesce?: string }
  | { type: 'resetSchedEdits' }
  /** Änderungen von außen (Helfer, Abstimmung): kein Rückgängig-Schritt */
  | { type: 'sync'; fn: (s: AppState) => AppState }
  | { type: 'manual'; tId: string; team: number; value: number | null }
  /** Auslosung per Handy: neuer Stand der Auslosung eines Turniers (null = entfernen); der Zufall kommt von außen */
  | { type: 'draw'; tId: string; next: DrawState | null; label: string }
  | { type: 'plan'; patch: Partial<PlanOptions> }
  | { type: 'pdf'; patch: Partial<PdfOptions> }
  | { type: 'apply'; fn: (s: AppState) => AppState }
  | { type: 'undo' }
  | { type: 'redo' };

/** Ein Rückgängig-Schritt: der Stand davor und was sich danach geändert hat. */
interface Entry {
  state: AppState;
  label: string;
}

export interface Store {
  present: AppState;
  past: Entry[];
  future: Entry[];
  /** Merkmal und Zeitpunkt der letzten Änderung, um Tippen im selben Feld zusammenzufassen */
  lastKey: string | null;
  lastAt: number;
}

/** Aktion mit Zeitstempel; der Stempel kommt von außen, damit der Reducer rein bleibt. */
interface Stamped {
  action: Action;
  at: number;
}

const TOURNAMENT_LABELS: Record<string, string> = {
  ruleset: 'Regelwerk',
  sport: 'Sportart',
  classId: 'Wettkampfklasse',
  gender: 'Wettbewerb',
  teams: 'Mannschaften',
  format: 'Spielmodus',
  place3: 'Spiel um Platz 3',
  placement: 'Platzierungsspiele',
  courts: 'Felder des Turniers',
  notBefore: 'Frühester Beginn',
};

/** Wie der Schritt in "Rückgängig: …" heißt. */
function labelOf(a: Action): string {
  switch (a.type) {
    case 'load':
      return 'Beispiel geladen';
    case 'venue':
      return 'Spielort und Tagesrahmen';
    case 'courts':
      return 'Anzahl der Felder';
    case 'courtName':
      return 'Feldname';
    case 'addTournament':
      return 'Turnier hinzugefügt';
    case 'removeTournament':
      return 'Turnier entfernt';
    case 'tournament': {
      const keys = Object.keys(a.patch);
      return (keys.length === 1 && TOURNAMENT_LABELS[keys[0]]) || 'Turnier-Einstellung';
    }
    case 'teamCount':
      return 'Anzahl der Mannschaften';
    case 'override':
      return 'Regelwert';
    case 'resetOverrides':
      return 'Regelwerte zurückgesetzt';
    case 'result':
      return 'Ergebnis';
    case 'results':
      return 'Ergebnisse eingetragen';
    case 'clearResults':
      return 'Ergebnisse gelöscht';
    case 'running':
      return 'Zwischenstand';
    case 'clearVotes':
      return 'Stimmen gelöscht';
    case 'award':
      return 'Auszeichnung';
    case 'fairness':
      return 'Fairness';
    case 'fairPick':
      return 'Fair-Play-Mannschaft';
    case 'note':
      return 'Hinweis';
    case 'removeNote':
      return 'Hinweis gelöscht';
    case 'schedEdit':
      return a.label;
    case 'resetSchedEdits':
      return 'Zeitplan wie errechnet';
    case 'manual':
      return 'Entscheid';
    case 'plan':
      return 'Planung';
    case 'pdf':
      return 'PDF-Einstellung';
    case 'apply':
      return 'Plan geändert';
    case 'draw':
      return a.label;
    default:
      return 'Änderung';
  }
}

const patchKey = (o: object) => Object.keys(o).sort().join(',');

/**
 * Merkmal für das Zusammenfassen: Dieselbe Art Änderung am selben Feld kurz hintereinander
 * (Tippen, Regler ziehen) ist ein Schritt. null = immer ein eigener Schritt.
 */
function coalesceKey(a: Action, s: AppState): string | null {
  switch (a.type) {
    case 'venue':
      return `venue:${patchKey(a.patch)}`;
    case 'courts':
      return 'courts';
    case 'courtName':
      return `courtName:${a.index}`;
    case 'tournament': {
      const keys = Object.keys(a.patch);
      if (keys.length !== 1) return null;
      if (keys[0] === 'notBefore') return `tournament:${a.id}:notBefore`;
      if (keys[0] !== 'teams' || !a.patch.teams) return null;
      // Ein geänderter Name ist Tippen; mehrere auf einmal (Auslosen, Platzhalter) sind ein eigener Schritt.
      const before = s.tournaments.find((t) => t.id === a.id)?.teams ?? [];
      const after = a.patch.teams;
      if (before.length !== after.length) return null;
      const changed = after.map((n, i) => (n === before[i] ? -1 : i)).filter((i) => i >= 0);
      return changed.length === 1 ? `tournament:${a.id}:teams:${changed[0]}` : null;
    }
    case 'teamCount':
      return `teamCount:${a.id}`;
    case 'override':
      return a.value === undefined ? null : `override:${a.id}:${a.key}`;
    case 'result':
      return `result:${a.matchId}:${a.index}`;
    case 'manual':
      return `manual:${a.tId}:${a.team}`;
    case 'award':
      return a.value === null ? null : `award:${a.tId}:${a.cat}`;
    case 'note':
      return `note:${a.note.id}`;
    case 'schedEdit':
      return a.coalesce ?? null;
    case 'plan':
      return `plan:${patchKey(a.patch)}`;
    case 'pdf':
      return `pdf:${patchKey(a.patch)}`;
    default:
      return null;
  }
}

function dropResults(results: Record<string, RawResult>, tId: string): Record<string, RawResult> {
  const out: Record<string, RawResult> = {};
  Object.keys(results).forEach((k) => {
    if (!k.startsWith(`${tId}:`)) out[k] = results[k];
  });
  return out;
}

function dropKeys<T>(map: Record<string, T> | undefined, tId: string): Record<string, T> | undefined {
  if (!map) return map;
  const out: Record<string, T> = {};
  Object.keys(map).forEach((k) => {
    if (!k.startsWith(`${tId}:`)) out[k] = map[k];
  });
  return out;
}
type Extras = Pick<AppState, 'running' | 'votes' | 'awards' | 'fairness' | 'cardNotes' | 'fairPick' | 'schedEdits' | 'notes'>;

/** Zwischenstände, Stimmen, Handänderungen und Hinweise eines Turniers entfernen (Turnier gelöscht oder Sportart gewechselt). */
function dropExtras(s: AppState, tId: string): Extras {
  const awards = s.awards ? { ...s.awards } : s.awards;
  if (awards) delete awards[tId];
  return {
    running: dropKeys(s.running, tId),
    votes: s.votes?.filter((v) => v.tId !== tId),
    awards,
    fairness: dropKeys(s.fairness, tId),
    cardNotes: dropKeys(s.cardNotes, tId),
    fairPick: dropKeys(s.fairPick, tId),
    schedEdits: dropKeys(s.schedEdits, tId),
    // Hinweise nur für dieses Turnier gelten nicht mehr; allgemeine bleiben
    notes: s.notes?.filter((n) => n.tId !== tId),
  };
}

const MAX_NOTES = 30;
export const NOTE_MAX = 300;

function reduce(s: AppState, a: Action): AppState {
  switch (a.type) {
    case 'load':
      return a.state;
    case 'step':
      return { ...s, step: Math.max(0, Math.min(STEP_COUNT - 1, a.step)) };
    case 'venue':
      return { ...s, venue: { ...s.venue, ...a.patch } };
    case 'courts': {
      const n = Math.max(1, Math.min(8, a.n));
      const tournaments = s.tournaments.map((t) => {
        if (!t.courts) return t;
        const keep = t.courts.filter((c) => c < n);
        return { ...t, courts: keep.length ? keep : null };
      });
      return { ...s, tournaments, venue: { ...s.venue, courts: n, courtNames: courtNames(n, s.venue.courtNames) } };
    }
    case 'courtName': {
      const names = s.venue.courtNames.slice();
      names[a.index] = a.name;
      return { ...s, venue: { ...s.venue, courtNames: names } };
    }
    case 'addTournament': {
      if (s.tournaments.length >= MAX_TOURNAMENTS) return s;
      // Das neue Turnier übernimmt Regelwerk, Sportart und Klasse des letzten; beim Wettbewerb ist das andere Geschlecht naheliegend.
      const last = s.tournaments[s.tournaments.length - 1];
      const ruleset = last?.ruleset ?? DEFAULT_RULESET;
      const sport = last?.sport ?? 'fussball';
      const rs = rulesetOf(ruleset);
      const classId = last?.classId ?? (rs.freeClasses ? 'Offen' : rs.sports[sport].classes[0].id);
      const allowed = gendersFor(resolveRules(sport, classId, {}, rs.id));
      const flip = last?.gender === 'm' ? 'w' : last?.gender === 'w' ? 'm' : last?.gender;
      const gender = flip && allowed.includes(flip) ? flip : allowed[0];
      return { ...s, tournaments: [...s.tournaments, newTournament(sport, classId, gender, 4, { ruleset: rs.id })] };
    }
    case 'removeTournament': {
      const manual = { ...s.manual };
      delete manual[a.id];
      const draw = s.draw ? { ...s.draw } : s.draw;
      if (draw) delete draw[a.id];
      return { ...s, tournaments: s.tournaments.filter((t) => t.id !== a.id), results: dropResults(s.results, a.id), manual, draw, ...dropExtras(s, a.id) };
    }
    case 'tournament': {
      let results = s.results;
      let manual = s.manual;
      let extras: Extras = { running: s.running, votes: s.votes, awards: s.awards, fairness: s.fairness, cardNotes: s.cardNotes, fairPick: s.fairPick, schedEdits: s.schedEdits, notes: s.notes };
      const tournaments = s.tournaments.map((t) => {
        if (t.id !== a.id) return t;
        const next = { ...t, ...a.patch };
        const rs = rulesetOf(next.ruleset);
        if (a.patch.ruleset && a.patch.ruleset !== t.ruleset) {
          // anderes Regelwerk: andere Werte und Klassen; die Ergebnisform der Sportart bleibt gleich
          next.overrides = {};
          if (!rs.freeClasses) {
            const mod = rs.sports[next.sport];
            if (!mod.classes.some((c) => c.id === next.classId)) next.classId = mod.classes[0].id;
          }
        }
        if (a.patch.sport && a.patch.sport !== t.sport) {
          // andere Sportart: andere Ergebnisform, andere Regeln, andere Klassen
          const mod = rs.sports[a.patch.sport];
          next.overrides = {};
          if (!rs.freeClasses && !mod.classes.some((c) => c.id === next.classId) && mod.classes.length === 1) next.classId = mod.classes[0].id;
          results = dropResults(results, t.id);
          manual = { ...manual };
          delete manual[t.id];
          extras = dropExtras(s, t.id);
        }
        // Wettbewerb passend zur Klasse halten
        const allowed = gendersFor(resolveRules(next.sport, next.classId, {}, rs.id));
        if (!allowed.includes(next.gender)) next.gender = allowed[0];
        return next;
      });
      return { ...s, tournaments, results, manual, ...extras };
    }
    case 'teamCount': {
      const n = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, a.n));
      return { ...s, tournaments: s.tournaments.map((t) => (t.id === a.id ? { ...t, teams: placeholderTeams(n, t.teams) } : t)) };
    }
    case 'override':
      return {
        ...s,
        tournaments: s.tournaments.map((t) => {
          if (t.id !== a.id) return t;
          const overrides = { ...t.overrides } as Record<string, unknown>;
          if (a.value === undefined) delete overrides[a.key];
          else overrides[a.key] = a.value;
          return { ...t, overrides: overrides as Partial<RuleParams> };
        }),
      };
    case 'resetOverrides':
      return { ...s, tournaments: s.tournaments.map((t) => (t.id === a.id ? { ...t, overrides: {} } : t)) };
    case 'result': {
      const raw = (s.results[a.matchId] ?? []).slice();
      while (raw.length <= a.index) raw.push(null);
      raw[a.index] = a.value;
      // Ein eingetragenes Ergebnis löst den Zwischenstand dieses Spiels ab.
      let running = s.running;
      if (running && a.matchId in running) {
        running = { ...running };
        delete running[a.matchId];
      }
      return { ...s, results: { ...s.results, [a.matchId]: raw }, running };
    }
    case 'results':
      return { ...s, results: a.results, running: {} };
    case 'clearResults':
      return { ...s, results: {}, manual: {}, running: {}, fairness: {}, cardNotes: {}, fairPick: {} };
    case 'running': {
      const running = { ...(s.running ?? {}) };
      if (a.raw === null) delete running[a.matchId];
      else running[a.matchId] = a.raw;
      return { ...s, running };
    }
    case 'clearVotes':
      return { ...s, votes: [] };
    case 'fairness': {
      const pair = ((s.fairness ?? {})[a.matchId] ?? [null, null]).slice(0, 2);
      while (pair.length < 2) pair.push(null);
      pair[a.side] = a.value === null ? null : Math.max(1, Math.min(5, Math.round(a.value)));
      const fairness = { ...(s.fairness ?? {}) };
      if (pair[0] === null && pair[1] === null) delete fairness[a.matchId];
      else fairness[a.matchId] = pair;
      return { ...s, fairness };
    }
    case 'fairPick': {
      const fairPick = { ...(s.fairPick ?? {}) };
      if (a.value === 0 || a.value === 1) fairPick[a.matchId] = a.value;
      else delete fairPick[a.matchId];
      return { ...s, fairPick };
    }
    case 'note': {
      const text = a.note.text.trim().slice(0, NOTE_MAX);
      const list = s.notes ?? [];
      const old = list.find((n) => n.id === a.note.id);
      if (!text) return s;
      const note: TourNote = { id: a.note.id, text, at: old?.at ?? a.note.at };
      if (a.note.tId) note.tId = a.note.tId;
      if (a.note.pinned) note.pinned = true;
      const notes = old ? list.map((n) => (n.id === note.id ? note : n)) : [...list, note].slice(-MAX_NOTES);
      return { ...s, notes };
    }
    case 'removeNote':
      return { ...s, notes: (s.notes ?? []).filter((n) => n.id !== a.id) };
    case 'schedEdit': {
      const schedEdits = { ...(s.schedEdits ?? {}) };
      Object.keys(a.set).forEach((id) => {
        const e = a.set[id];
        if (!e || (e.court === undefined && e.start === undefined)) delete schedEdits[id];
        else schedEdits[id] = { ...(e.court !== undefined ? { court: e.court } : {}), ...(e.start !== undefined ? { start: e.start } : {}) };
      });
      return { ...s, schedEdits };
    }
    case 'resetSchedEdits':
      return { ...s, schedEdits: {} };
    case 'award': {
      const forT = { ...((s.awards ?? {})[a.tId] ?? {}) };
      if (a.value === null) delete forT[a.cat];
      else forT[a.cat] = { team: a.value.team, no: a.value.no, name: a.value.name.slice(0, 60) };
      return { ...s, awards: { ...(s.awards ?? {}), [a.tId]: forT } };
    }
    case 'sync':
      return a.fn(s);
    case 'draw':
      return withDraw(s, a.tId, a.next);
    case 'manual': {
      const forT = { ...(s.manual[a.tId] ?? {}) };
      if (a.value === null) delete forT[a.team];
      else forT[a.team] = a.value;
      return { ...s, manual: { ...s.manual, [a.tId]: forT } };
    }
    case 'plan':
      return { ...s, plan: { ...s.plan, ...a.patch } };
    case 'pdf':
      return { ...s, pdf: { ...s.pdf, ...a.patch } };
    case 'apply':
      return a.fn(s);
    default:
      return s;
  }
}

function sameState(a: AppState, b: AppState): boolean {
  return (Object.keys(a) as (keyof AppState)[]).every((k) => a[k] === b[k] || JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

/** Leerer Verlauf um einen Stand; auch für Tests. */
export const initialStore = (present: AppState): Store => ({ present, past: [], future: [], lastKey: null, lastAt: 0 });

export function storeReducer(st: Store, { action: a, at }: Stamped): Store {
  if (a.type === 'undo') {
    if (!st.past.length) return st;
    const past = st.past.slice();
    const prev = past.pop() as Entry;
    const future = [{ state: st.present, label: prev.label }, ...st.future].slice(0, MAX_UNDO);
    return { present: { ...prev.state, step: st.present.step }, past, future, lastKey: null, lastAt: 0 };
  }
  if (a.type === 'redo') {
    if (!st.future.length) return st;
    const [next, ...future] = st.future;
    const past = [...st.past, { state: st.present, label: next.label }].slice(-MAX_UNDO);
    return { present: { ...next.state, step: st.present.step }, past, future, lastKey: null, lastAt: 0 };
  }
  const next = reduce(st.present, a);
  // Ändert sich inhaltlich nichts (derselbe Wert noch einmal gewählt), entsteht auch kein Rückgängig-Schritt.
  if (next === st.present || sameState(next, st.present)) return st;
  // Der Schrittwechsel ist Navigation, keine Änderung am Turnier.
  // Auch Änderungen von außen (Helfer, Abstimmung) bilden keinen Rückgängig-Schritt.
  if (a.type === 'step' || a.type === 'sync') return { ...st, present: next };
  const key = coalesceKey(a, st.present);
  if (key !== null && key === st.lastKey && at - st.lastAt < COALESCE_MS && st.past.length) {
    return { ...st, present: next, future: [], lastAt: at };
  }
  const past = [...st.past, { state: st.present, label: labelOf(a) }].slice(-MAX_UNDO);
  return { present: next, past, future: [], lastKey: key, lastAt: at };
}

/** Anzahl der Schritte im Planer: Spielort, Teams, Planung, Druck, Turnierverlauf, Urkunden. */
export const STEP_COUNT = 6;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Gespeicherten Stand auf den aktuellen Aufbau bringen (fehlende Felder, Regelwerk älterer Stände). */
export function migrateState(s: AppState): AppState {
  const notes = Array.isArray(s.notes) ? s.notes.filter((n) => isObj(n) && typeof n.id === 'string' && typeof n.text === 'string' && typeof n.at === 'number') : [];
  const step = typeof s.step === 'number' && Number.isFinite(s.step) ? Math.max(0, Math.min(STEP_COUNT - 1, Math.round(s.step))) : 0;
  return {
    ...s,
    step,
    tournaments: withRulesets(s.tournaments),
    plan: { ...DEFAULT_PLAN, ...s.plan },
    pdf: { ...DEFAULT_PDF, ...s.pdf },
    results: s.results ?? {},
    manual: s.manual ?? {},
    running: s.running ?? {},
    votes: Array.isArray(s.votes) ? s.votes : [],
    awards: isObj(s.awards) ? s.awards : {},
    fairness: isObj(s.fairness) ? s.fairness : {},
    cardNotes: isObj(s.cardNotes) ? s.cardNotes : {},
    fairPick: isObj(s.fairPick) ? s.fairPick : {},
    notes,
    schedEdits: isObj(s.schedEdits) ? s.schedEdits : {},
  };
}

function load(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as AppState;
      if (s && s.v === 1 && s.venue && Array.isArray(s.tournaments) && s.tournaments.length > 0) {
        return migrateState(s);
      }
    }
  } catch {
    /* Speicher nicht verfügbar: mit dem Beispiel starten */
  }
  return defaultState();
}

interface Ctx {
  state: AppState;
  dispatch: Dispatch<Action>;
  canUndo: boolean;
  canRedo: boolean;
  /** Was "Rückgängig" bzw. "Wiederholen" als Nächstes betrifft, z. B. "Ergebnis" */
  undoLabel: string | null;
  redoLabel: string | null;
  plans: TournamentPlan[];
  /** Zeitplan samt Handänderungen – maßgeblich für Vorschau, Live und Unterlagen */
  schedule: ScheduleResult;
  /** Zeitplan, wie der Planer ihn errechnet hat (ohne Handänderungen) */
  baseSchedule: ScheduleResult;
  /** Konflikte durch Handänderungen */
  conflicts: SchedConflict[];
  report: SmartCheckReport;
  resolved: Resolved[];
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [st, rawDispatch] = useReducer(storeReducer, undefined, () => initialStore(load()));
  const state = st.present;
  const dispatch = useCallback<Dispatch<Action>>((action) => {
    // Eine neue Änderung löst ältere Meldungen mit "Rückgängig" ab: Der Knopf soll nie etwas anderes zurücknehmen als angekündigt.
    if (action.type !== 'step' && action.type !== 'sync' && action.type !== 'undo' && action.type !== 'redo') markDataChange();
    rawDispatch({ action, at: Date.now() });
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        /* ohne Speicher weiterarbeiten */
      }
    }, 250);
    return () => window.clearTimeout(id);
  }, [state]);

  const plans = useMemo(() => planTournaments(state), [state.tournaments]);
  const baseSchedule = useMemo(() => buildSchedule(state.venue, plans, state.plan), [state.venue, plans, state.plan]);
  const schedule = useMemo(() => applySchedEdits(state.venue, plans, baseSchedule, state.schedEdits), [state.venue, plans, baseSchedule, state.schedEdits]);

  // Der Smart-Check rechnet viele Varianten durch; er darf der Eingabe einen Moment nachlaufen.
  const deferred = useDeferredValue(state);
  const report = useMemo(() => smartCheck(deferred), [deferred.venue, deferred.tournaments, deferred.plan]);

  const resolved = useMemo(() => plans.map((tp) => resolvePlan(tp, state.results, state.manual[tp.cfg.id])), [plans, state.results, state.manual]);
  const conflicts = useMemo(() => schedConflicts(state.venue, plans, schedule, resolved), [state.venue, plans, schedule, resolved]);

  const undoLabel = st.past.length ? st.past[st.past.length - 1].label : null;
  const redoLabel = st.future.length ? st.future[0].label : null;
  const value = useMemo<Ctx>(
    () => ({ state, dispatch, canUndo: undoLabel !== null, canRedo: redoLabel !== null, undoLabel, redoLabel, plans, schedule, baseSchedule, conflicts, report, resolved }),
    [state, dispatch, undoLabel, redoLabel, plans, schedule, baseSchedule, conflicts, report, resolved],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider fehlt');
  return c;
}

/** Rückgängig und Wiederholen samt Meldung – für Fußleiste, Tastenkürzel und Befehlspalette. */
export function useHistory() {
  const { dispatch, canUndo, canRedo, undoLabel, redoLabel } = useStore();
  const undo = useCallback(() => {
    if (undoLabel === null) return;
    dispatch({ type: 'undo' });
    notifyHistory(`Zurückgenommen: ${undoLabel}.`, 'redo');
  }, [dispatch, undoLabel]);
  const redo = useCallback(() => {
    if (redoLabel === null) return;
    dispatch({ type: 'redo' });
    notifyHistory(`Wiederhergestellt: ${redoLabel}.`, 'undo');
  }, [dispatch, redoLabel]);
  return useMemo(() => ({ undo, redo, canUndo, canRedo, undoLabel, redoLabel }), [undo, redo, canUndo, canRedo, undoLabel, redoLabel]);
}

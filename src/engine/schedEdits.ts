/**
 * Handänderungen am Zeitplan während des Turniers.
 *
 * Der Planer rechnet den Tag aus (scheduler.ts). Am Turniertag ändert sich trotzdem etwas: Ein Feld
 * wird früher frei, ein Spiel verzögert sich, Spiel um Platz 3 und Finale sollen gleichzeitig laufen.
 * Die Turnierleitung legt dafür je Spiel ein anderes Feld oder eine andere Anfangszeit fest
 * (AppState.schedEdits). Diese Änderungen werden hier nach dem Planen auf den Zeitplan gelegt, damit
 * Vorschau, Handy-Ansicht, Vollbild und alle Unterlagen denselben geänderten Plan zeigen.
 *
 * Geprüft wird, ob die Änderung neue Konflikte schafft (Feld doppelt belegt, Mannschaft in zwei
 * Spielen zugleich, Spiel vor seinen Vorgängern, außerhalb des Tagesrahmens). Blockiert wird nichts:
 * Am Turniertag entscheidet die Turnierleitung.
 */
import type { AppState, MatchDef, ScheduleItem, ScheduleResult, SchedEdit, TournamentPlan, Venue } from './types';
import { pairing, teamName, type Resolved } from './plan';
import { buildSchedule, dayFrame, allowedCourts, summarizeSchedule } from './scheduler';
import { fmtTime } from './time';

const DAY = 24 * 60;

const nCourtsOf = (venue: Venue) => Math.max(0, Math.floor(Number.isFinite(venue.courts) ? venue.courts : 0));
const courtNameOf = (venue: Venue, c: number) => venue.courtNames?.[c] || `Feld ${c + 1}`;

/** Gültiges Feld für ein Spiel mit `span` Nachbarfeldern, sonst null. */
function validCourt(v: unknown, span: number, nCourts: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v + span <= nCourts ? v : null;
}

/** Gültige Anfangszeit (Minuten seit Mitternacht), sonst null. */
function validStart(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < DAY ? Math.round(v) : null;
}

/** Spielnummern aus dem errechneten Plan: zeitliche Reihenfolge, bei gleicher Zeit nach Feld. */
export function baseNumbers(base: ScheduleResult): Record<string, number> {
  const nr: Record<string, number> = {};
  base.items
    .slice()
    .sort((a, b) => a.start - b.start || a.court - b.court)
    .forEach((it, i) => (nr[it.matchId] = i + 1));
  return nr;
}

/** Spiel an neuer Stelle: gleiche Dauer und Wechselzeit, anderes Feld bzw. andere Zeit. */
export function moveItem(it: ScheduleItem, court: number, start: number): ScheduleItem {
  if (court === it.court && start === it.start) return it;
  const shift = start - it.start;
  return { ...it, court, start, end: it.end + shift, slotEnd: it.slotEnd + shift };
}

/**
 * Legt die Handänderungen auf den errechneten Zeitplan. Ohne (wirksame) Änderung kommt `base`
 * unverändert zurück. Sonst: neue Einträge, neu sortiert und neu zusammengefasst, dazu die festen
 * Spielnummern aus dem errechneten Plan (`nr`) und die Liste der geänderten Spiele (`edited`).
 */
export function applySchedEdits(venue: Venue, plans: TournamentPlan[], base: ScheduleResult, edits: Record<string, SchedEdit> | undefined | null): ScheduleResult {
  if (!edits) return base;
  const ids = Object.keys(edits).filter((id) => base.byId[id]);
  if (!ids.length) return base;
  const nCourts = nCourtsOf(venue);
  const edited: string[] = [];
  const items = base.items.map((it) => {
    const e = edits[it.matchId];
    if (!e || typeof e !== 'object') return it;
    const court = validCourt(e.court, it.span, nCourts) ?? it.court;
    const start = validStart(e.start) ?? it.start;
    const next = moveItem(it, court, start);
    if (next !== it) edited.push(it.matchId);
    return next;
  });
  if (!edited.length) return base;
  const out = summarizeSchedule(venue, plans, items, base.unscheduled);
  return { ...out, nr: baseNumbers(base), edited };
}

/** Errechneter Plan samt Handänderungen – dieselbe Rechnung für Planer, Handy, Vollbild und Unterlagen. */
export function scheduleWithEdits(venue: Venue, plans: TournamentPlan[], state: Pick<AppState, 'plan' | 'schedEdits'>): ScheduleResult {
  return applySchedEdits(venue, plans, buildSchedule(venue, plans, state.plan), state.schedEdits);
}

/**
 * Handänderung für ein Spiel, gemessen am errechneten Plan: nur die Angaben, die abweichen.
 * null = Spiel steht wieder wie errechnet.
 */
export function editFor(baseItem: ScheduleItem, court: number, start: number): SchedEdit | null {
  const e: SchedEdit = {};
  if (court !== baseItem.court) e.court = court;
  if (start !== baseItem.start) e.start = start;
  return e.court === undefined && e.start === undefined ? null : e;
}

/* ------------------------------------------------------------------ */
/* Konflikte                                                           */
/* ------------------------------------------------------------------ */

/**
 * Spiele, aus denen die Gegner eines Finalrundenspiels kommen: die Staffelspiele bei "G0.1"
 * bzw. das Spiel X bei "W:X" / "L:X". Das Finale hängt im Plan zusätzlich an allen anderen
 * Platzierungsspielen, damit es zuletzt läuft – parallel legen ist trotzdem erlaubt.
 */
function sourceDeps(tp: TournamentPlan, m: MatchDef): string[] {
  const refs = [m.refA, m.refB].filter((r): r is string => !!r);
  const byId = new Map(tp.structure.matches.map((x) => [x.id, x]));
  return m.deps.filter((id) => {
    const d = byId.get(id);
    if (!d) return false;
    if (d.phase === 'group') return refs.some((r) => r.startsWith(`G${d.group}.`));
    return refs.some((r) => r === `W:${d.koId}` || r === `L:${d.koId}`);
  });
}

export interface SchedConflict {
  /** bad = geht so nicht (Überschneidung), warn = möglich, aber knapp oder ungewöhnlich */
  severity: 'bad' | 'warn';
  /** beteiligte Spiele */
  matchIds: string[];
  text: string;
}

/**
 * Konflikte, die durch Handänderungen entstanden sind. Gemeldet wird nur, woran mindestens ein
 * geändertes Spiel beteiligt ist; der errechnete Plan selbst ist Sache des Smart-Checks.
 * `resolved`: Stand der Tabellen, damit auch feststehende Paarungen der Finalrunde geprüft werden.
 */
export function schedConflicts(venue: Venue, plans: TournamentPlan[], schedule: ScheduleResult, resolved?: (Resolved | null)[] | null): SchedConflict[] {
  const edited = new Set(schedule.edited ?? []);
  if (!edited.size) return [];
  const out: SchedConflict[] = [];
  const seen = new Set<string>();
  const add = (c: SchedConflict) => {
    const key = `${c.severity}|${c.matchIds.slice().sort().join(',')}|${c.text}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(c);
  };
  const nr = (id: string) => schedule.nr?.[id] ?? 0;
  const g = (id: string) => `Spiel ${nr(id)}`;
  const touches = (...ids: string[]) => ids.some((id) => edited.has(id));
  const nCourts = nCourtsOf(venue);
  const frame = dayFrame(venue);

  // Felder: Überschneidung der Spielzeit (bad) oder nur der Wechselzeit (warn)
  for (let c = 0; c < nCourts; c++) {
    const here = schedule.items.filter((it) => it.court <= c && c < it.court + it.span).sort((a, b) => a.start - b.start);
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const a = here[i];
        const b = here[j];
        if (b.start >= a.slotEnd) break;
        if (!touches(a.matchId, b.matchId)) continue;
        const name = courtNameOf(venue, c);
        if (b.start < a.end) add({ severity: 'bad', matchIds: [a.matchId, b.matchId], text: `${name}: ${g(a.matchId)} und ${g(b.matchId)} überschneiden sich.` });
        else add({ severity: 'warn', matchIds: [a.matchId, b.matchId], text: `${name}: Zwischen ${g(a.matchId)} und ${g(b.matchId)} bleibt keine Wechselzeit.` });
      }
    }
  }

  plans.forEach((tp) => {
    const res = resolved?.[tp.index] ?? null;
    const minRest = Math.max(0, tp.rules.params.minRestMin || 0);
    const allowed = new Set(allowedCourts(tp, venue));
    const perTeam: ScheduleItem[][] = tp.cfg.teams.map(() => []);

    tp.structure.matches.forEach((m) => {
      const it = schedule.byId[m.id];
      if (!it) return;
      const p = pairing(tp, m, res);
      if (p.ai >= 0) perTeam[p.ai]?.push(it);
      if (p.bi >= 0) perTeam[p.bi]?.push(it);

      if (edited.has(m.id)) {
        // Feld für dieses Turnier nicht freigegeben
        for (let k = 0; k < it.span; k++) {
          if (!allowed.has(it.court + k)) {
            add({ severity: 'warn', matchIds: [m.id], text: `${g(m.id)} liegt auf ${courtNameOf(venue, it.court + k)}, das für ${tp.label} nicht vorgesehen ist.` });
            break;
          }
        }
        // Tagesrahmen
        if (it.start < frame.firstStart) add({ severity: 'warn', matchIds: [m.id], text: `${g(m.id)} beginnt vor dem ersten Anpfiff um ${fmtTime(frame.firstStart)} Uhr.` });
        if (it.end > frame.latestEnd) add({ severity: 'warn', matchIds: [m.id], text: `${g(m.id)} endet nach dem spätesten Spielende um ${fmtTime(frame.latestEnd)} Uhr.` });
      }

      // Finalrunde: erst nach den Spielen, aus denen die Gegner kommen (nicht nach Spielen, die nur der Reihenfolge wegen davor liegen)
      sourceDeps(tp, m).forEach((dep) => {
        const d = schedule.byId[dep];
        if (!d || !touches(m.id, dep)) return;
        if (it.start < d.end) add({ severity: 'bad', matchIds: [dep, m.id], text: `${g(m.id)} (${m.label}) beginnt, bevor ${g(dep)} zu Ende ist. Die Gegner stehen dann noch nicht fest.` });
        else if (it.start < d.end + minRest) add({ severity: 'warn', matchIds: [dep, m.id], text: `${g(m.id)} (${m.label}) beginnt nur ${it.start - d.end} min nach ${g(dep)} (Mindestpause ${minRest} min).` });
      });
    });

    // Mannschaften: zwei Spiele zugleich (bad) oder zu kurze Pause (warn)
    perTeam.forEach((list, team) => {
      list.sort((a, b) => a.start - b.start);
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          if (b.start >= a.end + minRest) break;
          if (!touches(a.matchId, b.matchId)) continue;
          const name = teamName(tp, team);
          if (b.start < a.end) add({ severity: 'bad', matchIds: [a.matchId, b.matchId], text: `${name} spielt gleichzeitig in ${g(a.matchId)} und ${g(b.matchId)}.` });
          else add({ severity: 'warn', matchIds: [a.matchId, b.matchId], text: `${name} hat zwischen ${g(a.matchId)} und ${g(b.matchId)} nur ${b.start - a.end} min Pause (Mindestpause ${minRest} min).` });
        }
      }
    });
  });

  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'bad' ? -1 : 1));
}

/* ------------------------------------------------------------------ */
/* Bausteine für die Bedienung                                         */
/* ------------------------------------------------------------------ */

/** Erstes Feld, auf dem das Spiel zur Zeit `start` niemandem in die Quere kommt; bevorzugt freigegebene Felder. */
export function freeCourt(venue: Venue, tp: TournamentPlan | undefined, schedule: ScheduleResult, it: ScheduleItem, start: number, prefer?: number): number | null {
  const nCourts = nCourtsOf(venue);
  const moved = moveItem(it, it.court, start);
  const clash = (c: number) =>
    schedule.items.some((o) => {
      if (o.matchId === it.matchId) return false;
      const overlapCourts = o.court < c + it.span && c < o.court + o.span;
      return overlapCourts && moved.start < o.slotEnd && o.start < moved.slotEnd;
    });
  const allowed = tp ? new Set(allowedCourts(tp, venue)) : null;
  const ok = (c: number) => c >= 0 && c + it.span <= nCourts;
  const order = Array.from({ length: nCourts }, (_, c) => c).filter(ok);
  if (prefer !== undefined && ok(prefer)) order.unshift(prefer);
  const inAllowed = (c: number) => !allowed || Array.from({ length: it.span }, (_, k) => c + k).every((k) => allowed.has(k));
  return order.find((c) => inAllowed(c) && !clash(c)) ?? order.find((c) => !clash(c)) ?? null;
}

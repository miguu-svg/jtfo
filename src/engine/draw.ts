/**
 * Auslosung der Staffeln per Handy.
 *
 * Jede Mannschaft zieht einmal. Das Los ist eine Urne mit so vielen Kugeln je Staffel, wie dort noch
 * Plätze frei sind: So bleiben die Staffeln gleich groß (höchstens eine Mannschaft Unterschied), und
 * jeder noch freie Platz ist gleich wahrscheinlich. Staffel A bekommt bei ungerader Zahl den Platz mehr,
 * so wie die Setzliste abwechselnd auf A und B verteilt (formats.ts).
 *
 * Alles hier ist rein: Den Zufall bekommen die Funktionen als Zahl von außen (cryptoRandom).
 */
import type { AppState, DrawPick, DrawState } from './types';

const LETTERS = 'ABCDEFGH';

/** „Staffel A“ – derselbe Name wie im Spielplan. */
export const drawGroupName = (g: number): string => `Staffel ${LETTERS[g] ?? g + 1}`;
export const drawGroupLetter = (g: number): string => LETTERS[g] ?? String(g + 1);

/** Gleichverteilte Zahl in [0, 1) aus dem Zufallsgenerator des Browsers bzw. von Node. */
export function cryptoRandom(): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

/** Eine Einsendung „Los ziehen“ vom Handy, wie sie aus dem Eingangskorb kommt. */
export interface DrawRequest {
  seq: number;
  at: number;
  kind: 'draw';
  tId: string;
  team: number;
  device: string;
}

export function newDraw(teams: string[], at: number, groups = 2): DrawState {
  return { status: 'open', teams: teams.slice(), groups, picks: [], openedAt: at };
}

/** Plätze je Staffel: n = 7 -> [4, 3]. */
export function groupCapacity(n: number, groups = 2): number[] {
  return Array.from({ length: groups }, (_, g) => Math.floor(n / groups) + (g < n % groups ? 1 : 0));
}

/** Gezogene Mannschaften je Staffel in der Reihenfolge der Ziehung. */
export function groupMembers(d: DrawState): number[][] {
  const out: number[][] = Array.from({ length: d.groups }, () => []);
  d.picks.forEach((p) => out[p.group]?.push(p.team));
  return out;
}

/** Freie Plätze je Staffel. */
export function freeSlots(d: DrawState): number[] {
  const cap = groupCapacity(d.teams.length, d.groups);
  const members = groupMembers(d);
  return cap.map((c, g) => Math.max(0, c - members[g].length));
}

/** Mannschaften, die noch nicht gezogen haben, in der Reihenfolge der Liste. */
export function undrawn(d: DrawState): number[] {
  const done = new Set(d.picks.map((p) => p.team));
  return d.teams.map((_, i) => i).filter((i) => !done.has(i));
}

export const isComplete = (d: DrawState): boolean => d.teams.length > 0 && d.picks.length >= d.teams.length;

export const pickOf = (d: DrawState, team: number): DrawPick | null => d.picks.find((p) => p.team === team) ?? null;

/** Zieht eine Kugel aus der Urne: r in [0, 1) -> Staffel; -1, wenn keine Plätze mehr frei sind. */
export function pickGroup(d: DrawState, r: number): number {
  const slots = freeSlots(d);
  const total = slots.reduce((a, b) => a + b, 0);
  if (total <= 0) return -1;
  let x = Math.min(total - 1, Math.max(0, Math.floor(r * total)));
  for (let g = 0; g < slots.length; g++) {
    if (x < slots[g]) return g;
    x -= slots[g];
  }
  return -1;
}

/** Eine Mannschaft zieht. null, wenn die Auslosung zu ist, die Mannschaft schon gezogen hat oder es sie nicht gibt. */
export function drawTeam(d: DrawState, team: number, r: number, meta: { at: number; by: DrawPick['by']; device?: string }): DrawState | null {
  if (d.status !== 'open') return null;
  if (!Number.isInteger(team) || team < 0 || team >= d.teams.length) return null;
  if (d.picks.some((p) => p.team === team)) return null;
  const group = pickGroup(d, r);
  if (group < 0) return null;
  const pick: DrawPick = { team, group, at: meta.at, by: meta.by };
  if (meta.device) pick.device = meta.device;
  return { ...d, picks: [...d.picks, pick] };
}

/** Lost alle übrigen Mannschaften zu (in zufälliger Reihenfolge, damit auch die Position in der Staffel gelost ist). */
export function drawRest(d: DrawState, rand: () => number, at: number): DrawState {
  if (d.status !== 'open') return d;
  const rest = undrawn(d);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  let next = d;
  rest.forEach((team) => {
    next = drawTeam(next, team, rand(), { at, by: 'leitung' }) ?? next;
  });
  return next;
}

/** Nimmt die letzte Ziehung zurück. */
export function undoLastPick(d: DrawState): DrawState {
  return d.picks.length ? { ...d, picks: d.picks.slice(0, -1) } : d;
}

/**
 * Teamreihenfolge, die die gelosten Staffeln ergibt: Die Setzliste verteilt abwechselnd auf A und B
 * (Index 0, 2, 4 … nach A), also A1, B1, A2, B2 … Null, solange nicht alle gezogen haben.
 */
export function drawOrder(d: DrawState): string[] | null {
  if (!isComplete(d)) return null;
  const members = groupMembers(d);
  const longest = Math.max(...members.map((m) => m.length));
  const out: string[] = [];
  for (let k = 0; k < longest; k++) {
    members.forEach((m) => {
      if (m[k] !== undefined) out.push(d.teams[m[k]]);
    });
  }
  return out;
}

/**
 * Setzt die Auslosung eines Turniers und hält die Mannschaftsliste passend:
 * Wird die Auslosung vollständig, stehen die Mannschaften in der gelosten Reihenfolge; wird sie wieder
 * unvollständig (Ziehung zurückgenommen), kehrt die Liste zur Reihenfolge beim Öffnen zurück.
 * Hat sich die Zahl der Mannschaften seit dem Öffnen geändert, bleibt die Liste, wie sie ist.
 */
export function withDraw(s: AppState, tId: string, next: DrawState | null): AppState {
  const t = s.tournaments.find((x) => x.id === tId);
  if (!t) return s;
  const prev = s.draw?.[tId] ?? null;
  const draw = { ...(s.draw ?? {}) };
  if (next) draw[tId] = next;
  else delete draw[tId];

  const wasDone = !!prev && isComplete(prev);
  const nowDone = !!next && isComplete(next);
  let teams = t.teams;
  if (next && nowDone && !wasDone && next.teams.length === t.teams.length) teams = drawOrder(next) ?? teams;
  else if (next && prev && wasDone && !nowDone && prev.teams.length === t.teams.length) teams = next.teams.slice();

  const tournaments = teams === t.teams ? s.tournaments : s.tournaments.map((x) => (x.id === tId ? { ...x, teams } : x));
  return { ...s, draw, tournaments };
}

/**
 * Übernimmt Ziehungen aus dem Eingangskorb. rands liefert den Zufall je Ziehung (von außen, damit die
 * Funktion rein bleibt). Ziehungen für geschlossene Auslosungen oder schon geloste Mannschaften verfallen.
 */
export function applyDrawRequests(state: AppState, items: { kind: string }[], rands: number[]): AppState {
  const reqs = items.filter((i): i is DrawRequest => i.kind === 'draw').sort((a, b) => a.seq - b.seq);
  let s = state;
  let k = 0;
  reqs.forEach((req) => {
    const d = s.draw?.[req.tId];
    if (!d) return;
    const r = rands[k++] ?? cryptoRandom();
    const next = drawTeam(d, req.team, r, { at: req.at, by: 'handy', device: req.device });
    if (next) s = withDraw(s, req.tId, next);
  });
  return s;
}

/** Offene Auslosung, die zuletzt etwas getan hat (für das Vollbild); null, wenn keine offen ist. */
export function activeDraw(s: Pick<AppState, 'draw' | 'tournaments'>): { tId: string; draw: DrawState } | null {
  let best: { tId: string; draw: DrawState; at: number } | null = null;
  s.tournaments.forEach((t) => {
    const d = s.draw?.[t.id];
    if (!d || d.status !== 'open') return;
    const at = Math.max(d.openedAt, ...d.picks.map((p) => p.at));
    if (!best || at > best.at) best = { tId: t.id, draw: d, at };
  });
  const b = best as { tId: string; draw: DrawState; at: number } | null;
  return b ? { tId: b.tId, draw: b.draw } : null;
}

/** Kurzform der Gerätekennung für die Turnierleitung: „Handy 3F2A“. */
export const deviceLabel = (p: DrawPick): string => (p.by === 'leitung' ? 'Turnierleitung' : p.device ? `Handy ${p.device.slice(0, 4).toUpperCase()}` : 'Handy');

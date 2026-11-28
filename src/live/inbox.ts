/**
 * Rückkanal: Spielstände von Helfern am Feld und Stimmen aus der Abstimmung
 * in den Stand der Turnierleitung übernehmen.
 */
import type { AppState, RawResult, Vote } from '../engine/types';
import { planTournaments } from '../engine/plan';
import type { InboxItem } from './sync';

const MAX_VOTES = 3000;

/** Sportarten mit Torwart: nur dort gibt es die Wahl zum besten Torwart. */
export const hasKeeper = (sport: string): boolean => sport === 'handball' || sport === 'fussball';

/**
 * Wendet Einträge aus dem Eingangskorb an.
 * Spielstand mit final = true wird zum Ergebnis; sonst ist es der Zwischenstand eines laufenden
 * Spiels und ein früheres Ergebnis dieses Spiels wird zurückgenommen (der Helfer hat es wieder geöffnet).
 */
export function applyInbox(state: AppState, items: InboxItem[]): AppState {
  if (!items.length) return state;
  const matchIds = new Set<string>();
  planTournaments(state).forEach((tp) => tp.structure.matches.forEach((m) => matchIds.add(m.id)));
  const teams = new Map(state.tournaments.map((t) => [t.id, t.teams.length]));

  let results = state.results;
  let running = state.running ?? {};
  let votes = state.votes ?? [];
  let changed = false;

  items
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .forEach((item) => {
      if (item.kind === 'score') {
        if (!matchIds.has(item.matchId)) return;
        const raw: RawResult = item.raw.slice();
        results = { ...results };
        running = { ...running };
        if (item.final) {
          results[item.matchId] = raw;
          delete running[item.matchId];
        } else {
          running[item.matchId] = raw;
          delete results[item.matchId];
        }
        changed = true;
      } else {
        const v = item.vote;
        const n = teams.get(v.tId);
        if (n === undefined || v.team < 0 || v.team >= n) return;
        const vote: Vote = { id: v.id, tId: v.tId, cat: v.cat, team: v.team, no: v.no, at: v.at, ...(v.matchNr ? { matchNr: v.matchNr } : {}) };
        votes = [...votes.filter((x) => x.id !== vote.id), vote].slice(-MAX_VOTES);
        changed = true;
      }
    });

  return changed ? { ...state, results, running, votes } : state;
}

export interface VoteCount {
  team: number;
  no: number;
  count: number;
}

/** Auszählung für ein Turnier und eine Kategorie, meiste Stimmen zuerst. */
export function tallyVotes(votes: Vote[] | undefined, tId: string, cat: Vote['cat']): VoteCount[] {
  const map = new Map<string, VoteCount>();
  (votes ?? []).forEach((v) => {
    if (v.tId !== tId || v.cat !== cat) return;
    const k = `${v.team}:${v.no}`;
    const c = map.get(k) ?? { team: v.team, no: v.no, count: 0 };
    c.count += 1;
    map.set(k, c);
  });
  return [...map.values()].sort((a, b) => b.count - a.count || a.team - b.team || a.no - b.no);
}

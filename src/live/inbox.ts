/**
 * Rückkanal: Spielstände von Helfern am Feld und Stimmen aus der Abstimmung
 * in den Stand der Turnierleitung übernehmen.
 */
import type { AppState, RawResult, Vote } from '../engine/types';
import { planTournaments } from '../engine/plan';
import type { InboxItem } from './sync';
import { cardToken, sameToken } from './cardToken';

const MAX_VOTES = 3000;

/** Sportarten mit Torwart: nur dort gibt es die Wahl zum besten Torwart. */
export const hasKeeper = (sport: string): boolean => sport === 'handball' || sport === 'fussball';

/**
 * Wendet Einträge aus dem Eingangskorb an.
 * Spielstand mit final = true wird zum Ergebnis; sonst ist es der Zwischenstand eines laufenden
 * Spiels und ein früheres Ergebnis dieses Spiels wird zurückgenommen (der Helfer hat es wieder geöffnet).
 */
/**
 * `key`: Schreibschlüssel der Übertragung. Spielberichte von der Schiedsrichterkarte werden nur mit
 * passendem Kartenschlüssel übernommen; ohne `key` werden sie verworfen.
 */
export function applyInbox(state: AppState, items: InboxItem[], key?: string): AppState {
  if (!items.length) return state;
  const matchIds = new Set<string>();
  planTournaments(state).forEach((tp) => tp.structure.matches.forEach((m) => matchIds.add(m.id)));
  const teams = new Map(state.tournaments.map((t) => [t.id, t.teams.length]));

  let results = state.results;
  let running = state.running ?? {};
  let votes = state.votes ?? [];
  let fairness = state.fairness ?? {};
  let cardNotes = state.cardNotes ?? {};
  let fairPick = state.fairPick ?? {};
  let changed = false;

  items
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .forEach((item) => {
      if (item.kind === 'report') {
        if (!key || !matchIds.has(item.matchId) || !sameToken(item.token, cardToken(key, item.matchId))) return;
        if (item.raw && item.raw.some((v) => v !== null)) {
          results = { ...results, [item.matchId]: item.raw.slice() };
          if (item.matchId in running) {
            running = { ...running };
            delete running[item.matchId];
          }
        }
        const notes = item.fairness.slice(0, 2).map((v) => (typeof v === 'number' && v >= 1 && v <= 5 ? Math.round(v) : null));
        if (notes.some((v) => v !== null)) fairness = { ...fairness, [item.matchId]: notes };
        const note = item.note.trim().slice(0, 400);
        if (note) cardNotes = { ...cardNotes, [item.matchId]: note };
        else if (item.matchId in cardNotes) {
          cardNotes = { ...cardNotes };
          delete cardNotes[item.matchId];
        }
        // Fair-Play-Mannschaft: Der neue Bericht ersetzt den alten, auch wenn keine mehr gewählt ist
        if (item.fairPick === 0 || item.fairPick === 1) fairPick = { ...fairPick, [item.matchId]: item.fairPick };
        else if (item.matchId in fairPick) {
          fairPick = { ...fairPick };
          delete fairPick[item.matchId];
        }
        // Beste Spielerin / bester Spieler und Torwart zählen als Stimme der Schiedsrichterin oder des Schiedsrichters dieses Spiels
        const tId = item.matchId.slice(0, item.matchId.indexOf(':'));
        const n = teams.get(tId);
        (['player', 'keeper'] as const).forEach((cat) => {
          const p = item.best[cat];
          const id = `karte-m${item.matchNr}-${cat}`;
          // fehlt die Angabe im neuen Bericht, gilt die frühere Stimme dieser Karte nicht mehr
          if (!p || n === undefined || p.team < 0 || p.team >= n) {
            votes = votes.filter((x) => x.id !== id);
            return;
          }
          const vote: Vote = { id: `karte-m${item.matchNr}-${cat}`, tId, cat, team: p.team, no: p.no, matchNr: item.matchNr, at: item.at };
          votes = [...votes.filter((x) => x.id !== vote.id), vote].slice(-MAX_VOTES);
        });
        changed = true;
        return;
      }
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
      } else if (item.kind === 'vote') {
        const v = item.vote;
        const n = teams.get(v.tId);
        if (n === undefined || v.team < 0 || v.team >= n) return;
        const vote: Vote = { id: v.id, tId: v.tId, cat: v.cat, team: v.team, no: v.no, at: v.at, ...(v.matchNr ? { matchNr: v.matchNr } : {}) };
        votes = [...votes.filter((x) => x.id !== vote.id), vote].slice(-MAX_VOTES);
        changed = true;
      }
    });

  return changed ? { ...state, results, running, votes, fairness, cardNotes, fairPick } : state;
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

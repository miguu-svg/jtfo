/**
 * Spielmodus -> Turnierstruktur.
 *
 * Schulsportbroschüre 2026/27, Abschnitt 2 (S. 14): "In den Mannschaftsspielen wird ab sechs
 * Mannschaften in zwei Staffeln gespielt. Nach Beendigung der Vorrunde werden durch
 * Halbfinalspiele die Finalgegner ermittelt." Für Kreisfinals entscheiden die Koordinatorinnen
 * und Koordinatoren über den Modus (1.3.1) – deshalb sind alle Modi wählbar.
 */
import type { FormatId, MatchDef, PlaceDef, ResolvedFormatId, Structure } from './types';

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 12;

export const FORMAT_LABELS: Record<ResolvedFormatId, string> = {
  rr: 'Jeder gegen jeden',
  rr2: 'Jeder gegen jeden mit Rückrunde',
  groups_sf: 'Zwei Staffeln, Halbfinale, Finale',
  groups_cross: 'Zwei Staffeln, dann Platzierungsspiele',
};

export const FORMAT_HINTS: Record<ResolvedFormatId, string> = {
  rr: 'Eine Tabelle. Jede Mannschaft spielt einmal gegen jede andere.',
  rr2: 'Eine Tabelle mit Hin- und Rückspiel. Sinnvoll bei 2 bis 4 Mannschaften.',
  groups_sf: 'Vorrunde in zwei Staffeln. Im Halbfinale spielt der Erste der einen gegen den Zweiten der anderen Staffel, die Sieger im Finale.',
  groups_cross: 'Vorrunde in zwei Staffeln. Danach spielen die Ersten beider Staffeln um Platz 1, die Zweiten um Platz 3 und so weiter.',
};

export function availableFormats(n: number): ResolvedFormatId[] {
  const f: ResolvedFormatId[] = ['rr'];
  if (n <= 5) f.push('rr2');
  if (n >= 6) f.push('groups_sf', 'groups_cross');
  else if (n >= 4) f.push('groups_cross');
  return f;
}

/** Standard (auch laut JTFO-Broschüre): ab sechs Mannschaften zwei Staffeln mit Halbfinals. */
export function autoFormat(n: number): ResolvedFormatId {
  return n >= 6 ? 'groups_sf' : 'rr';
}

export function resolveFormat(n: number, format: FormatId): ResolvedFormatId {
  if (format === 'auto') return autoFormat(n);
  return availableFormats(n).includes(format) ? format : autoFormat(n);
}

/** Kreisverfahren: jede Runde spielt jedes Team höchstens einmal. */
export function roundRobin(teams: number[]): [number, number][][] {
  const list = teams.slice();
  if (list.length % 2 === 1) list.push(-1);
  const n = list.length;
  const rounds: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a === -1 || b === -1) continue;
      pairs.push((r + i) % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop() as number);
  }
  return rounds;
}

const LETTERS = 'ABCDEFGH';

function groupMatches(tId: string, g: number, teams: number[], label: string, legs: 1 | 2): MatchDef[] {
  const out: MatchDef[] = [];
  const rounds = roundRobin(teams);
  for (let leg = 0; leg < legs; leg++) {
    rounds.forEach((pairs, r) => {
      pairs.forEach(([x, y]) => {
        const a = leg === 0 ? x : y;
        const b = leg === 0 ? y : x;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        out.push({
          id: `${tId}:g${g}:${lo}-${hi}${leg === 1 ? ':r' : ''}`,
          tId,
          phase: 'group',
          group: g,
          round: leg * rounds.length + r,
          a,
          b,
          refA: null,
          refB: null,
          koId: null,
          label,
          deps: [],
          isFinal: false,
        });
      });
    });
  }
  return out;
}

function ko(tId: string, koId: string, label: string, refA: string, refB: string, round: number, deps: string[], isFinal = false): MatchDef {
  return { id: `${tId}:ko:${koId}`, tId, phase: 'ko', group: -1, round, a: null, b: null, refA, refB, koId, label, deps, isFinal };
}

export function buildStructure(tId: string, n: number, formatIn: FormatId, place3: boolean, placement: boolean): Structure {
  const format = resolveFormat(n, formatIn);
  const all = Array.from({ length: n }, (_, i) => i);

  if (format === 'rr' || format === 'rr2') {
    const matches = groupMatches(tId, 0, all, format === 'rr2' ? 'Hin- und Rückrunde' : 'Jeder gegen jeden', format === 'rr2' ? 2 : 1);
    const places: PlaceDef[] = all.map((_, i) => ({ place: i + 1, ref: `G0.${i + 1}` }));
    return { format, groups: [all], groupNames: ['Tabelle'], matches, places };
  }

  // Zwei Staffeln: abwechselnd nach Setzliste verteilen
  const groups: number[][] = [[], []];
  all.forEach((t, i) => groups[i % 2].push(t));
  const groupNames = groups.map((_, g) => `Staffel ${LETTERS[g]}`);
  const gm = groups.flatMap((teams, g) => groupMatches(tId, g, teams, groupNames[g], 1));
  const gIds = gm.map((m) => m.id);
  const kos: MatchDef[] = [];
  const places: PlaceDef[] = [];
  const minSize = Math.min(groups[0].length, groups[1].length);
  const maxSize = Math.max(groups[0].length, groups[1].length);
  const id = (k: string) => `${tId}:ko:${k}`;

  /** Plätze ab Rang r der Staffeln: mit Spiel oder geteilt. */
  const lowerPlaces = (fromRank: number) => {
    for (let r = fromRank; r <= maxSize; r++) {
      const place = 2 * r - 1;
      if (r > minSize) {
        // nur eine Staffel hat diesen Rang
        const g = groups[0].length >= r ? 0 : 1;
        places.push({ place, ref: `G${g}.${r}` });
      } else if (placement) {
        const k = `P${place}`;
        kos.push(ko(tId, k, `Spiel um Platz ${place}`, `G0.${r}`, `G1.${r}`, 0, gIds));
        places.push({ place, ref: `W:${k}` }, { place: place + 1, ref: `L:${k}` });
      } else {
        places.push({ place, ref: `G0.${r}` }, { place, ref: `G1.${r}` });
      }
    }
  };

  if (format === 'groups_sf') {
    kos.push(ko(tId, 'SF1', 'Halbfinale 1', 'G0.1', 'G1.2', 0, gIds));
    kos.push(ko(tId, 'SF2', 'Halbfinale 2', 'G1.1', 'G0.2', 0, gIds));
    const lower: PlaceDef[] = [];
    const before = places.length;
    lowerPlaces(3);
    lower.push(...places.splice(before));
    const sf = [id('SF1'), id('SF2')];
    if (place3) kos.push(ko(tId, 'P3', 'Spiel um Platz 3', 'L:SF1', 'L:SF2', 1, sf));
    const others = kos.filter((m) => m.koId !== 'SF1' && m.koId !== 'SF2').map((m) => m.id);
    kos.push(ko(tId, 'F', 'Finale', 'W:SF1', 'W:SF2', 2, [...sf, ...others], true));
    places.push({ place: 1, ref: 'W:F' }, { place: 2, ref: 'L:F' });
    if (place3) places.push({ place: 3, ref: 'W:P3' }, { place: 4, ref: 'L:P3' });
    else places.push({ place: 3, ref: 'L:SF1' }, { place: 3, ref: 'L:SF2' });
    places.push(...lower);
  } else {
    // groups_cross: Gleichplatzierte spielen direkt um die Plätze
    const before = places.length;
    lowerPlaces(3);
    const lower = places.splice(before);
    if (place3 && minSize >= 2) {
      kos.push(ko(tId, 'P3', 'Spiel um Platz 3', 'G0.2', 'G1.2', 0, gIds));
    }
    const others = kos.map((m) => m.id);
    kos.push(ko(tId, 'F', 'Finale', 'G0.1', 'G1.1', 1, [...gIds, ...others], true));
    places.push({ place: 1, ref: 'W:F' }, { place: 2, ref: 'L:F' });
    if (minSize >= 2) {
      if (place3) places.push({ place: 3, ref: 'W:P3' }, { place: 4, ref: 'L:P3' });
      else places.push({ place: 3, ref: 'G0.2' }, { place: 3, ref: 'G1.2' });
    }
    places.push(...lower);
  }

  // Finalrunde in Abhängigkeitsreihenfolge (Kern wertet der Reihe nach aus)
  kos.sort((x, y) => x.round - y.round);
  return { format, groups, groupNames, matches: [...gm, ...kos], places };
}

/** Anzahl Spiele eines Modus – für die Auswahl in der Oberfläche. */
export function countMatches(n: number, format: FormatId, place3: boolean, placement: boolean): number {
  return buildStructure('x', n, format, place3, placement).matches.length;
}

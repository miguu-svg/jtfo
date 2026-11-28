import { describe, expect, it } from 'vitest';
import { jtNorm, jtRank, jtResolve } from '../src/engine/core/standings-core.js';
import type { CoreScoring, PlayedMatch } from '../src/engine/core/standings-core';
import { buildStructure, countMatches, roundRobin } from '../src/engine/formats';
import { planTournament, resolvePlan, toCore } from '../src/engine/plan';
import { newTournament } from '../src/engine/presets';
import { coreScoring, resolveRules } from '../src/engine/rules';
import type { RawResult } from '../src/engine/types';

// Diese Tests prüfen die Wertung der Vorlage „Jugend trainiert“ (Broschüre Brandenburg 2026/27).
const sc = (sport: Parameters<typeof resolveRules>[0], cls = 'U14'): CoreScoring => coreScoring(resolveRules(sport, cls, {}, 'jtfo-bb-2026'));
const g = (a: number, b: number, x: number, y: number, s: CoreScoring): PlayedMatch => {
  const n = jtNorm(s, [x, y], false);
  if (!n) throw new Error('ungültiges Ergebnis');
  return { a, b, lv: n.lv, out: n.out };
};
const order = (rows: { t: number }[]) => rows.map((r) => r.t);

describe('Ergebnisprüfung', () => {
  it('Basketball kennt kein Unentschieden', () => {
    expect(jtNorm(sc('basketball'), [20, 20], false)).toBeNull();
    expect(jtNorm(sc('basketball'), [22, 20], false)?.out).toBe(1);
  });
  it('Handball: Unentschieden in der Vorrunde, Entscheid in der Finalrunde', () => {
    expect(jtNorm(sc('handball'), [8, 8], false)?.out).toBe(0);
    expect(jtNorm(sc('handball'), [8, 8], true)).toBeNull();
    expect(jtNorm(sc('handball'), [8, 8, 3, 4], true)?.out).toBe(-1);
  });
  it('Volleyball: zwei Gewinnsätze, Bälle werden gezählt', () => {
    const s = sc('volleyball');
    expect(jtNorm(s, [25, 20, 20, 25], false)).toBeNull();
    const n = jtNorm(s, [25, 20, 20, 25, 15, 12], false);
    expect(n?.lv).toEqual([[2, 1], [60, 57]]);
    expect(jtNorm(s, [25, 20, 25, 18, 15, 3], false)?.lv).toEqual([[2, 0], [50, 38]]);
  });
  it('Badminton: Begegnung über Spiele, Sätze, Spielpunkte', () => {
    const n = jtNorm(sc('badminton'), [5, 2, 11, 5, 230, 180], false);
    expect(n?.out).toBe(1);
    expect(n?.lv).toEqual([[5, 2], [11, 5], [230, 180]]);
  });
});

describe('Wertungsreihenfolge nach Broschüre', () => {
  it('Fußball 2.4.2: direkter Vergleich vor Tordifferenz', () => {
    const s = sc('fussball', 'U15');
    // 0 und 1 punktgleich; 1 hat die bessere Tordifferenz, 0 gewann aber das direkte Spiel
    const rows = jtRank(s, [0, 1, 2], [g(0, 1, 1, 0, s), g(1, 2, 6, 0, s), g(2, 0, 1, 0, s)], null);
    // alle drei mit 3 Punkten, direkter Vergleich = alle Spiele -> Tordifferenz entscheidet
    expect(order(rows)).toEqual([1, 0, 2]);
    const rows2 = jtRank(s, [0, 1, 2, 3], [g(0, 1, 1, 0, s), g(0, 2, 0, 1, s), g(1, 2, 5, 0, s), g(0, 3, 1, 0, s), g(1, 3, 1, 0, s), g(2, 3, 0, 3, s)], null);
    // 0: 6 Pkt, 1: 6 Pkt (0 gewinnt direkt), 2: 3 Pkt, 3: 3 Pkt (3 gewinnt direkt)
    expect(order(rows2)).toEqual([0, 1, 3, 2]);
    expect(rows2[0].dec).toBe(1);
  });

  it('Handball 2.8: Dreiervergleich über Tordifferenz der Beteiligten, nicht aller Spiele', () => {
    const s = sc('handball');
    const games = [
      g(0, 1, 10, 8, s), // 0 schlägt 1 (+2)
      g(1, 2, 10, 7, s), // 1 schlägt 2 (+3)
      g(2, 0, 10, 9, s), // 2 schlägt 0 (+1)
      g(0, 3, 20, 5, s), // hohe Siege gegen 3 verzerren die Gesamtdifferenz
      g(1, 3, 6, 5, s),
      g(2, 3, 30, 5, s),
    ];
    const rows = jtRank(s, [0, 1, 2, 3], games, null);
    // direkter Vergleich: 0: +2-1=+1, 1: -2+3=+1, 2: -3+1=-2 -> 2 ist Dritter trotz bester Gesamtdifferenz
    expect(rows[2].t).toBe(2);
    // 0 und 1: gleiche Differenz, mehr Tore im direkten Vergleich: 0 = 19, 1 = 18
    expect(order(rows)).toEqual([0, 1, 2, 3]);
  });

  it('Basketball § 42: weniger Spiele zählt vor dem direkten Vergleich', () => {
    const s = sc('basketball');
    // 0, 1 und 3 haben je 2 Punkte; 1 hat dafür zwei Spiele gebraucht
    const rows = jtRank(s, [0, 1, 2, 3], [g(0, 2, 30, 10, s), g(1, 2, 20, 18, s), g(1, 3, 10, 20, s)], null);
    expect(order(rows)).toEqual([0, 3, 1, 2]);
  });

  it('Volleyball 2.17: Sätze vor Bällen, Direktvergleich zuletzt', () => {
    const s = sc('volleyball');
    const v = (a: number, b: number, raw: RawResult): PlayedMatch => {
      const n = jtNorm(s, raw, false)!;
      return { a, b, lv: n.lv, out: n.out };
    };
    const rows = jtRank(s, [0, 1, 2], [v(0, 1, [25, 10, 25, 10]), v(1, 2, [25, 23, 23, 25, 15, 13]), v(2, 0, [25, 23, 25, 23])], null);
    // je ein Sieg: Satzdifferenz 0: +2-2=0, 1: -2+1=-1, 2: -1+2=+1
    expect(order(rows)).toEqual([2, 0, 1]);
  });

  it('Zweifelderball 2.18: erneuter direkter Vergleich nach gleicher Differenz', () => {
    const s = sc('zweifelderball');
    const rows = jtRank(s, [0, 1, 2], [g(0, 1, 4, 0, s), g(1, 2, 4, 0, s), g(2, 0, 4, 0, s)], null);
    expect(rows.every((r) => r.tied)).toBe(true);
    const drawn = jtRank(s, [0, 1, 2], [g(0, 1, 4, 0, s), g(1, 2, 4, 0, s), g(2, 0, 4, 0, s)], { 0: 2, 1: 1, 2: 3 });
    expect(order(drawn)).toEqual([1, 0, 2]);
    expect(drawn.some((r) => r.tied)).toBe(false);
  });

  it('Badminton 2.1: Begegnungen, dann Spiele, Sätze, Spielpunkte', () => {
    const s = sc('badminton');
    const b = (a: number, bb: number, raw: RawResult): PlayedMatch => {
      const n = jtNorm(s, raw, false)!;
      return { a, b: bb, lv: n.lv, out: n.out };
    };
    const rows = jtRank(s, [0, 1, 2], [b(0, 1, [4, 3, 9, 7, 200, 190]), b(1, 2, [4, 3, 9, 7, 200, 190]), b(2, 0, [4, 3, 9, 8, 200, 190])], null);
    // gleiche Begegnungen und Spiele; Satzdifferenz: 0: +2-1=+1, 1: -2+2=0, 2: -2+1=-1
    expect(order(rows)).toEqual([0, 1, 2]);
  });
});

describe('Spielmodi', () => {
  it('Kreisverfahren: jeder gegen jeden genau einmal', () => {
    for (let n = 2; n <= 12; n++) {
      const seen = new Set<string>();
      roundRobin(Array.from({ length: n }, (_, i) => i)).forEach((round) => {
        const inRound = new Set<number>();
        round.forEach(([a, b]) => {
          expect(inRound.has(a) || inRound.has(b)).toBe(false);
          inRound.add(a);
          inRound.add(b);
          seen.add([Math.min(a, b), Math.max(a, b)].join('-'));
        });
      });
      expect(seen.size).toBe((n * (n - 1)) / 2);
    }
  });

  it('ab sechs Mannschaften zwei Staffeln mit Halbfinals (Broschüre, Abschnitt 2)', () => {
    const s = buildStructure('t', 6, 'auto', true, false);
    expect(s.format).toBe('groups_sf');
    expect(s.groups).toEqual([[0, 2, 4], [1, 3, 5]]);
    expect(s.matches.filter((m) => m.phase === 'group')).toHaveLength(6);
    expect(s.matches.filter((m) => m.phase === 'ko').map((m) => m.koId)).toEqual(['SF1', 'SF2', 'P3', 'F']);
    expect(countMatches(3, 'auto', true, false)).toBe(3);
    expect(countMatches(5, 'auto', true, false)).toBe(10);
    expect(countMatches(7, 'auto', true, true)).toBe(9 + 5);
  });

  it('ganzes Turnier: Staffeln, Halbfinals, Endplatzierung', () => {
    const tp = planTournament(newTournament('handball', 'U14', 'm', 6), 0);
    const res: Record<string, RawResult> = {};
    const id = tp.cfg.id;
    // Staffel A: 0 > 2 > 4, Staffel B: 1 > 3 > 5
    res[`${id}:g0:0-2`] = [10, 5];
    res[`${id}:g0:0-4`] = [10, 5];
    res[`${id}:g0:2-4`] = [10, 5];
    res[`${id}:g1:1-3`] = [10, 5];
    res[`${id}:g1:1-5`] = [10, 5];
    res[`${id}:g1:3-5`] = [10, 5];
    // Heim/Gast in der Struktur beachten
    tp.structure.matches.filter((m) => m.phase === 'group').forEach((m) => {
      const lo = Math.min(m.a!, m.b!);
      res[m.id] = m.a === lo ? [10, 5] : [5, 10];
    });
    let r = resolvePlan(tp, res);
    expect(r.done).toEqual([true, true]);
    expect(r.ko.SF1).toMatchObject({ a: 0, b: 3 });
    expect(r.ko.SF2).toMatchObject({ a: 1, b: 2 });
    res[`${id}:ko:SF1`] = [12, 12, 4, 3];
    res[`${id}:ko:SF2`] = [9, 14];
    res[`${id}:ko:P3`] = [7, 6];
    res[`${id}:ko:F`] = [11, 13];
    r = resolvePlan(tp, res);
    const places = r.places.map((p) => `${p.p}:${p.t}`);
    expect(places).toEqual(['1:2', '2:0', '3:3', '4:1', '5:4', '5:5']);
    expect(jtResolve(toCore(tp), (k) => res[k], null).played).toBe(10);
  });
});

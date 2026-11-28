import { describe, expect, it } from 'vitest';
import { RULESETS, RULESET_ORDER, coreScoring, resolveRules, rulesFor, sportsOf } from '../src/engine/rules';
import { JTFO_BB_2026 } from '../src/engine/rules/jtfo';
import { PRESETS, defaultState, newTournament } from '../src/engine/presets';
import { smartCheck } from '../src/engine/smartcheck';
import { planTournaments } from '../src/engine/plan';
import { initialStore, migrateState, storeReducer } from '../src/state/store';
import { fromLiveState, isLiveState, toLiveState } from '../src/live/snapshot';
import type { AppState, SportId } from '../src/engine/types';

const SPORTS: SportId[] = ['badminton', 'basketball', 'handball', 'zweifelderball', 'fussball', 'volleyball'];

describe('Regelwerke', () => {
  it('kennt Standard und die Vorlage Jugend trainiert', () => {
    expect(RULESET_ORDER).toEqual(['standard', 'jtfo-bb-2026']);
    expect(RULESETS.standard.freeClasses).toBe(true);
    expect(RULESETS['jtfo-bb-2026'].freeClasses).toBe(false);
    expect(RULESETS.standard.document).toBeFalsy();
    expect(RULESETS['jtfo-bb-2026'].document?.title).toMatch(/Schulsport/);
  });

  it('löst im Standard freie Klassen ohne Broschürenbezug auf', () => {
    SPORTS.forEach((sport) => {
      const r = resolveRules(sport, 'Firmenteams');
      expect(r.ruleset.id).toBe('standard');
      expect(r.cls).toBeNull();
      Object.values(r.meta).forEach((m) => {
        expect(m.source).toBe('standard');
        expect(m.ref ?? '').toBe('');
      });
      [...r.sport.notes, r.sport.manualLabel, ...Object.values(r.sport.tbLabels)].forEach((t) => expect(t).not.toMatch(/Broschüre|Schulsport/));
    });
    expect(sportsOf('standard').fussball.defaults.ptsWin).toBe(3);
    // freie Klassen werden nicht als „nicht ausgeschrieben“ angemahnt
    const st = defaultState();
    st.tournaments[0].classId = 'Firmenteams';
    expect(smartCheck(st).findings.some((f) => f.id.startsWith('class:'))).toBe(false);
  });

  it('lässt die Werte der Vorlage Jugend trainiert unverändert', () => {
    // Jede Klasse jeder Sportart: Werte und Herkunft kommen eins zu eins aus dem JTFO-Modul.
    SPORTS.forEach((sport) => {
      const mod = JTFO_BB_2026.sports[sport];
      mod.classes.forEach((cls) => {
        const r = resolveRules(sport, cls.id, {}, 'jtfo-bb-2026');
        expect(r.cls?.id).toBe(cls.id);
        expect(r.params).toEqual({ ...mod.defaults, ...(cls.overrides ?? {}) });
        expect(r.ruleset.id).toBe('jtfo-bb-2026');
      });
    });
    expect(coreScoring(resolveRules('fussball', 'U13', {}, 'jtfo-bb-2026')).tb[0]).toBe('pts');
    // Fundstellen bleiben erhalten
    expect(resolveRules('handball', 'U14', {}, 'jtfo-bb-2026').meta.periodMin.source).toBe('broschuere');
  });

  it('nimmt neue Turniere ins Standard-Regelwerk, Vorlagen-Beispiele in die Vorlage', () => {
    expect(newTournament('fussball', 'Herren', 'open', 6).ruleset).toBe('standard');
    expect(defaultState().tournaments.every((t) => t.ruleset === 'standard')).toBe(true);
    PRESETS.forEach((p) => {
      const st = p.build();
      const want = p.group === 'Beispiele' ? 'standard' : 'jtfo-bb-2026';
      st.tournaments.forEach((t) => expect(rulesFor(t).ruleset.id, p.id).toBe(want));
      expect(planTournaments(st).every((tp) => tp.structure.matches.length > 0), p.id).toBe(true);
    });
  });
});

describe('Ältere Stände', () => {
  const old = (): AppState => {
    const st = (PRESETS.find((p) => p.id === 'basket2') ?? PRESETS[0]).build();
    // so sahen Stände vor den Regelwerken aus
    st.tournaments.forEach((t) => delete (t as { ruleset?: unknown }).ruleset);
    return st;
  };

  it('gelten beim Laden als Jugend-trainiert-Stände', () => {
    const st = migrateState(old());
    expect(st.tournaments.every((t) => t.ruleset === 'jtfo-bb-2026')).toBe(true);
    expect(rulesFor(st.tournaments[0]).cls?.id).toBe(st.tournaments[0].classId);
  });

  it('kommen auch als Live-Stand ohne Regelwerk korrekt an', () => {
    const live = toLiveState(old());
    live.tournaments.forEach((t) => delete (t as { ruleset?: unknown }).ruleset);
    expect(isLiveState(live)).toBe(true);
    expect(fromLiveState(live).tournaments.every((t) => t.ruleset === 'jtfo-bb-2026')).toBe(true);
  });

  it('übertragen das Regelwerk im Live-Stand und weisen unbekannte ab', () => {
    const st = defaultState();
    const live = toLiveState(st);
    expect(live.tournaments[0].ruleset).toBe('standard');
    expect(fromLiveState(live).tournaments[0].ruleset).toBe('standard');
    const bad = JSON.parse(JSON.stringify(live));
    bad.tournaments[0].ruleset = 'erfunden';
    expect(isLiveState(bad)).toBe(false);
  });
});

describe('Wechsel des Regelwerks', () => {
  it('verwirft eigene Werte, behält Ergebnisse (gleiche Zählweise) und lässt sich zurücknehmen', () => {
    const st = defaultState();
    const t = st.tournaments[0];
    const matchId = planTournaments(st)[0].structure.matches[0].id;
    let s = initialStore(st);
    s = storeReducer(s, { action: { type: 'override', id: t.id, key: 'ptsWin', value: 2 }, at: 1000 });
    s = storeReducer(s, { action: { type: 'result', matchId, index: 0, value: 3 }, at: 10_000 });
    s = storeReducer(s, { action: { type: 'tournament', id: t.id, patch: { ruleset: 'jtfo-bb-2026' } }, at: 20_000 });
    const after = s.present.tournaments[0];
    expect(after.ruleset).toBe('jtfo-bb-2026');
    expect(after.overrides).toEqual({});
    expect(s.present.results[matchId]?.[0]).toBe(3);
    s = storeReducer(s, { action: { type: 'undo' }, at: 30_000 });
    expect(s.present.tournaments[0].ruleset).toBe('standard');
    expect(s.present.tournaments[0].overrides).toEqual({ ptsWin: 2 });
    expect(s.present.results[matchId]?.[0]).toBe(3);
  });
});

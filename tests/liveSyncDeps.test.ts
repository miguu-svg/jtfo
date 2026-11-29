/**
 * Jedes Feld des Live-Stands muss das Senden auslösen. Fehlt eines in der Abhängigkeitsliste von
 * LiveSync, erreicht die Änderung Handys und Vollbild erst mit dem Lebenszeichen nach zwei Minuten.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('LiveSync sendet bei jeder Änderung am Live-Stand', () => {
  it('alle Felder von LiveState stehen in der Abhängigkeitsliste', () => {
    const snap = read('../src/live/snapshot.ts');
    const body = snap.slice(snap.indexOf('export interface LiveState'), snap.indexOf('\n}\n', snap.indexOf('export interface LiveState')));
    const keys = [...body.matchAll(/^\s{2}([a-zA-Z]+)\??:/gm)].map((m) => m[1]).filter((k) => k !== 'v');
    expect(keys).toEqual(expect.arrayContaining(['venue', 'results', 'notes', 'schedEdits', 'draw']));

    const panel = read('../src/live/LivePanel.tsx');
    const at = panel.indexOf('sendLive(state)');
    const deps = panel.slice(at, panel.indexOf(']);', at));
    keys.forEach((k) => expect(deps, `state.${k} fehlt in den Abhängigkeiten von LiveSync`).toContain(`state.${k}`));
  });
});

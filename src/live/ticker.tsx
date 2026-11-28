/**
 * Live-Ticker: Bausteine für Ansichten, die einen Stand laufend zeigen (Handy, Vollbild).
 * Ziffern klappen bei einer Änderung um, Tabellen rechnen laufende Spiele mit ein und
 * Zeilen gleiten an ihren neuen Platz.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { AppState, RawResult, TournamentPlan } from '../engine/types';
import { jtNorm } from '../engine/core/standings-core.js';
import { coreScoring } from '../engine/rules';
import type { PlanRow } from '../engine/view';
import { reducedMotion } from '../ui/uiState';
import './ticker.css';

/** Eine Ziffer, die umklappt, wenn sie sich ändert. */
function FlipChar({ ch }: { ch: string }) {
  const [cur, setCur] = useState(ch);
  const [old, setOld] = useState<string | null>(null);
  if (ch !== cur) {
    // abgeleiteter Zustand: die alte Ziffer bleibt für die Dauer des Umklappens stehen
    setOld(cur);
    setCur(ch);
  }
  useEffect(() => {
    if (old === null) return;
    const id = window.setTimeout(() => setOld(null), 620);
    return () => window.clearTimeout(id);
  }, [old, cur]);
  return (
    <span className="flipc">
      <span key={cur} className={old !== null ? 'flipc-in' : undefined}>
        {cur}
      </span>
      {old !== null && (
        <span key={`alt-${old}`} className="flipc-out" aria-hidden="true">
          {old}
        </span>
      )}
    </span>
  );
}

/** Spielstand wie "12:9": Jede Ziffer klappt einzeln um, der Doppelpunkt steht. */
export function FlipScore({ text }: { text: string }) {
  const [a, b] = text.split(':');
  if (b === undefined || !/^\d+$/.test(a) || !/^\d+$/.test(b)) return <>{text}</>;
  // von rechts ausrichten, damit beim Sprung von 9 auf 10 die Einer an ihrer Stelle bleiben
  const digits = (s: string, side: string) => [...s].map((ch, i) => <FlipChar key={`${side}${s.length - i}`} ch={ch} />);
  return (
    <span aria-label={text} role="img">
      <span aria-hidden="true">
        {digits(a, 'a')}:{digits(b, 'b')}
      </span>
    </span>
  );
}

/** Ergebnisse plus gültige Zwischenstände laufender Gruppenspiele: Grundlage der Live-Tabelle. */
export function liveResults(state: AppState, plans: TournamentPlan[]): { results: Record<string, RawResult>; liveIds: Set<string> } {
  const results: Record<string, RawResult> = { ...state.results };
  const liveIds = new Set<string>();
  const running = state.running ?? {};
  plans.forEach((tp) =>
    tp.structure.matches.forEach((m) => {
      const raw = running[m.id];
      if (!raw || m.phase === 'ko') return;
      if (jtNorm(coreScoring(tp.rules), state.results[m.id], false)) return; // Endstand geht vor
      if (!jtNorm(coreScoring(tp.rules), raw, false)) return; // z. B. Gleichstand ohne Unentschieden: zählt noch nicht
      results[m.id] = raw;
      liveIds.add(m.id);
    }),
  );
  return { results, liveIds };
}

/** Was gerade gefallen ist: Spiel -> Seite, die getroffen hat. */
export type Flashes = Map<string, 'a' | 'b'>;
export const FlashContext = createContext<Flashes>(new Map());
export const useFlashes = () => useContext(FlashContext);

const firstPair = (raw: RawResult | undefined): [number, number] | null => (raw && (raw[0] != null || raw[1] != null) ? [raw[0] ?? 0, raw[1] ?? 0] : null);

/**
 * Vergleicht den Stand mit dem vorigen und merkt sich für einige Sekunden, wo ein Tor, Korb oder
 * Punkt gefallen ist. Der erste Stand nach dem Laden löst nichts aus. `announce` liefert den Text für Screenreader.
 */
export function useScoreChanges(state: AppState, rows: PlanRow[], holdMs = 7000): { flashes: Flashes; announce: string } {
  const prev = useRef<Map<string, [number, number]> | null>(null);
  const [flashes, setFlashes] = useState<Flashes>(new Map());
  const [announce, setAnnounce] = useState('');
  const timers = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const now = new Map<string, [number, number]>();
    rows.forEach((r) => {
      const p = firstPair(state.results[r.m.id]) ?? firstPair(state.running?.[r.m.id]);
      if (p) now.set(r.m.id, p);
    });
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    const hits: [string, 'a' | 'b', string][] = [];
    rows.forEach((r) => {
      const n = now.get(r.m.id);
      if (!n) return;
      const o = before.get(r.m.id) ?? [0, 0];
      // nur einzelne Treffer feiern; ein nachgetragenes Endergebnis ist kein Tor
      const da = n[0] - o[0];
      const db = n[1] - o[1];
      if (da + db !== 1 || da < 0 || db < 0) return;
      hits.push([r.m.id, da === 1 ? 'a' : 'b', `${r.pair.a} gegen ${r.pair.b}: ${n[0]}:${n[1]}`]);
    });
    if (!hits.length) return;
    setFlashes((f) => {
      const next = new Map(f);
      hits.forEach(([id, side]) => next.set(id, side));
      return next;
    });
    setAnnounce(hits.map((h) => h[2]).join('. '));
    hits.forEach(([id]) => {
      window.clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        window.setTimeout(() => {
          setFlashes((f) => {
            const next = new Map(f);
            next.delete(id);
            return next;
          });
        }, holdMs),
      );
    });
  }, [state.results, state.running, rows, holdMs]);

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((id) => window.clearTimeout(id));
  }, []);

  return { flashes, announce };
}

/** Wort für den Treffer je Sportart. */
export function hitWord(sport: string): string {
  return sport === 'handball' || sport === 'fussball' ? 'Tor' : sport === 'basketball' ? 'Korb' : 'Punkt';
}

/**
 * Lässt die Kinder eines Elements (Tabellenzeilen mit data-key) an ihren neuen Platz gleiten,
 * wenn sich die Reihenfolge ändert. `order` ist die aktuelle Reihenfolge als Text.
 */
export function useRowGlide(ref: RefObject<HTMLElement | null>, order: string) {
  const tops = useRef<Map<string, number>>(new Map());
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const next = new Map<string, number>();
    const kids = Array.from(el.children) as HTMLElement[];
    kids.forEach((k) => {
      k.classList.remove('row-move');
      k.style.transform = '';
    });
    kids.forEach((k) => {
      const key = k.dataset.key;
      if (key) next.set(key, k.getBoundingClientRect().top - el.getBoundingClientRect().top);
    });
    const before = tops.current;
    tops.current = next;
    if (!before.size || reducedMotion()) return;
    kids.forEach((k) => {
      const key = k.dataset.key;
      if (!key) return;
      const delta = (before.get(key) ?? next.get(key) ?? 0) - (next.get(key) ?? 0);
      if (!delta) return;
      k.style.transform = `translateY(${delta}px)`;
      // erst versetzt zeichnen, dann zum Platz gleiten
      void k.offsetHeight;
      k.classList.add('row-move');
      k.style.transform = '';
    });
  }, [ref, order]);
}

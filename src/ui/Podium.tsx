/**
 * Siegerpodest: erscheint, sobald Platz 1 feststeht. Reihenfolge im Bild 2 – 1 – 3,
 * für Screenreader 1, 2, 3. Wird ein Turnier vollständig entschieden, gibt es einmal Konfetti.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { Icon, tColor } from './kit';
import { confetti } from './fx';
import { teamName, type Resolved } from '../engine/plan';
import type { TournamentPlan } from '../engine/types';

const KEYFRAMES = `
@keyframes jt-podium-grow { from { transform: scaleY(0); } }
@keyframes jt-podium-name { from { opacity: 0; transform: translateY(10px); } }
`;

/** Mehrere Turniere, die im selben Moment fertig werden, lösen nur einen Konfettiwurf aus. */
let lastBurst = 0;

/**
 * Turniere, deren Entscheidung schon gefeiert wurde. Eine Korrektur am Endspiel feiert nicht noch einmal;
 * erst wenn alle Ergebnisse eines Turniers gelöscht sind, zählt die nächste Entscheidung wieder neu.
 */
const celebrated = new Set<string>();

interface Step {
  place: 1 | 2 | 3;
  names: string[];
  /** Platz ist im Modus vorgesehen, steht aber noch nicht fest. */
  open: boolean;
}

const HEIGHT: Record<number, number> = { 1: 112, 2: 82, 3: 60 };
const ORDER: Record<number, number> = { 2: 1, 1: 2, 3: 3 };
const DELAY: Record<number, number> = { 2: 0, 1: 110, 3: 220 };

export function Podium({ tp, res }: { tp: TournamentPlan; res: Resolved }) {
  const root = useRef<HTMLDivElement>(null);
  const decided = res.places.length > 0 && res.places.every((p) => p.t >= 0);
  const id = tp.cfg.id;
  const empty = res.played === 0;
  const mounted = useRef(false);

  useEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    if (empty) {
      celebrated.delete(id);
      return;
    }
    if (!decided || celebrated.has(id)) return;
    celebrated.add(id);
    // Stand das Ergebnis beim Öffnen der Seite schon fest, gibt es nichts zu feiern.
    if (first) return;
    const now = Date.now();
    if (now - lastBurst < 1500) return;
    lastBurst = now;
    confetti(root.current);
  }, [decided, empty, id]);

  const at = (place: number) => res.places.filter((p) => p.p === place);
  const first = at(1).filter((p) => p.t >= 0);
  if (first.length === 0) return null;

  const steps: Step[] = ([1, 2, 3] as const)
    .map((place) => {
      const all = at(place);
      const known = all.filter((p) => p.t >= 0).map((p) => teamName(tp, p.t));
      return { place, names: known, open: all.length > known.length };
    })
    .filter((s) => s.names.length > 0 || s.open);

  const label = `Siegerpodest ${tp.label}: ${steps
    .filter((s) => s.names.length)
    .map((s) => `Platz ${s.place} ${s.names.join(' und ')}`)
    .join(', ')}`;

  return (
    <div ref={root} className="min-w-0">
      <style>{KEYFRAMES}</style>
      <ol className="mx-auto grid max-w-[34rem] items-end gap-2 sm:gap-3" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label={label}>
        {steps.map((s) => {
          const gold = s.place === 1;
          const names = s.names.length ? s.names : ['offen'];
          return (
            <li key={s.place} className="flex min-w-0 flex-col items-stretch" style={{ order: ORDER[s.place] }}>
              <div className="flex min-h-[3.5rem] flex-col items-center justify-end px-1 pb-2 text-center" style={{ animation: `jt-podium-name var(--dur-3) var(--ease) ${DELAY[s.place] + 260}ms both` }}>
                {gold && (
                  <span className="mb-1 inline-flex" style={{ color: 'var(--accent-ink)' }}>
                    <Icon name="trophy" size={22} />
                  </span>
                )}
                {names.map((n, i) => (
                  <span
                    key={i}
                    lang="de"
                    className="block max-w-full font-semibold leading-tight hyphens-auto sm:hyphens-none"
                    style={{ fontSize: gold ? 'clamp(0.8125rem, 3.5vw, 1.0625rem)' : 'clamp(0.78rem, 3.3vw, 0.9375rem)', color: s.names.length ? 'var(--ink)' : 'var(--ink-3)', overflowWrap: 'break-word', textWrap: 'balance', marginTop: i ? 4 : 0 } as CSSProperties}
                  >
                    {n}
                  </span>
                ))}
              </div>
              <div
                className="relative flex items-start justify-center overflow-hidden"
                style={{
                  height: HEIGHT[s.place],
                  borderRadius: 'var(--r-2) var(--r-2) 4px 4px',
                  background: gold ? 'var(--accent)' : s.place === 2 ? 'var(--surface-3)' : 'var(--surface-2)',
                  border: gold ? '1px solid transparent' : '1px solid var(--line)',
                  boxShadow: gold ? 'inset 0 1px 0 rgba(255, 255, 255, 0.6), 0 14px 30px -14px color-mix(in srgb, var(--accent) 80%, transparent)' : 'var(--e1)',
                  transformOrigin: '50% 100%',
                  animation: `jt-podium-grow 700ms var(--spring-soft) ${DELAY[s.place]}ms both`,
                }}
              >
                {/* Farbmarke des Turniers am Fuß der Stufe */}
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1" style={{ background: tColor(tp.index), opacity: gold ? 0 : 0.9 }} />
                <span className="display num pt-2" style={{ fontSize: gold ? '3.25rem' : s.place === 2 ? '2.5rem' : '2rem', color: gold ? 'var(--on-accent)' : 'var(--ink-2)' }}>
                  {s.place}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

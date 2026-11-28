/**
 * Einführung als Slides: fünf ruhige Bilder aus echten Bausteinen der App.
 * Sie läuft auf Wunsch von selbst ab, lässt sich blättern, wischen und jederzeit überspringen.
 * Alle Zahlen stammen aus den mitgelieferten Beispielen, nichts ist erfunden.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, tColor } from './kit';
import { OriginChip } from './OriginChip';
import { CheckDraw, ProgressRing, SpotCard } from './fx';
import { Court, CourtGlyph } from './Courts';
import { notify, reducedMotion } from './uiState';
import { PRESETS, type Preset } from '../engine/presets';
import { dayFrame, scheduleState } from '../engine/scheduler';
import { smartCheck } from '../engine/smartcheck';
import { simulateResults } from '../engine/simulate';
import { resolvePlan, teamName } from '../engine/plan';
import { planRows, shortTeam } from '../engine/view';
import { SPORTS, resolveRules } from '../engine/rules';
import { fmtTime } from '../engine/time';
import type { ParamMeta, SportId, TournamentPlan } from '../engine/types';

const COUNT = 5;
const SWIPE = 48;

/* ------------------------------------------------------------------ */
/* Beispiele: Eckdaten für Karten und Menü                             */
/* ------------------------------------------------------------------ */

export interface PresetFact {
  p: Preset;
  plans: TournamentPlan[];
  sports: SportId[];
  games: number;
  courts: number;
  fits: boolean;
  end: number;
}

let factCache: PresetFact[] | null = null;

/** Eckdaten aller Beispiele und Vorlagen (einmal berechnet): Felder, Spiele, Ende. */
export function presetFacts(): PresetFact[] {
  if (!factCache) {
    factCache = PRESETS.map((p) => {
      const st = p.build();
      const { plans, schedule } = scheduleState(st);
      return { p, plans, sports: Array.from(new Set(plans.map((tp) => tp.cfg.sport))), games: schedule.items.length, courts: st.venue.courts, fits: schedule.overrun <= 0, end: schedule.endOfPlay };
    });
  }
  return factCache;
}

export const fieldsLabel = (n: number) => (n === 1 ? '1 Feld' : `${n} Felder`);

/* ------------------------------------------------------------------ */
/* Daten der Illustrationen: aus den Beispielen gerechnet              */
/* ------------------------------------------------------------------ */

/** 48 -> "0:48" */
const clock = (min: number) => `${Math.floor(Math.round(min) / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`;

function useDemo() {
  return useMemo(() => {
    // Slide 2: Handball nach dem allgemeinen Regelwerk, Werte und Herkunft aus dem Regelmodul
    const rules = resolveRules('handball', 'Herren');
    const rp = rules.params;
    const ruleRows: { label: string; value: string; meta: ParamMeta }[] = [
      { label: 'Spielzeit Vorrunde', value: `${rp.periods} x ${rp.periodMin} min`, meta: rules.meta.periodMin },
      { label: 'Halbzeitpause', value: `${rp.breakMin} min`, meta: rules.meta.breakMin },
      { label: 'Mindestpause je Team', value: `${rp.minRestMin} min`, meta: rules.meta.minRestMin },
    ];

    // Slide 3: Handball auf einem Feld – der Tag ist zu kurz
    const tightState = (PRESETS.find((p) => p.id === 'handball1') ?? PRESETS[0]).build();
    const tight = scheduleState(tightState);
    const frame = dayFrame(tightState.venue);
    const report = smartCheck(tightState);
    const fix = report.suggestions.find((s) => s.fits && !s.deviates) ?? report.suggestions.find((s) => s.fits) ?? report.suggestions[0] ?? null;
    const t0 = frame.firstStart;
    const t1 = Math.max(tight.schedule.endOfPlay, frame.latestEnd) + 6;
    const indexOf = new Map(tight.plans.map((tp) => [tp.cfg.id, tp.index]));
    const blocks = tight.schedule.items
      .slice()
      .sort((a, b) => a.start - b.start)
      .map((it) => ({ id: it.matchId, left: ((it.start - t0) / (t1 - t0)) * 100, width: ((it.end - it.start) / (t1 - t0)) * 100, index: indexOf.get(it.tId) ?? 0, late: it.end > frame.latestEnd }));

    // Slide 4: Firmenturnier (Fußball, Staffeln zu drei) mit Ergebnissen
    const playState = (PRESETS.find((p) => p.id === 'firmen') ?? PRESETS[0]).build();
    const play = scheduleState(playState);
    const results = simulateResults(playState, 7);
    const tp = play.plans[0];
    const res = resolvePlan(tp, results, null);
    const first = planRows(playState.venue, play.plans, play.schedule).find((r) => r.tp.index === 0 && r.m.phase === 'group');
    const raw = first ? results[first.m.id] ?? [] : [];

    return {
      ruleRows,
      ruleSource: `${rules.sport.name}, ${rules.ruleset.name}`,
      tight: { games: tight.schedule.items.length, end: tight.schedule.endOfPlay, latest: frame.latestEnd, overrun: tight.schedule.overrun, blocks, mark: ((frame.latestEnd - t0) / (t1 - t0)) * 100, fix, title: tightState.venue.title },
      play: {
        tp,
        a: first?.pair.a ?? '',
        b: first?.pair.b ?? '',
        sa: (raw[0] ?? 0) as number,
        sb: (raw[1] ?? 0) as number,
        table: res.tables[0] ?? [],
        group: tp.structure.groupNames[0] ?? 'Tabelle',
        played: res.played,
        total: res.total,
        unit: tp.rules.sport.levels[0].name,
      },
    };
  }, []);
}

/* ------------------------------------------------------------------ */
/* Illustrationen                                                      */
/* ------------------------------------------------------------------ */

const frameStyle: CSSProperties = { background: 'var(--surface-2)', boxShadow: 'inset 0 0 0 1px var(--line)' };
const courtStyle: CSSProperties = { background: 'var(--court)', boxShadow: 'inset 0 0 0 1px var(--line), inset 0 2px 10px rgba(10, 15, 26, 0.1)' };
const stagger = (i: number) => ({ '--i': i }) as CSSProperties;

/** Slide 1: die Halle von oben, drei Felder, vier Leibchen. */
function ArtHall({ on }: { on: boolean }) {
  const courts: { sport: SportId; classId: string; bibs: number[] }[] = [
    { sport: 'basketball', classId: 'U15', bibs: [0, 3] },
    { sport: 'volleyball', classId: 'U18', bibs: [1] },
    { sport: 'badminton', classId: 'U14', bibs: [2] },
  ];
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {courts.map((c, i) => (
        <div key={c.sport} className={`min-w-0 ${on ? 'rise' : ''}`} style={stagger(i)}>
          <div className="relative overflow-hidden rounded-[12px]" style={{ ...courtStyle, aspectRatio: '3 / 4' }}>
            <div className="absolute inset-[8%] flex items-center justify-center">
              <Court sport={c.sport} classId={c.classId} vertical surface="none" className="max-h-full max-w-full" title={`Feld ${i + 1}: ${SPORTS[c.sport].name}`} />
            </div>
            <div className="absolute bottom-1.5 left-1.5 flex gap-0.5">
              {c.bibs.map((b) => (
                <Bib key={b} index={b} size={22} label={`Turnier ${b + 1}`} />
              ))}
            </div>
          </div>
          <p className="mt-1.5 truncate text-center text-[0.8125rem] font-medium text-ink-2">
            Feld {i + 1}
            <span className="hidden text-ink-3 sm:inline">, {SPORTS[c.sport].name}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

/** Slide 2: Spielfeld mit Maßen, daneben Regelwerte mit ihrer Herkunft. */
function ArtRules({ on, rows, source }: { on: boolean; rows: { label: string; value: string; meta: ParamMeta }[]; source: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] sm:items-center">
      <div className={`hidden rounded-[14px] p-3 sm:block ${on ? 'rise' : ''}`} style={{ ...courtStyle, ...stagger(0) }}>
        <Court sport="handball" classId="U14" gender="m" surface="none" players dims className="mx-auto block" />
      </div>
      <div className="min-w-0">
        <ul className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={r.label} className={`flex items-center justify-between gap-3 rounded-[12px] bg-surface px-3 py-2 ${on ? 'rise' : ''}`} style={{ boxShadow: 'var(--e1)', ...stagger(i + 1) }}>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{r.label}</span>
                <span className="mt-0.5 block">
                  <OriginChip meta={r.meta} />
                </span>
              </span>
              <span className="display num shrink-0 text-[1.35rem]">{r.value}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 hidden text-[0.8125rem] text-ink-3 sm:block">Beispiel: {source}</p>
      </div>
    </div>
  );
}

/** Slide 3: Anzeigetafel, Mini-Zeitstrahl und ein durchgerechneter Vorschlag. */
function ArtCheck({ on, d }: { on: boolean; d: ReturnType<typeof useDemo>['tight'] }) {
  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      <div className={`board grid grid-cols-3 ${on ? 'rise' : ''}`} style={stagger(0)} role="img" aria-label={`Beispiel: ${d.games} Spiele, Abpfiff ${fmtTime(d.end)} Uhr, es fehlen ${d.overrun} Minuten`}>
        {[
          { label: 'Spiele', value: String(d.games), bad: false },
          { label: 'Abpfiff', value: fmtTime(d.end), bad: true },
          { label: 'Fehlt', value: clock(d.overrun), bad: true },
        ].map((c) => (
          <div key={c.label} className="board-cell min-w-0 px-3 py-2 sm:px-4 sm:py-3" aria-hidden="true">
            <div className="board-label text-[0.75rem] font-semibold">{c.label}</div>
            <div className="board-digit display num mt-0.5 text-[1.6rem] sm:text-[2.2rem]" data-tone={c.bad ? 'bad' : undefined}>
              {c.value}
            </div>
          </div>
        ))}
      </div>

      <div className={on ? 'rise' : ''} style={stagger(1)} aria-hidden="true">
        <div className="relative h-8 overflow-hidden rounded-[10px] sm:h-10" style={courtStyle}>
          {d.blocks.map((b) => (
            <span key={b.id} className="absolute inset-y-[5px] rounded-[4px]" style={{ left: `${b.left}%`, width: `calc(${b.width}% - 2px)`, background: tColor(b.index), outline: b.late ? '2px dashed var(--bad)' : undefined, outlineOffset: b.late ? 1 : undefined }} />
          ))}
          <span className="absolute inset-y-0" style={{ left: `${d.mark}%`, borderLeft: '2.5px solid var(--accent-ink)' }} />
        </div>
        <div className="num relative mt-1 hidden h-4 text-[0.75rem] font-semibold text-ink-2 sm:block">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${d.mark}%` }}>
            Schluss {fmtTime(d.latest)}
          </span>
        </div>
      </div>

      {d.fix && (
        <div className={`flex items-center justify-between gap-3 rounded-[12px] bg-surface px-3 py-2 ${on ? 'rise' : ''}`} style={{ boxShadow: 'var(--e1)', ...stagger(2) }}>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{d.fix.title}</span>
            <span className="num block text-sm font-semibold leading-snug" style={{ color: 'var(--ok)' }}>
              {d.fix.effect}
            </span>
          </span>
          <span className={`chip hidden shrink-0 sm:inline-flex ${d.fix.deviates ? 'chip-check' : 'chip-src'}`}>{d.fix.deviates ? 'ändert einen Regelwert' : 'ohne Regeländerung'}</span>
        </div>
      )}
    </div>
  );
}

/** Am Handy das gängige Schulkürzel, sonst der volle Name. */
function Team({ name }: { name: string }) {
  return (
    <>
      <span className="sm:hidden">{shortTeam(name)}</span>
      <span className="max-sm:hidden">{name}</span>
    </>
  );
}

/** Slide 4: ein Ergebnis, die Tabelle dazu, der Fortschritt. */
function ArtResults({ on, d }: { on: boolean; d: ReturnType<typeof useDemo>['play'] }) {
  const aWins = d.sa > d.sb;
  const cell: CSSProperties = { padding: '5px 8px' };
  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      <div className={`flex items-center justify-between gap-3 rounded-[14px] bg-surface p-2.5 sm:p-3 ${on ? 'rise' : ''}`} style={{ boxShadow: 'var(--e1)', ...stagger(0) }}>
        <span className="flex min-w-0 items-center gap-2.5">
          <Bib index={d.tp.index} size={30} label={d.tp.label} />
          <span className="min-w-0 text-sm leading-snug">
            <span className={`block truncate ${aWins ? 'font-semibold' : 'text-ink-2'}`}>
              <Team name={d.a} />
            </span>
            <span className={`block truncate ${aWins ? 'text-ink-2' : 'font-semibold'}`}>
              <Team name={d.b} />
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5" role="img" aria-label={`Ergebnis ${d.sa} zu ${d.sb}, gewertet`}>
          <span className="score score-sm inline-flex items-center justify-center" aria-hidden="true">
            {d.sa}
          </span>
          <span className="display text-xl text-ink-3" aria-hidden="true">
            :
          </span>
          <span className="score score-sm inline-flex items-center justify-center" aria-hidden="true">
            {d.sb}
          </span>
          <span className="ml-1 hidden h-7 w-7 items-center justify-center rounded-full sm:inline-flex" style={{ background: 'color-mix(in srgb, var(--ok) 16%, transparent)', color: 'var(--ok)' }} aria-hidden="true">
            {on && <CheckDraw size={16} />}
          </span>
        </span>
      </div>

      <div className={`rounded-[14px] bg-surface px-1.5 py-1 ${on ? 'rise' : ''}`} style={{ boxShadow: 'var(--e1)', ...stagger(1) }}>
        <table className="table" aria-label={`Beispieltabelle ${d.group}`}>
          <thead>
            <tr>
              <th className="l" style={{ ...cell, width: 34 }}>
                Platz
              </th>
              <th className="l" style={cell}>
                {d.group}
              </th>
              <th style={cell}>Sp</th>
              <th className="max-sm:hidden" style={cell}>
                {d.unit}
              </th>
              <th style={cell}>Punkte</th>
            </tr>
          </thead>
          <tbody>
            {d.table.map((r) => (
              <tr key={r.t}>
                <td className="l display text-[1.15rem]" style={cell}>
                  {r.rank}
                </td>
                <td className="l truncate font-medium" style={{ ...cell, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 0, width: '100%' }}>
                  <Team name={teamName(d.tp, r.t)} />
                </td>
                <td style={cell}>{r.sp}</td>
                <td className="text-ink-2 max-sm:hidden" style={cell}>
                  {r.f[0]}:{r.a[0]}
                </td>
                <td className="display text-[1.15rem]" style={cell}>
                  {r.pts}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={`hidden items-center gap-3 sm:flex ${on ? 'rise' : ''}`} style={stagger(2)}>
        <ProgressRing value={d.total ? d.played / d.total : 0} size={40} stroke={4} color={tColor(d.tp.index)} label={`${d.played} von ${d.total} Spielen gewertet`}>
          <span className="display num text-[0.95rem]">{d.played}</span>
        </ProgressRing>
        <p className="text-sm text-ink-2">
          <span className="font-semibold text-ink">
            {d.played} von {d.total} Spielen gewertet.
          </span>{' '}
          Beispiel: {d.tp.label}.
        </p>
      </div>
    </div>
  );
}

/** Slide 5: allgemeine Beispiele als Karten, darunter die Vorlage „Jugend trainiert“ kompakt. */
function ArtStart({ on, onPick }: { on: boolean; onPick: (p: Preset) => void }) {
  const facts = presetFacts();
  const general = facts.filter((f) => f.p.group === 'Beispiele');
  const templates = facts.filter((f) => f.p.group !== 'Beispiele');
  const templateName = templates[0]?.p.group ?? '';
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3" aria-label="Beispiele">
        {general.map((f, i) => (
          <li key={f.p.id} className={`min-w-0 ${on ? 'rise' : ''}`} style={stagger(i)}>
            <SpotCard as="button" type="button" tilt={3} className="panel flex h-full min-h-11 w-full min-w-0 flex-col items-start justify-center gap-1.5 px-3 py-2 text-left sm:gap-2.5 sm:p-3.5" onClick={() => onPick(f.p)}>
              <span className="hidden w-full items-center justify-between gap-2 sm:flex">
                <span className="flex items-center gap-0.5">
                  {f.plans.map((tp) => (
                    <Bib key={tp.cfg.id} index={tp.index} size={22} label={tp.label} />
                  ))}
                </span>
                <span className="flex items-center gap-1.5 text-ink-3">
                  {f.sports.map((s) => (
                    <CourtGlyph key={s} sport={s} size={22} />
                  ))}
                </span>
              </span>
              <span className="block text-[0.875rem] font-semibold leading-snug sm:text-[0.9375rem]">{f.p.name}</span>
              <span className="mt-auto hidden flex-wrap gap-1.5 sm:flex">
                <span className="chip chip-src">{fieldsLabel(f.courts)}</span>
                <span className="chip chip-src">{f.games} Spiele</span>
              </span>
            </SpotCard>
          </li>
        ))}
      </ul>
      {templates.length > 0 && (
        <div className={on ? 'rise' : ''} style={stagger(general.length)}>
          <p className="mb-1.5 text-[0.8125rem] font-semibold text-ink-2">{templateName}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label={templateName}>
            {templates.map((f) => (
              <li key={f.p.id}>
                <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 40 }} onClick={() => onPick(f.p)}>
                  {f.p.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bühne                                                               */
/* ------------------------------------------------------------------ */

const CSS = `
.intro-slide {
  grid-area: 1 / 1;
  align-self: center;
  min-width: 0;
  opacity: 0;
  visibility: hidden;
  transform: translateX(var(--from, 28px));
  transition: opacity 220ms var(--ease), transform 460ms var(--spring-soft), visibility 0s linear 220ms;
}
.intro-slide[data-active='true'] {
  opacity: 1;
  visibility: visible;
  transform: none;
  transition: opacity 320ms var(--ease) 70ms, transform 520ms var(--spring-soft) 50ms, visibility 0s;
}
.intro-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 44px;
  border: 0;
  background: transparent;
  border-radius: 10px;
}
.intro-dot > span {
  display: block;
  width: 26px;
  height: 8px;
  border-radius: 999px;
  background: var(--ink-3);
  transform: scaleX(0.31);
  transition: transform var(--dur-3) var(--spring);
}
.intro-dot:hover > span {
  background: var(--ink-2);
}
.intro-dot[aria-selected='true'] > span {
  background: var(--accent);
  box-shadow: inset 0 0 0 1px var(--control);
  transform: none;
}
.intro-bar {
  transform-origin: 0 50%;
  animation: intro-progress 6s linear both;
}
@keyframes intro-progress {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
@media (pointer: coarse) {
  .intro-dot { width: 44px; }
}
@media (max-width: 639px) {
  .intro-art { max-height: 236px; overflow: hidden; }
}
`;

interface SlideDef {
  title: string;
  text: string;
  /** Am Handy steht bei der Auswahl der Text vor den Karten. */
  textFirst?: boolean;
  extra?: ReactNode;
  art: (on: boolean) => ReactNode;
}

export function Intro({ onDone }: { onDone: () => void }) {
  const { dispatch } = useStore();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const demo = useDemo();
  const calm = useMemo(() => reducedMotion(), []);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [hold, setHold] = useState(false);
  const last = cur === COUNT - 1;

  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const followFocus = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  /** byUser: Blättern von Hand hält den automatischen Ablauf an. */
  const go = useCallback((i: number, byUser = true) => {
    const n = Math.max(0, Math.min(COUNT - 1, i));
    setCur(n);
    if (byUser || n === COUNT - 1) setPlaying(false);
  }, []);

  useEffect(() => {
    if (!followFocus.current) return;
    followFocus.current = false;
    tabs.current[cur]?.focus();
  }, [cur]);

  const pick = (p: Preset) => {
    dispatch({ type: 'load', state: { ...p.build(), step: 0 } });
    notify(`Beispiel „${p.name}“ geladen.`);
    onDone();
  };

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    // In den Karten der Auswahl bleiben die Pfeiltasten beim Inhalt.
    if (t.closest('.intro-slide')) return;
    let n = cur;
    if (e.key === 'ArrowRight') n = cur + 1;
    else if (e.key === 'ArrowLeft') n = cur - 1;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = COUNT - 1;
    else return;
    e.preventDefault();
    followFocus.current = t.getAttribute('role') === 'tab';
    go(n);
  };

  // Wischen: nur waagerecht; senkrechtes Scrollen bleibt beim Browser (touch-action: pan-y).
  const onDown = (e: ReactPointerEvent) => {
    swiped.current = false;
    swipe.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: ReactPointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swiped.current = true;
    go(cur + (dx < 0 ? 1 : -1));
  };

  const slides: SlideDef[] = [
    {
      title: 'Ein Tag, eine Halle, bis zu vier Turniere.',
      text: 'Du legst fest, wann die Halle frei ist und wie viele Felder nebeneinander liegen. Der Planer verteilt die Spiele so, dass kein Feld und keine Mannschaft doppelt belegt ist.',
      art: (on) => <ArtHall on={on} />,
    },
    {
      title: 'Die Regeln stellst du ein.',
      text: 'Spielzeit, Punkte und Wertungsreihenfolge sind je Sportart mit üblichen Werten vorbelegt und lassen sich an deine Ausschreibung anpassen. Vorlagen wie „Jugend trainiert für Olympia“ bringen ihre Werte gleich mit.',
      art: (on) => <ArtRules on={on} rows={demo.ruleRows} source={demo.ruleSource} />,
    },
    {
      title: 'Der Plan prüft sich selbst.',
      text: 'Passt der Tag nicht ins Zeitfenster, rechnet der Smart-Check Auswege durch und zeigt ihre Wirkung. Ein Tipp übernimmt den Vorschlag.',
      art: (on) => <ArtCheck on={on} d={demo.tight} />,
    },
    {
      title: 'Ergebnisse eintragen, Tabellen rechnen mit.',
      text: 'Tabellen, Finalrunde und Platzierungen entstehen sofort aus den Ergebnissen. Das gilt in der App und im ausfüllbaren PDF.',
      art: (on) => <ArtResults on={on} d={demo.play} />,
    },
    {
      title: 'So startest du.',
      text: 'Lade ein Beispiel zum Ausprobieren oder mach mit deinem aktuellen Plan weiter. Beispiele und Vorlagen findest du später oben im Menü wieder.',
      textFirst: true,
      extra: (
        <button type="button" className="btn btn-ghost mt-3 max-sm:px-3 max-sm:text-[0.9375rem] sm:mt-4" style={{ whiteSpace: 'normal' }} onClick={onDone}>
          Mit dem aktuellen Plan weitermachen
        </button>
      ),
      art: (on) => <ArtStart on={on} onPick={pick} />,
    },
  ];

  return (
    <section
      id="einfuehrung"
      tabIndex={-1}
      aria-roledescription="Einführung"
      aria-label="Einführung in den Turnierplaner"
      className="panel rise relative mb-6 overflow-hidden p-4 outline-none sm:p-7"
      style={{ borderRadius: 'var(--r-4)', '--i': 1 } as CSSProperties}
      onKeyDown={onKey}
    >
      <style>{CSS}</style>

      {/* weiches Hallenlicht hinter der Bühne */}
      <div className="pointer-events-none absolute -right-28 -top-32 h-80 w-80 rounded-full" style={{ background: 'radial-gradient(closest-side, var(--glow-yellow), transparent)' }} aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-36 -left-24 h-80 w-80 rounded-full" style={{ background: 'radial-gradient(closest-side, var(--glow-blue), transparent)' }} aria-hidden="true" />

      {/* läuft nur beim Abspielen: sechs Sekunden je Slide, das Ende blättert weiter */}
      {playing && !calm && (
        <div className="absolute inset-x-0 top-0 h-[3px]" aria-hidden="true">
          <div key={cur} className="intro-bar h-full" style={{ background: 'var(--accent-ink)', animationPlayState: hold ? 'paused' : 'running' }} onAnimationEnd={() => go(cur + 1, false)} />
        </div>
      )}

      <div className="relative">
        <div className="mb-3 flex items-center justify-between gap-3 sm:mb-5">
          <p className="text-sm font-semibold text-ink-2">
            Einführung{' '}
            <span className="num font-normal text-ink-3">
              {cur + 1} von {COUNT}
            </span>
          </p>
          <div className="flex items-center gap-2">
            {!calm && (
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                aria-label={playing ? 'Einführung anhalten' : 'Einführung von selbst ablaufen lassen'}
                title={playing ? 'Anhalten' : 'Abspielen'}
                onClick={() => {
                  if (playing) return setPlaying(false);
                  if (last) setCur(0);
                  setPlaying(true);
                }}
              >
                <Icon name={playing ? 'pause' : 'play'} size={17} />
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
              Überspringen
            </button>
          </div>
        </div>

        <p className="sr-only" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
          Slide {cur + 1} von {COUNT}: {slides[cur].title}
        </p>

        <div
          className="grid"
          style={{ touchAction: 'pan-y' }}
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerCancel={() => (swipe.current = null)}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setHold(true)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setHold(false)}
          onFocus={() => setHold(true)}
          onBlur={() => setHold(false)}
          onClickCapture={(e) => {
            // Ein Wisch über eine Karte soll sie nicht auslösen.
            if (!swiped.current) return;
            swiped.current = false;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {slides.map((s, i) => {
            const on = i === cur;
            return (
              <div key={i} id={`${uid}-slide-${i}`} role="tabpanel" aria-roledescription="Slide" aria-label={`${i + 1} von ${COUNT}`} className="intro-slide" data-active={on} inert={!on} aria-hidden={!on} style={{ '--from': i < cur ? '-28px' : '28px' } as CSSProperties}>
                <div className="grid items-center gap-3.5 sm:gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
                  <div className={`min-w-0 lg:order-1 ${s.textFirst ? 'order-1' : 'order-2'}`}>
                    <h3 className="display text-[1.85rem] sm:text-[2.5rem] lg:text-[3rem]">{s.title}</h3>
                    <p className="mt-2 max-w-[46ch] text-ink-2 sm:mt-3 sm:text-[1.0625rem]">{s.text}</p>
                    {s.extra}
                  </div>
                  <div className={`min-w-0 lg:order-2 ${s.textFirst ? 'order-2' : 'order-1'}`}>
                    {s.textFirst ? (
                      <div key={on ? 'on' : 'off'}>{s.art(on)}</div>
                    ) : (
                      <div key={on ? 'on' : 'off'} className="intro-art rounded-[20px] p-3 sm:p-5" style={frameStyle}>
                        {s.art(on)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-0 sm:mt-6">
          <div role="tablist" aria-label="Slides der Einführung" className="flex items-center max-sm:w-full max-sm:justify-center">
            {slides.map((s, i) => (
              <button
                key={i}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                className="intro-dot"
                aria-selected={i === cur}
                aria-controls={`${uid}-slide-${i}`}
                aria-label={`Slide ${i + 1} von ${COUNT}: ${s.title}`}
                tabIndex={i === cur ? 0 : -1}
                onClick={() => go(i)}
              >
                <span />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
            <button type="button" className="icon-btn" aria-label="Vorherige Slide" aria-disabled={cur === 0} style={cur === 0 ? { opacity: 0.35 } : undefined} onClick={() => cur > 0 && go(cur - 1)}>
              <Icon name="left" size={18} />
            </button>
            {/* ein und derselbe Knopf: so bleibt der Fokus beim Blättern bis zum Schluss stehen */}
            <button type="button" className={last ? 'btn btn-primary' : 'icon-btn'} aria-label={last ? undefined : 'Nächste Slide'} onClick={() => (last ? onDone() : go(cur + 1))}>
              {last ? 'Los geht’s' : <Icon name="right" size={18} />}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

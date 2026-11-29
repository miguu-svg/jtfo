/**
 * Felder im Tagesverlauf: die Felder von oben mit Zeitregler.
 * Zeigt für jede Uhrzeit, wer auf welchem Feld spielt, wie lange das Spiel noch läuft und was danach kommt.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { ScheduleResult, TournamentPlan, Venue } from '../engine/types';
import { shortTeam, type PlanRow } from '../engine/view';
import { dayFrame } from '../engine/scheduler';
import { fmtDur, fmtTime } from '../engine/time';
import { Court, courtSpec } from './Courts';

interface Cell {
  court: number;
  span: number;
  row: PlanRow | null;
  next: PlanRow | null;
  prev: PlanRow | null;
}

const onCourt = (r: PlanRow, c: number) => r.item.court <= c && c < r.item.court + r.item.span;

/** Farbmarke eines Turniers: Zahl und Farbe, damit die Zuordnung nie allein an der Farbe hängt. */
function Mark({ tp }: { tp: TournamentPlan }) {
  return (
    <span className="display inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1 text-[0.95rem]" style={{ background: `var(--t${(tp.index % 4) + 1})`, color: 'var(--on-t)' }} aria-hidden="true">
      {tp.index + 1}
    </span>
  );
}

function TeamLabel({ name, side, vertical }: { name: string; side: 0 | 1; vertical: boolean }) {
  const along = side === 0 ? '25%' : '75%';
  return (
    <span
      className="absolute truncate rounded-full px-3 py-1 text-center text-[0.8125rem] font-semibold leading-snug"
      style={{
        left: vertical ? '50%' : along,
        top: vertical ? along : '50%',
        transform: 'translate(-50%, -50%)',
        maxWidth: vertical ? '90%' : '45%',
        background: 'color-mix(in srgb, var(--surface-1) 90%, transparent)',
        color: 'var(--ink)',
        boxShadow: '0 0 0 1px var(--line), 0 6px 16px -8px rgba(10, 15, 26, 0.45)',
      }}
      title={name}
    >
      {shortTeam(name)}
    </span>
  );
}

function CourtCell({ cell, venue, plans, now, vertical, playing }: { cell: Cell; venue: Venue; plans: TournamentPlan[]; now: number; vertical: boolean; playing: boolean }) {
  const { row, next, prev } = cell;
  const upright = vertical && cell.span === 1;
  const name = (c: number) => venue.courtNames[c] ?? `Feld ${c + 1}`;
  const fieldName = cell.span > 1 ? `${name(cell.court)} bis ${name(cell.court + cell.span - 1)}` : name(cell.court);
  // Freies Feld: Sportart des nächsten Spiels, sonst die des letzten oder des ersten Turniers, das hier spielen darf
  const tp = row?.tp ?? next?.tp ?? prev?.tp ?? plans.find((p) => !p.cfg.courts || !p.cfg.courts.length || p.cfg.courts.includes(cell.court)) ?? plans[0];
  if (!tp) return null;
  const spec = courtSpec(tp.cfg.sport, tp.cfg.classId, tp.cfg.gender);
  const ratio = spec.widthM / spec.lengthM;
  const frame: CSSProperties = upright ? { maxWidth: `calc(24rem * ${ratio.toFixed(3)})` } : { maxWidth: cell.span > 1 ? undefined : '46rem' };
  const left = row ? Math.max(0, row.item.end - now) : 0;
  const done = row ? Math.min(1, Math.max(0, (now - row.item.start) / Math.max(1, row.item.end - row.item.start))) : 0;
  const style = { '--span': cell.span } as CSSProperties;

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${cell.span > 1 ? 'col-span-full sm:[grid-column:span_var(--span)]' : ''}`} style={style}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="min-w-0 text-sm font-semibold" style={{ overflowWrap: 'anywhere' }}>
          {fieldName}
        </span>
        {row && (
          <span className="num shrink-0 text-sm text-ink-3">
            {fmtTime(row.item.start)} bis {fmtTime(row.item.end)}
          </span>
        )}
      </div>

      <div className="relative mx-auto w-full" style={frame}>
        <div style={{ opacity: row ? 1 : 0.42, transition: 'opacity var(--dur-2) var(--ease)' }}>
          <Court sport={tp.cfg.sport} classId={tp.cfg.classId} gender={tp.cfg.gender} vertical={upright} title={`${fieldName}: ${row ? `${row.pair.a} gegen ${row.pair.b}` : 'frei'}`} />
        </div>
        {row ? (
          <div key={row.item.matchId} className="absolute inset-0" style={{ animation: 'fade-in var(--dur-2) var(--ease) both' }}>
            <TeamLabel name={row.pair.a} side={0} vertical={upright} />
            <TeamLabel name={row.pair.b} side={1} vertical={upright} />
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-full px-3 py-1 text-[0.8125rem] font-semibold text-ink-2" style={{ background: 'color-mix(in srgb, var(--surface-1) 90%, transparent)', boxShadow: '0 0 0 1px var(--line)' }}>
              frei
            </span>
          </div>
        )}
      </div>

      {row ? (
        <div key={row.item.matchId} style={{ animation: 'fade-in var(--dur-2) var(--ease) both' }}>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <Mark tp={row.tp} />
              <span className="min-w-0 leading-snug">
                <span className="font-semibold">{row.tp.short}</span>
                <span className="text-ink-2">, {row.m.label}</span>
              </span>
            </span>
            <span className="num shrink-0 text-ink-2">noch {fmtDur(left)}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--surface-3)' }} role="progressbar" aria-label={`Spielzeit auf ${fieldName}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}>
            <div className="h-full rounded-full" style={{ background: `var(--t${(row.tp.index % 4) + 1})`, transform: `scaleX(${done.toFixed(4)})`, transformOrigin: '0 50%', transition: playing ? 'transform 90ms linear' : 'transform var(--dur-2) var(--ease)' }} />
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-2">
          {next ? (
            <>
              <span className="num font-semibold text-ink">ab {fmtTime(next.item.start)}</span>: {shortTeam(next.pair.a)} gegen {shortTeam(next.pair.b)}
            </>
          ) : prev ? (
            'Auf diesem Feld sind alle Spiele beendet.'
          ) : (
            'An diesem Tag nicht belegt.'
          )}
        </p>
      )}
    </div>
  );
}

export function HallLive({ venue, plans, schedule, rows }: { venue: Venue; plans: TournamentPlan[]; schedule: ScheduleResult; rows: PlanRow[] }) {
  const t0 = useMemo(() => rows.reduce((m, r) => Math.min(m, r.item.start), Infinity), [rows]);
  const t1 = useMemo(() => rows.reduce((m, r) => Math.max(m, r.item.end), 0), [rows]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const has = rows.length > 0 && Number.isFinite(t0) && t1 > t0;
  const now = has ? Math.min(t1, Math.max(t0, t)) : 0;

  useEffect(() => {
    if (!playing || !has) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stepMin = reduce ? 5 : 1;
    const stepMs = reduce ? 350 : 70;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (ts: number) => {
      acc += ts - last;
      last = ts;
      if (acc >= stepMs) {
        const n = Math.min(4, Math.floor(acc / stepMs));
        acc %= stepMs;
        setT((cur) => Math.min(t1, Math.max(t0, cur) + n * stepMin));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, has, t0, t1]);

  useEffect(() => {
    if (playing && now >= t1) setPlaying(false);
  }, [playing, now, t1]);

  const cells = useMemo(() => {
    const out: Cell[] = [];
    for (let c = 0; c < venue.courts; ) {
      const active = rows.find((r) => onCourt(r, c) && r.item.start <= now && now < r.item.end);
      if (active) {
        const span = Math.max(1, Math.min(active.item.span, venue.courts - c));
        out.push({ court: c, span, row: active, next: null, prev: null });
        c += span;
        continue;
      }
      const here = rows.filter((r) => onCourt(r, c));
      const next = here.filter((r) => r.item.start > now).sort((a, b) => a.item.start - b.item.start)[0] ?? null;
      const prev = here.filter((r) => r.item.end <= now).sort((a, b) => b.item.end - a.item.end)[0] ?? null;
      out.push({ court: c, span: 1, row: null, next, prev });
      c += 1;
    }
    return out;
  }, [rows, venue.courts, now]);

  if (!has) {
    return <p className="text-ink-2">Noch keine Spiele im Plan. Sobald ein Turnier mindestens zwei Mannschaften hat, zeigt sich hier der Tagesablauf auf den Feldern.</p>;
  }

  const running = cells.filter((c) => c.row).length;
  const status = running > 0 ? (running === 1 ? '1 Spiel läuft' : `${running} Spiele laufen`) : now >= t1 ? 'Alle Spiele sind beendet' : 'Pause zwischen den Spielen';
  const pct = ((now - t0) / (t1 - t0)) * 100;
  const latestEnd = dayFrame(venue).latestEnd;
  const over = schedule.overrun > 0 && latestEnd > t0 && latestEnd < t1;
  const markStep = t1 - t0 > 300 ? 60 : 30;
  const marks: number[] = [];
  for (let m = Math.ceil(t0 / markStep) * markStep; m <= t1; m += markStep) marks.push(m);
  const at = (m: number) => `${(((m - t0) / (t1 - t0)) * 100).toFixed(3)}%`;
  const vertical = venue.courts > 2;
  const cols = Math.min(venue.courts, 4);

  const toggle = () => {
    if (!playing && now >= t1) setT(t0);
    setPlaying((p) => !p);
  };

  return (
    <section aria-label="Felder live">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className="icon-btn" aria-label={playing ? 'Wiedergabe anhalten' : now >= t1 ? 'Tagesablauf von vorn abspielen' : 'Tagesablauf abspielen'} onClick={toggle}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" /> : <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z" />}
          </svg>
        </button>
        <p className="flex items-baseline gap-2">
          <span className="display num text-[2.8rem] sm:text-[3.4rem]">{fmtTime(now)}</span>
          <span className="font-semibold text-ink-2">Uhr</span>
        </p>
        <p className="font-semibold text-ink-2">{status}</p>
        <p className="num ml-auto text-sm text-ink-3">
          {over ? `Schluss wäre um ${fmtTime(latestEnd)} Uhr, der Plan läuft bis ${fmtTime(t1)}.` : `Schluss spätestens ${fmtTime(latestEnd)} Uhr`}
        </p>
      </div>

      <div className="mt-1">
        <input
          type="range"
          className="range"
          min={t0}
          max={t1}
          step={1}
          value={now}
          aria-label="Uhrzeit"
          aria-valuetext={`${fmtTime(now)} Uhr, ${status}`}
          style={{ '--p': `${pct.toFixed(3)}%` } as CSSProperties}
          onChange={(e) => {
            setPlaying(false);
            setT(Number(e.target.value));
          }}
        />
        {/* Marken sitzen auf dem Weg des Reglerknopfs (26 px breit) */}
        <div className="relative mx-[13px] h-9" aria-hidden="true">
          {marks.map((m) => (
            <span key={m} className={`num absolute top-0 flex flex-col items-center text-xs text-ink-3 ${m % 60 === 0 ? '' : 'hidden sm:flex'}`} style={{ left: at(m), transform: 'translateX(-50%)' }}>
              <span className="h-1.5 w-px" style={{ background: 'var(--line-strong)' }} />
              {fmtTime(m)}
            </span>
          ))}
          {over && (
            <span className="num absolute top-0 flex flex-col items-center text-xs font-semibold" style={{ left: at(latestEnd), transform: 'translateX(-50%)', color: 'var(--bad)' }}>
              <span className="h-3 w-0.5" style={{ background: 'var(--bad)' }} />
              <span className="rounded px-1" style={{ background: 'var(--surface-1)' }}>
                Schluss
              </span>
            </span>
          )}
        </div>
      </div>

      <div className="inset mt-3 p-3 sm:p-4">
        <div className={`grid gap-x-4 gap-y-6 ${venue.courts > 2 ? 'grid-cols-2' : 'grid-cols-1'} sm:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]`} style={{ '--cols': cols } as CSSProperties}>
          {cells.map((cell) => (
            <CourtCell key={cell.court} cell={cell} venue={venue} plans={plans} now={now} vertical={vertical} playing={playing} />
          ))}
        </div>
      </div>
    </section>
  );
}

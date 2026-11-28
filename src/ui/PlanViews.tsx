import { useEffect, useMemo, useRef, useState } from 'react';
import { shortTeam, type PlanRow } from '../engine/view';
import type { ScheduleResult, Venue } from '../engine/types';
import { dayFrame } from '../engine/scheduler';
import { fmtTime } from '../engine/time';
import { Bib, tColor } from './kit';

export interface TeamFocus {
  tId: string;
  team: number;
}

const involves = (r: PlanRow, f: TeamFocus | null) => !!f && r.tp.cfg.id === f.tId && (r.pair.ai === f.team || r.pair.bi === f.team);

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof ResizeObserver === 'undefined') {
      setW(el.clientWidth);
      return;
    }
    const ro = new ResizeObserver((entries) => setW(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/* ------------------------------------------------------------------ */
/* Zeitstrahl: jedes Feld eine Bahn, die Zeit läuft nach rechts         */
/* ------------------------------------------------------------------ */

const ROW_H = 86;
const AXIS_H = 36;
const LABEL_W = 108;

export function Timeline({ venue, schedule, rows, focus, onFocus }: { venue: Venue; schedule: ScheduleResult; rows: PlanRow[]; focus: TeamFocus | null; onFocus: (f: TeamFocus | null) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const f = dayFrame(venue);
  const t0 = Math.floor((f.firstStart - 5) / 10) * 10;
  const lastEnd = Math.max(f.ceremonyStart + venue.ceremonyMin, schedule.endOfPlay + 10);
  const t1 = Math.ceil(lastEnd / 10) * 10;
  const span = Math.max(30, t1 - t0);
  // Kurze Spiele (z. B. 8 Minuten Zweifelderball) brauchen einen größeren Maßstab, damit die Namen Platz haben.
  const shortest = rows.reduce((m, r) => Math.min(m, r.item.end - r.item.start), 60);
  const ppm = Math.min(11, Math.max(5.4, 96 / Math.max(1, shortest), Math.min(9, (Math.max(320, width) - LABEL_W - 48) / span)));
  const x = (t: number) => (t - t0) * ppm;
  const innerW = span * ppm;
  const h = venue.courts * ROW_H;
  const scrolls = LABEL_W + innerW + 48 > width + 2;

  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let t = Math.ceil(t0 / 30) * 30; t <= t1; t += 30) out.push(t);
    return out;
  }, [t0, t1]);

  return (
    <div className="relative">
      <div ref={ref} className="scroll-x rounded-[16px]" style={{ scrollPaddingInline: `${LABEL_W + 8}px 48px`, background: 'var(--court)', boxShadow: 'inset 0 0 0 1px var(--line), inset 0 2px 12px rgba(10,15,26,.10)', maskImage: scrolls ? 'linear-gradient(to right, #000 calc(100% - 44px), transparent)' : undefined, WebkitMaskImage: scrolls ? 'linear-gradient(to right, #000 calc(100% - 44px), transparent)' : undefined }} tabIndex={0} role="group" aria-label="Zeitstrahl aller Spiele, seitlich scrollbar">
        <div className="relative" style={{ width: LABEL_W + innerW + 48, height: AXIS_H + h + 12 }}>
          {/* Zeitachse */}
          <div className="absolute top-0" style={{ left: LABEL_W, width: innerW, height: AXIS_H }}>
            {ticks.map((t) => (
              <span key={t} className="num absolute top-2.5 whitespace-nowrap text-[0.8125rem] font-semibold text-ink-2" style={{ left: x(t), transform: 'translateX(-50%)' }}>
                {fmtTime(t)}
              </span>
            ))}
          </div>

          {/* Feldnamen bleiben beim Scrollen stehen */}
          <div className="sticky left-0 z-20 float-left" style={{ width: LABEL_W, marginTop: AXIS_H, background: 'var(--court)' }}>
            {venue.courtNames.slice(0, venue.courts).map((name, c) => (
              <div key={c} className="flex items-center px-3 text-sm font-semibold leading-tight text-ink" style={{ height: ROW_H, borderTop: '2px solid var(--court-line)' }}>
                <span className="line-clamp-3" style={{ overflowWrap: 'anywhere' }}>
                  {name}
                </span>
              </div>
            ))}
          </div>

          {/* Spielfläche */}
          <div className="absolute" style={{ left: LABEL_W, top: AXIS_H, width: innerW, height: h }}>
            {ticks.map((t) => (
              <div key={t} className="absolute inset-y-0" style={{ left: x(t), borderLeft: '1.5px dashed var(--court-line)', opacity: 0.55 }} />
            ))}
            {Array.from({ length: venue.courts + 1 }, (_, c) => (
              <div key={c} className="absolute inset-x-0" style={{ top: c * ROW_H - (c === venue.courts ? 2 : 0), borderTop: '2px solid var(--court-line)' }} />
            ))}

            {/* Nach dem spätesten Spielende beginnt die Siegerehrung */}
            <div className="absolute inset-y-0" style={{ left: x(f.latestEnd), width: Math.max(0, x(t1) - x(f.latestEnd)), background: 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--accent) 30%, transparent) 0 8px, transparent 8px 16px)' }} />
            <div className="absolute inset-y-0 z-10" style={{ left: x(f.latestEnd), borderLeft: '2.5px solid var(--accent-ink)' }}>
              <span className="num absolute -top-[28px] left-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: 'var(--accent)', color: 'var(--on-accent)', boxShadow: 'inset 0 0 0 1px var(--accent-edge, transparent)' }}>
                Schluss {fmtTime(f.latestEnd)}
              </span>
            </div>

            {rows.map((r) => {
              const hit = involves(r, focus);
              const dim = focus !== null && !hit;
              const over = r.item.end > f.latestEnd;
              const w = Math.max(26, (r.item.end - r.item.start) * ppm - 4);
              const narrow = w < 96;
              const open = r.pair.ai < 0 || r.pair.bi < 0;
              return (
                <button
                  key={r.item.matchId}
                  type="button"
                  className="tile absolute overflow-hidden px-2 py-1.5 text-left"
                  data-over={over}
                  data-hit={hit}
                  aria-pressed={hit}
                  style={{
                    left: x(r.item.start) + 2,
                    top: r.item.court * ROW_H + 7,
                    width: w,
                    height: r.item.span * ROW_H - 14,
                    background: tColor(r.tp.index),
                    color: 'var(--on-t)',
                    opacity: dim ? 0.55 : 1,
                  }}
                  onFocus={(e) => e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' })}
                  title={`Spiel ${r.nr}, ${fmtTime(r.item.start)} bis ${fmtTime(r.item.end)} Uhr, ${r.courtLabel}: ${r.pair.a} gegen ${r.pair.b} (${r.tp.short}, ${r.m.label})${over ? ', endet nach dem spätesten Spielende' : ''}`}
                  aria-label={`Spiel ${r.nr}, ${fmtTime(r.item.start)} Uhr, ${r.courtLabel}, ${r.pair.a} gegen ${r.pair.b}`}
                  onClick={() => {
                    if (r.pair.ai < 0) return onFocus(null);
                    const same = focus && focus.tId === r.tp.cfg.id && focus.team === r.pair.ai;
                    onFocus(same ? { tId: r.tp.cfg.id, team: r.pair.bi } : focus && involves(r, focus) ? null : { tId: r.tp.cfg.id, team: r.pair.ai });
                  }}
                >
                  <span className="relative z-[1] flex items-baseline justify-between gap-1">
                    <span className="display num text-[1.15rem]">{fmtTime(r.item.start)}</span>
                    {!narrow && <span className="truncate text-[0.6875rem] font-semibold">{over ? 'zu spät' : r.m.phase === 'ko' ? r.m.label : r.tp.short}</span>}
                  </span>
                  <span className={`relative z-[1] mt-1 block truncate text-[0.8125rem] leading-[1.2] ${open ? 'font-medium opacity-90' : 'font-semibold'}`}>{shortTeam(r.pair.a)}</span>
                  <span className={`relative z-[1] block truncate text-[0.8125rem] leading-[1.2] ${open ? 'font-medium opacity-90' : 'font-semibold'}`}>{shortTeam(r.pair.b)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Raster: Anpfiffzeiten x Felder                                       */
/* ------------------------------------------------------------------ */

export function Matrix({ venue, rows, focus }: { venue: Venue; rows: PlanRow[]; focus: TeamFocus | null }) {
  const times = Array.from(new Set(rows.map((r) => r.item.start))).sort((a, b) => a - b);
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Spielplan als Raster, seitlich scrollbar">
      <table className="table" style={{ minWidth: 120 + venue.courts * 200 }}>
        <thead>
          <tr>
            <th className="l" style={{ width: 84 }}>
              Anpfiff
            </th>
            {venue.courtNames.slice(0, venue.courts).map((n, c) => (
              <th key={c} className="l">
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {times.map((t) => {
            const cells: (PlanRow | null | 'skip')[] = Array.from({ length: venue.courts }, () => null);
            rows
              .filter((r) => r.item.start === t)
              .forEach((r) => {
                cells[r.item.court] = r;
                for (let k = 1; k < r.item.span; k++) cells[r.item.court + k] = 'skip';
              });
            return (
              <tr key={t}>
                <td className="l display text-[1.35rem]">{fmtTime(t)}</td>
                {cells.map((cell, c) => {
                  if (cell === 'skip') return null;
                  if (!cell) return <td key={c} className="l" />;
                  const dim = focus !== null && !involves(cell, focus);
                  return (
                    <td key={c} className="l wrapcell" colSpan={cell.item.span} style={{ opacity: dim ? 0.6 : 1 }}>
                      <div className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-[4px]" style={{ background: tColor(cell.tp.index) }} />
                        <div className="min-w-0 leading-snug">
                          <div className="font-semibold">
                            {cell.pair.a} <span className="font-normal text-ink-3">gegen</span> {cell.pair.b}
                          </div>
                          <div className="text-sm text-ink-3">
                            Spiel {cell.nr}, {cell.tp.short}, {cell.m.label}, bis {fmtTime(cell.item.end)}
                          </div>
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Liste: ein Spiel je Zeile                                            */
/* ------------------------------------------------------------------ */

export function MatchList({ rows, focus, latestEnd }: { rows: PlanRow[]; focus: TeamFocus | null; latestEnd: number }) {
  return (
    <ol className="flex flex-col">
      {rows.map((r) => {
        const dim = focus !== null && !involves(r, focus);
        const over = r.item.end > latestEnd;
        return (
          <li key={r.item.matchId} className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 border-t border-line py-3 first:border-t-0" style={{ opacity: dim ? 0.6 : 1 }}>
            <span className="display num w-[4.4rem] text-[1.6rem]" style={over ? { color: 'var(--bad)' } : undefined}>
              {fmtTime(r.item.start)}
            </span>
            <Bib index={r.tp.index} size={32} label={r.tp.label} />
            <span className="min-w-0 leading-snug">
              <span className="block font-semibold">
                {r.pair.a} <span className="font-normal text-ink-3">gegen</span> {r.pair.b}
              </span>
              <span className="block text-sm text-ink-3">
                Spiel {r.nr}, {r.courtLabel}, {r.tp.short}, {r.m.label}, bis {fmtTime(r.item.end)}
                {over ? ', nach dem spätesten Spielende' : ''}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

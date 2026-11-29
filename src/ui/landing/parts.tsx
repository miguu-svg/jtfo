/** Gemeinsame Bildbausteine der Startseite: Marke, Zeitplan im Kleinen, Papierbögen, Handy. */
import type { CSSProperties, ReactNode } from 'react';
import { fmtTime } from '../../engine/time';
import { shortTeam } from '../../engine/view';
import { resultText, teamName } from '../../engine/plan';
import markLight from '../../../brand/logo-fallblatt.svg';
import markDark from '../../../brand/logo-fallblatt-dark.svg';
import { MARK_CARD } from '../../brandMarkShape';
import type { Sample } from './sample';

/** Kennfarbe eines Turniers in Grafiken der Startseite (eigene Palette, siehe landing.css). */
export const kColor = (index: number) => `var(--lp-k${(index % 4) + 1})`;

/** Bildmarke „Spielstand“: das Fallblatt „Klappziffer“ aus brand/ (hell und dunkel), nur eingebunden. size ist die Höhe. */
export function BrandMark({ size = 30 }: { size?: number }) {
  const w = Math.round((size * MARK_CARD.box[2]) / MARK_CARD.box[3]);
  return (
    <span className="lp-mark" style={{ width: w, height: size }} aria-hidden="true">
      <img src={markLight} alt="" width={w} height={size} className="lp-mark-light" />
      <img src={markDark} alt="" width={w} height={size} className="lp-mark-dark" />
    </span>
  );
}

/** Trikot mit Turniernummer in der Kennfarbe. */
export function Shirt({ index, size = 30, label }: { index: number; size?: number; label?: string }) {
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `Turnier ${index + 1}`}>
      <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true">
        <path d="M9 3h5c0 3 1.8 4.6 4 4.6S22 6 22 3h5v8.5c-1.6.6-2.5 2-2.5 3.8V33h-13V15.3c0-1.8-.9-3.2-2.5-3.8z" fill={kColor(index)} />
      </svg>
      <span className="display absolute" style={{ color: 'var(--lp-on-k)', fontSize: size * 0.42, top: size * 0.4 }}>
        {index + 1}
      </span>
    </span>
  );
}

/**
 * Zeitplan als Balken je Feld. Die Größen hängen an der Schriftgröße (em), damit derselbe Baustein
 * in mehreren Abschnitten passt. Mit `stagger` bekommt jeder Balken eine Startmarke --a.
 */
export function MiniTimeline({ sample, to, stagger, className = '', label }: { sample: Sample; to?: number; stagger?: [number, number]; className?: string; label: string }) {
  const { schedule, state, rows } = sample;
  const from = schedule.firstStart;
  const end = Math.max(to ?? 0, schedule.latestEnd, schedule.endOfPlay) + 6;
  const span = Math.max(1, end - from);
  const pct = (m: number) => `${((m - from) / span) * 100}%`;
  const hours: number[] = [];
  for (let h = Math.ceil(from / 60) * 60; h < end; h += 60) hours.push(h);
  const over = schedule.endOfPlay > schedule.latestEnd;
  return (
    <div className={`lpt ${className}`} role="img" aria-label={label}>
      <div className="lpt-axis" aria-hidden="true">
        {hours.map((h) => (
          <span key={h} style={{ left: pct(h) }}>
            {fmtTime(h)}
          </span>
        ))}
      </div>
      <div className="lpt-lanes" aria-hidden="true">
        {Array.from({ length: state.venue.courts }, (_, c) => (
          <div key={c} className="lpt-lane">
            <span className="lpt-court">{state.venue.courtNames[c] ?? `Feld ${c + 1}`}</span>
            <div className="lpt-track">
              {hours.map((h) => (
                <i key={h} className="lpt-tick" style={{ left: pct(h) }} />
              ))}
              {rows
                .filter((r) => r.item.court === c)
                .map((r) => {
                  const late = r.item.end > schedule.latestEnd;
                  const style = { left: pct(r.item.start), width: `${((r.item.end - r.item.start) / span) * 100}%`, background: kColor(r.tp.index), ...(stagger ? { '--a': (stagger[0] + ((r.nr - 1) / Math.max(1, rows.length - 1)) * (stagger[1] - stagger[0])).toFixed(3) } : {}) } as CSSProperties;
                  return <b key={r.m.id} className={`lpt-block ${stagger ? 'lpk lpk-drop' : ''} ${late ? 'is-late' : ''}`} style={style} />;
                })}
            </div>
          </div>
        ))}
        <div className="lpt-limit" style={{ left: `calc(var(--lpt-label) + (100% - var(--lpt-label)) * ${(schedule.latestEnd - from) / span})` }}>
          <span>Ende {fmtTime(schedule.latestEnd)}</span>
        </div>
        {over && <div className="lpt-over" style={{ left: `calc(var(--lpt-label) + (100% - var(--lpt-label)) * ${(schedule.latestEnd - from) / span})` }} />}
      </div>
    </div>
  );
}

/** Ein Blatt Papier: immer hell mit dunkler Schrift, wie der Ausdruck. */
export function Paper({ title, kind, style, className = '', children }: { title: string; kind: string; style?: CSSProperties; className?: string; children?: ReactNode }) {
  return (
    <div className={`lp-paper ${className}`} style={style}>
      <span className="lp-paper-kind">{kind}</span>
      <span className="lp-paper-title">{title}</span>
      {children}
    </div>
  );
}

const lines = (n: number, w: number[] = [100, 86, 94, 72]) => Array.from({ length: n }, (_, i) => <i key={i} className="lp-paper-line" style={{ width: `${w[i % w.length]}%` }} />);

/** Die vier Druckstücke als Fächer; --e (0 bis 1) öffnet ihn. */
export function PaperFan({ sample }: { sample: Sample }) {
  const first = sample.rows[0];
  const team = shortTeam(first ? first.pair.a : 'Gymnasium am Stadtpark');
  return (
    <div className="lp-fan" aria-hidden="true">
      <Paper kind="A4" title="Abschlussprotokoll" className="lp-fan-4">
        <span className="lp-paper-rank">1. · 2. · 3.</span>
        {lines(4)}
        <span className="lp-paper-sign">Turnierleitung</span>
      </Paper>
      <Paper kind="A4 quer" title="Kabine" className="lp-fan-3">
        <span className="lp-paper-big">{team}</span>
        <span className="lp-paper-logo" />
      </Paper>
      <Paper kind="A6" title={`Spiel ${first?.nr ?? 1}`} className="lp-fan-2">
        <span className="lp-paper-match">
          {first ? shortTeam(first.pair.a) : 'Heim'} <em>gegen</em> {first ? shortTeam(first.pair.b) : 'Gast'}
        </span>
        <span className="lp-paper-boxes">
          <i />
          <b>:</b>
          <i />
        </span>
        <span className="lp-paper-qr" />
      </Paper>
      <Paper kind="A4" title="Spielplan" className="lp-fan-1">
        {sample.rows.slice(0, 7).map((r) => (
          <span key={r.m.id} className="lp-paper-row">
            <b>{fmtTime(r.item.start)}</b>
            <i style={{ background: kColor(r.tp.index) }} />
            <span>
              {shortTeam(r.pair.a)} – {shortTeam(r.pair.b)}
            </span>
          </span>
        ))}
      </Paper>
    </div>
  );
}

/** Handy mit der Live-Liste: die ersten Spiele mit Ergebnis. */
export function Phone({ sample, count = 4, className = '' }: { sample: Sample; count?: number; className?: string }) {
  return (
    <div className={`lp-phone ${className}`} aria-hidden="true">
      <div className="lp-phone-top">
        <span className="lp-phone-dot" />
        Live
        <span className="lp-phone-title">{sample.state.venue.title}</span>
      </div>
      {sample.rows.slice(0, count).map((r, i) => {
        const text = resultText(r.tp, r.m, sample.state.results[r.m.id]);
        return (
          <div key={r.m.id} className="lp-phone-row" style={{ '--i': i } as CSSProperties}>
            <b>{fmtTime(r.item.start)}</b>
            <span>
              {shortTeam(r.pair.a)}
              <br />
              {shortTeam(r.pair.b)}
            </span>
            <strong>{text ? text.split(' (')[0] : '–:–'}</strong>
          </div>
        );
      })}
    </div>
  );
}

/** Tabelle einer Staffel mit festen Zeilenhöhen: Wechselt die Reihenfolge, gleiten die Zeilen an ihren Platz. */
export function RankTable({ sample, tIndex, group, title }: { sample: Sample; tIndex: number; group: number; title: string }) {
  const tp = sample.plans[tIndex];
  const table = sample.resolved[tIndex].tables[group];
  const any = table.some((r) => r.sp > 0);
  const lv = tp.rules.sport.levels[0];
  return (
    <div className="lp-rank">
      <div className="lp-rank-head">
        <span className="flex min-w-0 items-center gap-2">
          <Shirt index={tIndex} size={24} label={tp.label} />
          <span className="truncate font-semibold">{title}</span>
        </span>
        <span className="lp-rank-cols" aria-hidden="true">
          <span>Sp</span>
          <span>{lv.short}</span>
          <span>Pkt</span>
        </span>
      </div>
      <ol className="lp-rank-rows" style={{ '--rows': table.length } as CSSProperties}>
        {table
          .map((r, pos) => ({ r, pos }))
          .sort((a, b) => a.r.t - b.r.t)
          .map(({ r, pos }) => (
            <li key={r.t} className="lp-rank-row" style={{ '--pos': pos } as CSSProperties} aria-label={`Platz ${any ? r.rank : pos + 1}: ${teamName(tp, r.t)}, ${r.sp} Spiele, ${r.pts} Punkte`}>
              <span className="display lp-rank-place">{any ? r.rank : '–'}</span>
              <span className="lp-rank-name">{shortTeam(teamName(tp, r.t))}</span>
              <span className="lp-rank-cols num" aria-hidden="true">
                <span>{r.sp}</span>
                <span>
                  {r.f[0]}:{r.a[0]}
                </span>
                <span className="display lp-rank-pts">{r.pts}</span>
              </span>
            </li>
          ))}
      </ol>
    </div>
  );
}

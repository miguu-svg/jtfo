/**
 * Ergebnisse eintragen und Tabellen sehen: Bausteine für Schritt 5 „Turnierverlauf“.
 * Je Spiel: Ergebnis, Fairness-Noten, Fair-Play-Mannschaft und die Bemerkung aus dem Spielbericht.
 */
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Panel, tColor } from './kit';
import { CheckDraw, ProgressRing } from './fx';
import { Podium } from './Podium';
import { shortTeam, type PlanRow } from '../engine/view';
import { resultSlots, resultState, runningText, teamName, type Resolved, type TableRow } from '../engine/plan';
import { jtNorm } from '../engine/core/standings-core.js';
import { coreScoring, tiebreakLabel } from '../engine/rules';
import { fmtTime } from '../engine/time';
import type { RawResult, TournamentPlan } from '../engine/types';
import './run.css';

const LETTER = 'abcdefghijkl';

/* ------------------------------------------------------------------ */
/* Ansagen für Screenreader                                            */
/* ------------------------------------------------------------------ */

/**
 * Eine einzige Region, die dauerhaft im Dokument steht. Zeilen melden hier, was sich durch eine Eingabe
 * geändert hat (Fehler, Wertung) – nur bei einem Zustandswechsel, nicht bei jedem Tastendruck.
 */
const liveNode: { el: HTMLElement | null; timer: number } = { el: null, timer: 0 };
function say(text: string) {
  const el = liveNode.el;
  if (!el) return;
  window.clearTimeout(liveNode.timer);
  // Erst leeren, dann setzen: So wird auch derselbe Text ein zweites Mal vorgelesen.
  el.textContent = '';
  liveNode.timer = window.setTimeout(() => {
    el.textContent = text;
  }, 60);
}
/** Feste Funktion, damit React die Region nur beim Ein- und Ausbau meldet, nicht bei jedem Neuzeichnen. */
const bindLive = (el: HTMLElement | null) => {
  liveNode.el = el;
  return () => {
    window.clearTimeout(liveNode.timer);
    if (liveNode.el === el) liveNode.el = null;
  };
};
export function LiveRegion() {
  return <p className="sr-only" role="status" ref={bindLive} />;
}

/* ------------------------------------------------------------------ */
/* Ergebniseingabe                                                     */
/* ------------------------------------------------------------------ */

interface Described {
  /** id des Hinweises unter der Paarung, falls einer steht */
  describedBy?: string;
  invalid?: boolean;
}

function ScoreBox({ id, value, onChange, label, small, disabled, describedBy, invalid }: { id: string; value: number | null | undefined; onChange: (v: number | null) => void; label: string; small?: boolean; disabled?: boolean } & Described) {
  return (
    <input
      id={id}
      name={id}
      autoComplete="off"
      className={`score ${small ? 'score-sm' : ''}`}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={3}
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      disabled={disabled}
      value={value ?? ''}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        // Eingabetaste springt ins nächste Ergebnisfeld – schnelles Eintragen am Kampfgericht
        if (e.key !== 'Enter') return;
        const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('input.score:not(:disabled)'));
        const next = boxes[boxes.indexOf(e.currentTarget) + 1];
        if (next) {
          e.preventDefault();
          next.focus();
        }
      }}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '');
        onChange(digits === '' ? null : Number(digits));
      }}
    />
  );
}

function Pair({ row, i, small, labels, disabled, caption, describedBy, invalid }: { row: PlanRow; i: number; small?: boolean; labels: [string, string]; disabled?: boolean; caption?: string } & Described) {
  const { state, dispatch } = useStore();
  const raw: RawResult = state.results[row.m.id] ?? [];
  const set = (index: number) => (value: number | null) => dispatch({ type: 'result', matchId: row.m.id, index, value });
  return (
    <span className="inline-flex flex-col items-center">
      <span className="inline-flex items-center gap-1.5">
        <ScoreBox id={`r-${row.m.id}-${i}`} small={small} value={raw[i]} onChange={set(i)} label={labels[0]} disabled={disabled} describedBy={describedBy} invalid={invalid} />
        <span className="display text-xl text-ink-3" aria-hidden="true">
          :
        </span>
        <ScoreBox id={`r-${row.m.id}-${i + 1}`} small={small} value={raw[i + 1]} onChange={set(i + 1)} label={labels[1]} disabled={disabled} describedBy={describedBy} invalid={invalid} />
      </span>
      {caption && <span className="mt-1 text-xs font-medium text-ink-3">{caption}</span>}
    </span>
  );
}

/** Unentschieden in der Finalrunde: Dann kommt ein zweites Feldpaar für den Entscheid dazu. */
function koDrawn(row: PlanRow, raw: RawResult): boolean {
  return row.tp.rules.sport.scoring === 'goals' && row.m.phase === 'ko' && raw[0] != null && raw[1] != null && raw[0] === raw[1];
}

function ScoreInputs({ row, describedBy, invalid }: { row: PlanRow } & Described) {
  const { state } = useStore();
  const tp = row.tp;
  const ko = row.m.phase === 'ko';
  const open = ko && (row.pair.ai < 0 || row.pair.bi < 0);
  const raw: RawResult = state.results[row.m.id] ?? [];
  const type = tp.rules.sport.scoring;
  const who = (what: string): [string, string] => [`${what} ${row.pair.a}`, `${what} ${row.pair.b}`];

  if (type === 'sets') {
    const sets = resultSlots(tp, ko) / 2;
    return (
      <span className="flex flex-wrap justify-end gap-x-2.5 gap-y-2">
        {Array.from({ length: sets }, (_, s) => (
          <Pair key={s} row={row} i={s * 2} small labels={who(`${s + 1}. Satz`)} disabled={open} caption={`${s + 1}. Satz`} describedBy={describedBy} invalid={invalid} />
        ))}
      </span>
    );
  }
  if (type === 'agg') {
    return (
      <span className="flex flex-wrap justify-end gap-x-2.5 gap-y-2">
        {tp.rules.sport.levels.map((lv, k) => (
          <Pair key={k} row={row} i={k * 2} small labels={who(lv.name)} disabled={open} caption={lv.name} describedBy={describedBy} invalid={invalid} />
        ))}
      </span>
    );
  }
  const drawn = koDrawn(row, raw);
  return (
    <span className="flex flex-wrap items-start justify-end gap-x-3 gap-y-2">
      <Pair row={row} i={0} labels={who(tp.rules.sport.levels[0].name)} disabled={open} describedBy={describedBy} invalid={invalid} />
      {drawn && <Pair row={row} i={2} small labels={who(tp.rules.sport.manualLabel)} caption={tp.rules.sport.manualLabel} describedBy={describedBy} invalid={invalid} />}
    </span>
  );
}

/** Fairness-Note einer Mannschaft: 1 (sehr fair) bis 5 (unfair), wie auf der Schiedsrichterkarte. Erneuter Klick löscht. */
function FairNote({ matchId, side, team }: { matchId: string; side: 0 | 1; team: string }) {
  const { state, dispatch } = useStore();
  const value = state.fairness?.[matchId]?.[side] ?? null;
  const set = (v: number | null) => dispatch({ type: 'fairness', matchId, side, value: v });
  const move = (e: ReactKeyboardEvent<HTMLButtonElement>, n: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = Math.max(1, Math.min(5, n + d));
    set(next);
    (e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next - 1])?.focus();
  };
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-sm text-ink-2" title={team}>
        {team}
      </span>
      <span className="inline-flex shrink-0 gap-1" role="radiogroup" aria-label={`Fairness ${team}, 1 sehr fair bis 5 unfair`}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (value === null && n === 1) ? 0 : -1}
              className="fair-note num"
              data-on={on || undefined}
              title={n === 1 ? '1: sehr fair' : n === 5 ? '5: unfair' : String(n)}
              onClick={() => set(on ? null : n)}
              onKeyDown={(e) => move(e, value ?? 0)}
            >
              {n}
            </button>
          );
        })}
      </span>
    </span>
  );
}

/** Fair-Play-Mannschaft dieses Spiels: eine der beiden oder keine, wie auf der Schiedsrichterkarte. Erneuter Klick hebt die Wahl auf. */
function FairPick({ row }: { row: PlanRow }) {
  const { state, dispatch } = useStore();
  const value = state.fairPick?.[row.m.id];
  const set = (v: 0 | 1 | null) => dispatch({ type: 'fairPick', matchId: row.m.id, value: v });
  const teams: [string, string] = [row.pair.a, row.pair.b];
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span id={`fp-${row.m.id}`} className="text-sm text-ink-2">
        Fair-Play-Mannschaft
      </span>
      <span className="inline-flex min-w-0 flex-wrap gap-1.5" role="radiogroup" aria-labelledby={`fp-${row.m.id}`}>
        {teams.map((t, i) => {
          const side = i as 0 | 1;
          const on = value === side;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={on}
              className="fair-pick"
              data-on={on || undefined}
              title={on ? `${t}: Wahl aufheben` : `${t} als Fair-Play-Mannschaft wählen`}
              onClick={() => set(on ? null : side)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const other = (1 - side) as 0 | 1;
                set(other);
                (e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[other])?.focus();
              }}
              tabIndex={on || (value === undefined && i === 0) ? 0 : -1}
            >
              {on && <Icon name="check" size={13} strokeWidth={3} />}
              <span className="min-w-0 truncate">{shortTeam(t)}</span>
            </button>
          );
        })}
      </span>
    </span>
  );
}

export function ResultRow({ row }: { row: PlanRow }) {
  const { state } = useStore();
  const raw = state.results[row.m.id];
  const st = resultState(row.tp, row.m, raw);
  const ko = row.m.phase === 'ko';
  const open = ko && (row.pair.ai < 0 || row.pair.bi < 0);
  const out = st === 'valid' ? (jtNorm(coreScoring(row.tp.rules), raw, ko)?.out ?? 0) : 0;
  const inputs = useRef<HTMLSpanElement>(null);
  // Satz- und Begegnungsergebnisse brauchen die ganze Zeilenbreite; Tore passen neben die Paarung.
  // Bei einem Unentschieden in der Finalrunde kommt ein zweites Feldpaar dazu: Dann auch dort die volle Breite.
  const wide = row.tp.rules.sport.scoring !== 'goals' || koDrawn(row, raw ?? []);

  let hint = '';
  if (open) hint = 'Die Gegner stehen fest, sobald die Spiele davor gewertet sind.';
  else if (st === 'invalid') hint = ko ? `Unentschieden: Trage das Ergebnis aus ${row.tp.rules.sport.manualLabel} ein.` : 'Ein Unentschieden ist nach diesen Regeln nicht möglich.';
  else if (st === 'partial') hint = row.tp.rules.sport.scoring === 'sets' ? `Noch nicht vollständig: ${row.tp.rules.params.setsToWin} Gewinnsätze.` : 'Noch nicht vollständig.';
  const hintId = `h-${row.m.id}`;
  const title = `Spiel ${row.nr}, ${row.pair.a} gegen ${row.pair.b}`;
  // Zwischenstand, den ein Helfer am Feld gemeldet hat (gilt, bis ein Ergebnis eingetragen ist)
  const fromField = st === 'empty' ? runningText(row.tp, state.running?.[row.m.id]) : '';

  // Ungültig geworden: die Eingabe schüttelt sich einmal. Die Felder selbst bleiben stehen, damit der Fokus bleibt.
  // Wer gerade in dieser Zeile tippt, hört den Wechsel: Fehler mit Erklärung, sonst die Wertung.
  const prevSt = useRef(st);
  const text = useRef({ hint, title });
  text.current = { hint, title };
  useEffect(() => {
    inputs.current?.classList.toggle('shake', st === 'invalid');
    const before = prevSt.current;
    prevSt.current = st;
    if (before === st || !inputs.current?.contains(document.activeElement)) return;
    if (st === 'invalid') say(`${text.current.title}: ${text.current.hint}`);
    else if (st === 'valid') say(`${text.current.title}: gewertet.`);
  }, [st]);

  const side = (name: string, won: boolean, lost: boolean) => (
    <span className={won ? 'font-semibold text-ink' : lost ? 'font-medium text-ink-2' : open ? 'font-medium text-ink-3' : 'font-semibold'}>{name}</span>
  );

  return (
    <li className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 border-t border-line py-3.5 first:border-t-0 first:pt-1 ${wide ? '' : 'sm:grid-cols-[auto_minmax(0,1fr)_auto]'}`}>
      <span className="flex items-center gap-2.5 self-start pt-0.5">
        <span className={`display num w-[3.5rem] text-[1.45rem] ${open ? 'text-ink-3' : ''}`}>{fmtTime(row.item.start)}</span>
        <Bib index={row.tp.index} size={30} label={row.tp.label} />
      </span>
      <span className="min-w-0 leading-snug">
        <span className="block">
          {side(row.pair.a, out > 0, out < 0)} <span className="text-ink-3">gegen</span> {side(row.pair.b, out < 0, out > 0)}
        </span>
        <span className="mt-0.5 block text-sm text-ink-3">
          Spiel {row.nr}, {row.courtLabel}, {row.m.label}
        </span>
        {fromField && (
          <span className="chip chip-check mt-1.5">
            läuft, vom Feld gemeldet: <span className="num">{fromField}</span>
          </span>
        )}
        {wide && st === 'valid' && (
          <span className="chip chip-ok pop mt-1.5">
            <Icon name="check" size={13} strokeWidth={3} />
            gewertet
          </span>
        )}
        {hint && (
          <span id={hintId} className="mt-1 flex items-start gap-1.5 text-sm font-medium" style={{ color: st === 'invalid' ? 'var(--bad)' : 'var(--ink-2)' }}>
            {st === 'invalid' && (
              <span className="mt-px shrink-0">
                <Icon name="alert" size={16} />
              </span>
            )}
            <span>{hint}</span>
          </span>
        )}
      </span>
      <span className={`col-span-2 flex items-center justify-end gap-2 ${wide ? '' : 'sm:col-span-1'}`}>
        {!wide && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true">
            {st === 'valid' && (
              <span className="pop inline-flex h-6 w-6 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--ok) 16%, transparent)', color: 'var(--ok)' }}>
                <Icon name="check" size={14} strokeWidth={3} />
              </span>
            )}
          </span>
        )}
        <span ref={inputs} className="inline-flex" role="group" aria-label={title}>
          <ScoreInputs row={row} describedBy={hint ? hintId : undefined} invalid={st === 'invalid'} />
        </span>
        {st === 'valid' && !wide && <span className="sr-only">Ergebnis gewertet</span>}
      </span>
      {/* Fairness wie auf der Schiedsrichterkarte: sobald das Spiel eingetragen ist oder schon Noten oder eine Wahl vorliegen */}
      {!open && (st !== 'empty' || state.fairness?.[row.m.id] || state.fairPick?.[row.m.id] !== undefined) && (
        <span className="col-span-full grid gap-y-1.5 rounded-[12px] px-3 py-2" style={{ background: 'var(--surface-2)' }}>
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Fairness</span>
          <FairNote matchId={row.m.id} side={0} team={row.pair.a} />
          <FairNote matchId={row.m.id} side={1} team={row.pair.b} />
          <FairPick row={row} />
        </span>
      )}
      {state.cardNotes?.[row.m.id] && (
        <span className="col-span-full flex items-start gap-2 rounded-[12px] px-3 py-2 text-sm" style={{ background: 'var(--hot-soft, var(--surface-2))' }}>
          <span className="mt-px shrink-0" style={{ color: 'var(--hot-ink, var(--ink-2))' }}>
            <Icon name="file" size={16} />
          </span>
          <span className="min-w-0">
            <span className="font-semibold">Bemerkung aus dem Spielbericht: </span>
            <span className="break-words">{state.cardNotes[row.m.id]}</span>
          </span>
        </span>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Tabellen                                                            */
/* ------------------------------------------------------------------ */

function SubHead({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h4 className="text-[0.9375rem] font-semibold">{children}</h4>
      {aside}
    </div>
  );
}

function GroupTable({ tp, res, g }: { tp: TournamentPlan; res: Resolved; g: number }) {
  const { state, dispatch } = useStore();
  const rows: TableRow[] = res.tables[g];
  const sport = tp.rules.sport;
  const p = tp.rules.params;
  const any = rows.some((r) => r.sp > 0);
  const done = res.done[g];
  const tied = done ? rows.filter((r) => r.tied) : [];
  const manual = state.manual[tp.cfg.id] ?? {};
  // Eingetragene Entscheide bleiben sichtbar, damit sie sich korrigieren lassen.
  const deciders = done ? rows.filter((r) => r.tied || manual[r.t] != null) : [];
  const grouped = tp.structure.groups.length > 1;

  // Entsteht durch eine Eingabe ein Gleichstand nach allen Kriterien, erscheinen unter der Tabelle neue Felder.
  // Wer gerade ein Ergebnis tippt, erfährt davon; beim Simulieren oder Laden bleibt es still.
  const needsDecider = tied.length > 1;
  const hadDecider = useRef(needsDecider);
  const deciderText = useRef('');
  deciderText.current = `${grouped ? `${tp.structure.groupNames[g]}, ` : ''}${tp.label}: Gleichstand nach allen Kriterien. Es entscheidet: ${sport.manualLabel}. Trage die Reihenfolge unter der Tabelle ein.`;
  useEffect(() => {
    const before = hadDecider.current;
    hadDecider.current = needsDecider;
    const a = document.activeElement;
    const typing = a instanceof HTMLInputElement && (a.classList.contains('score') || a.dataset.score === 'true') && !a.id.startsWith('man-');
    if (needsDecider && !before && typing) say(deciderText.current);
  }, [needsDecider]);

  // Welche Kriterien haben punktgleiche Teams getrennt?
  const notes: string[] = [];
  const byPts = new Map<number, TableRow[]>();
  rows.filter((r) => r.sp > 0).forEach((r) => byPts.set(r.pts, [...(byPts.get(r.pts) ?? []), r]));
  byPts.forEach((list) => {
    if (list.length < 2) return;
    const decs = Array.from(new Set(list.filter((r) => !r.tied && r.dec > 0).map((r) => r.dec))).sort((a, b) => a - b);
    if (!decs.length) return;
    notes.push(`${list.map((r) => teamName(tp, r.t)).join(', ')}: punktgleich, entschieden durch ${decs.map((d) => `${LETTER[d]}) ${tiebreakLabel(sport, p.tiebreakers[d])}`).join(' und ')}.`);
  });

  return (
    <div className="min-w-0">
      <SubHead aside={done ? <span className="chip chip-src">abgeschlossen</span> : undefined}>{grouped ? tp.structure.groupNames[g] : 'Tabelle'}</SubHead>
      <div className="inset scroll-x px-1.5 py-1" tabIndex={0} role="region" aria-label={`Tabelle ${tp.structure.groups.length > 1 ? tp.structure.groupNames[g] : tp.label}, seitlich scrollbar`}>
        <table className="table">
          <caption className="sr-only">
            {grouped ? tp.structure.groupNames[g] : 'Tabelle'}, {tp.label}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="l" style={{ width: 52 }}>
                Platz
              </th>
              <th scope="col" className="l">
                Mannschaft
              </th>
              <th scope="col">
                <abbr title="Spiele" className="no-underline">
                  Sp
                </abbr>
              </th>
              <th scope="col">
                <abbr title="Siege" className="no-underline">
                  S
                </abbr>
              </th>
              {p.allowDraw && (
                <th scope="col">
                  <abbr title="Unentschieden" className="no-underline">
                    U
                  </abbr>
                </th>
              )}
              <th scope="col">
                <abbr title="Niederlagen" className="no-underline">
                  N
                </abbr>
              </th>
              {sport.levels.map((lv) => (
                <th key={lv.name} scope="colgroup" colSpan={2}>
                  {lv.name}
                </th>
              ))}
              <th scope="col">Punkte</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const first = any && r.rank === 1;
              return (
                <tr key={r.t} className="hover:bg-surface-3">
                  <td className="l">
                    <span className="inline-flex items-baseline gap-0.5">
                      <span className="display flex h-8 w-8 items-center justify-center rounded-full text-[1.25rem]" style={first ? { background: tColor(tp.index), color: 'var(--on-t)' } : { color: any ? 'var(--ink)' : 'var(--ink-3)' }}>
                        {any ? r.rank : '–'}
                      </span>
                      {any && r.tied && done && (
                        <span className="font-semibold" style={{ color: 'var(--accent-ink)' }} title="Gleichstand nach allen Kriterien">
                          *
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="l wrapcell" style={{ fontWeight: first ? 600 : 500 }}>
                    {teamName(tp, r.t)}
                  </td>
                  <td>{r.sp}</td>
                  <td>{r.w}</td>
                  {p.allowDraw && <td>{r.d}</td>}
                  <td>{r.l}</td>
                  {sport.levels.map((lv, k) => [
                    <td key={`${lv.name}-v`}>
                      {r.f[k]}:{r.a[k]}
                    </td>,
                    <td key={`${lv.name}-d`} className="text-ink-3">
                      {r.f[k] - r.a[k] > 0 ? '+' : ''}
                      {r.f[k] - r.a[k]}
                    </td>,
                  ])}
                  <td className="display text-[1.35rem]">{sport.pointsAsRatio ? `${r.pts}:${r.pa}` : r.pts}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {notes.map((n, i) => (
        <p key={i} className="mt-2 flex items-start gap-1.5 text-sm text-ink-2">
          <span className="mt-0.5 shrink-0 text-ink-3">
            <Icon name="info" size={15} />
          </span>
          <span>{n}</span>
        </p>
      ))}
      {deciders.length > 1 && (
        <div className="mt-3 rounded-[14px] p-3.5" style={{ background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px var(--accent-ink)' }}>
          <p className="text-sm font-semibold">{tied.length > 1 ? `* Gleichstand nach allen Kriterien. Es entscheidet: ${sport.manualLabel}.` : `Reihenfolge nach ${sport.manualLabel} eingetragen.`}</p>
          <p className="mb-2.5 text-sm text-ink-2">{tied.length > 1 ? 'Trage die Reihenfolge ein, 1 steht vorn.' : 'Du kannst die Reihenfolge hier ändern, 1 steht vorn.'}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {deciders.map((r) => (
              <label key={r.t} className="flex min-h-11 items-center gap-2 text-sm font-medium">
                <input
                  id={`man-${tp.cfg.id}-${r.t}`}
                  name={`man-${tp.cfg.id}-${r.t}`}
                  autoComplete="off"
                  className="score score-sm"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={2}
                  value={manual[r.t] ?? ''}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, '');
                    dispatch({ type: 'manual', tId: tp.cfg.id, team: r.t, value: d === '' ? null : Number(d) });
                  }}
                />
                {teamName(tp, r.t)}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function TournamentResult({ tp, res, rows, i, reveal }: { tp: TournamentPlan; res: Resolved; rows: PlanRow[]; i: number; reveal: boolean }) {
  const kos = rows.filter((r) => r.tp.cfg.id === tp.cfg.id && r.m.phase === 'ko');
  const decided = res.places.length > 0 && res.places.every((pl) => pl.t >= 0);
  const complete = res.played === res.total && res.total > 0;
  return (
    <Panel
      i={i}
      reveal={reveal}
      title={
        <span className="flex min-w-0 items-center gap-3">
          <Bib index={tp.index} size={42} label={tp.label} />
          <span className="min-w-0">
            <span className="block truncate">{tp.label}</span>
            <span className="num block text-sm font-normal tracking-normal text-ink-2" style={{ fontFamily: 'var(--font-text)' }}>
              {res.played} von {res.total} Spielen gewertet
            </span>
          </span>
        </span>
      }
      action={
        <ProgressRing value={res.total ? res.played / res.total : 0} size={54} stroke={5} color={tColor(tp.index)} label={`${res.played} von ${res.total} Spielen gewertet`}>
          {complete ? (
            <span style={{ color: tColor(tp.index) }}>
              <CheckDraw size={22} />
            </span>
          ) : (
            <span className="display num text-[1.25rem]">{res.played}</span>
          )}
        </ProgressRing>
      }
    >
      <div className="flex flex-col gap-6">
        {tp.structure.groups.map((_, g) => (
          <GroupTable key={g} tp={tp} res={res} g={g} />
        ))}

        {kos.length > 0 && (
          <div>
            <SubHead>Finalrunde</SubHead>
            <ul className="inset px-3.5">
              {kos.map((r) => {
                const st = res.ko[r.m.koId as string];
                const winner = st && st.w >= 0 ? st.w : -1;
                const pending = r.pair.ai < 0 || r.pair.bi < 0;
                return (
                  <li key={r.m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-t border-line py-2.5 text-sm first:border-t-0">
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.m.label}</span>
                      <span className="block" style={pending ? { color: 'var(--ink-3)' } : undefined}>
                        <span className={winner >= 0 && winner === r.pair.ai ? 'font-semibold' : ''}>{r.pair.a}</span> <span className="text-ink-3">gegen</span> <span className={winner >= 0 && winner === r.pair.bi ? 'font-semibold' : ''}>{r.pair.b}</span>
                      </span>
                    </span>
                    {winner >= 0 ? (
                      <span className="chip chip-ok pop max-w-[9.5rem] sm:max-w-[14rem]" title={`Sieger: ${teamName(tp, winner)}`}>
                        <Icon name="trophy" size={13} strokeWidth={2.2} />
                        <span className="sr-only">Sieger: </span>
                        <span className="truncate">{shortTeam(teamName(tp, winner))}</span>
                      </span>
                    ) : (
                      <span className="num whitespace-nowrap text-ink-3">{fmtTime(r.item.start)} Uhr</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <Podium tp={tp} res={res} />

        <div>
          <SubHead
            aside={
              decided ? (
                <span className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--ok)' }}>
                  <Icon name="check" size={16} strokeWidth={2.6} />
                  Alle Plätze stehen fest
                </span>
              ) : undefined
            }
          >
            Endplatzierung
          </SubHead>
          <ol className="grid gap-x-8 sm:grid-cols-2">
            {res.places.map((pl, k) => (
              <li key={k} className="flex items-baseline gap-3 border-t border-line py-2">
                <span className="display num w-9 shrink-0 text-right text-[1.6rem]" style={{ color: pl.t >= 0 && pl.p <= 3 ? tColor(tp.index) : pl.t >= 0 ? 'var(--ink)' : 'var(--ink-3)' }}>
                  {pl.p}.
                </span>
                <span className={`min-w-0 ${pl.t >= 0 ? 'font-semibold' : 'text-ink-3'}`}>{pl.t >= 0 ? teamName(tp, pl.t) : 'offen'}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Panel>
  );
}


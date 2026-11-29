/**
 * Zeitplan von Hand ändern: Feld und Anfangszeit eines Spiels, zwei Spiele tauschen, Spiele
 * gleichzeitig legen, Verzug auf einem Feld nachtragen. Alles mit Tippen bedienbar (Tablet, Handy).
 * Die Änderungen liegen als schedEdits im Zustand; der Store legt sie auf den errechneten Plan.
 */
import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Panel, Segmented, Select, type Option } from './kit';
import { planRows, type PlanRow } from '../engine/view';
import { resultState } from '../engine/plan';
import { editFor, freeCourt, type SchedConflict } from '../engine/schedEdits';
import { fmtTime, toMin } from '../engine/time';
import { reducedMotion } from './uiState';
import type { SchedEdit } from '../engine/types';

type Notify = (msg: string, undo?: boolean) => void;
type Scope = 'open' | 'all';

const DAY = 24 * 60;

/** "09:05" aus Minuten seit Mitternacht (für <input type="time">). */
const hhmm = (min: number) => {
  const m = ((Math.round(min) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

function ConflictLine({ c, onShow }: { c: SchedConflict; onShow?: () => void }) {
  const bad = c.severity === 'bad';
  return (
    <li className="flex items-start gap-2 text-sm">
      <span className="mt-px shrink-0" style={{ color: bad ? 'var(--bad)' : 'var(--warn)' }}>
        <Icon name="alert" size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="sr-only">{bad ? 'Konflikt: ' : 'Warnung: '}</span>
        {c.text}
      </span>
      {onShow && (
        <button type="button" className="tap shrink-0 text-sm font-semibold underline underline-offset-4" onClick={onShow}>
          Zeigen
        </button>
      )}
    </li>
  );
}

export function ScheduleEditor({ notify, mode }: { notify: Notify; mode: 'run' | 'plan' }) {
  const { state, dispatch, plans, schedule, baseSchedule, conflicts, resolved } = useStore();
  const venue = state.venue;
  const rows = useMemo(() => planRows(venue, plans, schedule, resolved), [venue, plans, schedule, resolved]);
  const [scope, setScope] = useState<Scope>(mode === 'run' ? 'open' : 'all');
  const [filter, setFilter] = useState<string>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  // In der Planung ist die Liste eingeklappt, bis jemand verlegen will (oder schon verlegt hat).
  const [expanded, setExpanded] = useState(mode === 'run');

  const edited = new Set(schedule.edited ?? []);
  const byMatch = useMemo(() => {
    const map = new Map<string, SchedConflict[]>();
    conflicts.forEach((c) => c.matchIds.forEach((id) => map.set(id, [...(map.get(id) ?? []), c])));
    return map;
  }, [conflicts]);
  const done = (r: PlanRow) => resultState(r.tp, r.m, state.results[r.m.id]) === 'valid';
  const activeT = filter !== 'all' && plans.some((tp) => tp.cfg.id === filter) ? filter : 'all';
  const shown = rows.filter((r) => (activeT === 'all' || r.tp.cfg.id === activeT) && (scope === 'all' || !done(r) || edited.has(r.m.id) || r.m.id === openId));
  const courtName = (c: number) => venue.courtNames[c] || `Feld ${c + 1}`;
  const nCourts = Math.max(1, Math.floor(venue.courts));
  const bad = conflicts.filter((c) => c.severity === 'bad').length;
  const warn = conflicts.length - bad;
  const count = (n: number, one: string, many: string) => `${n === 1 ? 'Ein' : n} ${n === 1 ? one : many}`;
  const summary = conflicts.length === 0 ? 'Keine Konflikte.' : `${[bad ? count(bad, 'Konflikt', 'Konflikte') : '', warn ? count(warn, 'Hinweis', 'Hinweise') : ''].filter(Boolean).join(' und ')}:`;

  /** Neue Lage für ein oder mehrere Spiele festhalten; gespeichert wird nur, was vom errechneten Plan abweicht. */
  const commit = (changes: { id: string; court: number; start: number }[], label: string, coalesce?: string) => {
    const set: Record<string, SchedEdit | null> = {};
    changes.forEach((c) => {
      const b = baseSchedule.byId[c.id];
      if (b) set[c.id] = editFor(b, c.court, Math.max(0, Math.min(DAY - 1, Math.round(c.start))));
    });
    if (Object.keys(set).length) dispatch({ type: 'schedEdit', set, label, coalesce });
  };

  const show = (id: string) => {
    setExpanded(true);
    if (scope === 'open') setScope('all');
    setOpenId(id);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`se-${id}`);
      el?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      el?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus({ preventScroll: true });
    });
  };

  return (
    <Panel
      id="zeitplan-anpassen"
      reveal
      title="Zeitplan anpassen"
      action={
        edited.size > 0 ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              dispatch({ type: 'resetSchedEdits' });
              notify(`${edited.size === 1 ? 'Ein Spiel steht' : `${edited.size} Spiele stehen`} wieder wie errechnet.`);
            }}
          >
            <Icon name="reset" size={16} />
            Alle zurücksetzen
          </button>
        ) : undefined
      }
    >
      <p className="-mt-2 mb-4 max-w-[62ch] text-sm text-ink-2">
        {mode === 'run'
          ? 'Ein Feld wird früher frei, ein Spiel verzögert sich? Lege Spiele auf ein anderes Feld oder eine andere Zeit, tausche zwei Spiele oder lass Spiele gleichzeitig laufen. Handys, Vollbild und neue Ausdrucke zeigen sofort den geänderten Plan. Die Spielnummern bleiben.'
          : 'Der Planer verteilt die Spiele selbst. Hier legst du einzelne Spiele von Hand anders, zum Beispiel Spiel um Platz 3 und Finale gleichzeitig. Die Änderungen gelten weiter, auch wenn der Plan neu rechnet.'}
      </p>

      {edited.size > 0 && (
        <div className="mb-4 rounded-[14px] px-3.5 py-3" style={{ background: bad ? 'color-mix(in srgb, var(--bad) 9%, var(--surface-1))' : 'var(--surface-2)', boxShadow: 'inset 0 0 0 1px var(--line)' }} role="status">
          <p className="text-sm font-semibold">
            {edited.size === 1 ? 'Ein Spiel ist von Hand verlegt.' : `${edited.size} Spiele sind von Hand verlegt.`} {summary}
          </p>
          {conflicts.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {conflicts.slice(0, 6).map((c, k) => (
                <ConflictLine key={k} c={c} onShow={() => show(c.matchIds[c.matchIds.length - 1])} />
              ))}
              {conflicts.length > 6 && <li className="text-sm text-ink-3">und {conflicts.length - 6} weitere</li>}
            </ul>
          )}
        </div>
      )}

      {!expanded && edited.size === 0 ? (
        <button type="button" className="btn btn-ghost" aria-expanded={false} onClick={() => setExpanded(true)}>
          <Icon name="move" size={18} />
          Spiele von Hand verlegen
        </button>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Segmented
              label="Welche Spiele"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'open', label: 'noch offen' },
                { value: 'all', label: 'alle' },
              ]}
            />
            {plans.length > 1 && (
              <div className="scroll-x -my-1 min-w-0 py-1">
                <Segmented label="Turnier filtern" className="min-w-max" value={activeT} onChange={setFilter} options={[{ value: 'all', label: 'alle' }, ...plans.map((tp) => ({ value: tp.cfg.id, label: tp.short }))]} />
              </div>
            )}
          </div>

          {shown.length === 0 ? (
            <p className="rounded-[14px] px-4 py-6 text-center text-ink-2" style={{ background: 'var(--surface-2)' }}>
              Alle Spiele sind gewertet. Unter „alle“ findest du auch die beendeten.
            </p>
          ) : (
            <ol className="se-list">
              {shown.map((r) => (
                <EditRow
                  key={r.m.id}
                  row={r}
                  rows={rows}
                  open={openId === r.m.id}
                  onToggle={() => setOpenId(openId === r.m.id ? null : r.m.id)}
                  isEdited={edited.has(r.m.id)}
                  isDone={done(r)}
                  conflicts={byMatch.get(r.m.id) ?? []}
                  courtName={courtName}
                  nCourts={nCourts}
                  commit={commit}
                  notify={notify}
                  onShow={show}
                />
              ))}
            </ol>
          )}
        </>
      )}
    </Panel>
  );
}

function EditRow({
  row,
  rows,
  open,
  onToggle,
  isEdited,
  isDone,
  conflicts,
  courtName,
  nCourts,
  commit,
  notify,
  onShow,
}: {
  row: PlanRow;
  rows: PlanRow[];
  open: boolean;
  onToggle: () => void;
  isEdited: boolean;
  isDone: boolean;
  conflicts: SchedConflict[];
  courtName: (c: number) => string;
  nCourts: number;
  commit: (changes: { id: string; court: number; start: number }[], label: string, coalesce?: string) => void;
  notify: Notify;
  onShow: (id: string) => void;
}) {
  const { state, schedule, baseSchedule } = useStore();
  const it = row.item;
  const base = baseSchedule.byId[row.m.id];
  const id = row.m.id;
  const edId = `se-ed-${id}`;
  const worst = conflicts.some((c) => c.severity === 'bad') ? 'bad' : conflicts.length ? 'warn' : null;
  const [timeDraft, setTimeDraft] = useState<string | null>(null);

  const courtOptions = Array.from({ length: nCourts }, (_, c) => c).filter((c) => c + it.span <= nCourts);
  const others = rows.filter((r) => r.m.id !== id);
  const pickOptions = (forSwap: boolean): Option<string>[] => [
    { value: '', label: 'Spiel wählen …' },
    ...others
      .filter((r) => forSwap || resultState(r.tp, r.m, state.results[r.m.id]) !== 'valid')
      .map((r) => ({ value: r.m.id, label: `Spiel ${r.nr}, ${fmtTime(r.item.start)}, ${r.courtLabel}`, hint: `${r.m.phase === 'ko' ? `${r.m.label}: ` : ''}${r.pair.a} gegen ${r.pair.b}`, icon: <Bib index={r.tp.index} size={22} label={r.tp.label} /> })),
  ];

  const setCourt = (c: number) => {
    commit([{ id, court: c, start: it.start }], 'Feld geändert');
    notify(`Spiel ${row.nr} liegt jetzt auf ${courtName(c)}.`);
  };
  const setStart = (min: number) => commit([{ id, court: it.court, start: min }], 'Anfangszeit geändert', `sched-start:${id}`);

  const parallel = (otherId: string) => {
    const o = schedule.byId[otherId];
    const other = rows.find((r) => r.m.id === otherId);
    if (!o || !other) return;
    const c = freeCourt(state.venue, row.tp, schedule, it, o.start, it.court === o.court ? undefined : it.court);
    commit([{ id, court: c ?? it.court, start: o.start }], 'Spiele gleichzeitig gelegt');
    notify(c === null ? `Spiel ${row.nr} läuft jetzt gleichzeitig mit Spiel ${other.nr}. Zu dieser Zeit ist kein Feld frei; bitte Feld wählen.` : `Spiel ${row.nr} läuft jetzt gleichzeitig mit Spiel ${other.nr}, auf ${courtName(c)}.`);
  };

  const swap = (otherId: string) => {
    const o = schedule.byId[otherId];
    const other = rows.find((r) => r.m.id === otherId);
    if (!o || !other) return;
    const fit = (court: number, span: number) => Math.max(0, Math.min(court, nCourts - span));
    commit(
      [
        { id, court: fit(o.court, it.span), start: o.start },
        { id: otherId, court: fit(it.court, o.span), start: it.start },
      ],
      'Spiele getauscht',
    );
    notify(`Spiel ${row.nr} und Spiel ${other.nr} getauscht.`);
  };

  /** Dieses und alle späteren, noch offenen Spiele auf demselben Feld um d Minuten verschieben. */
  const following = rows.filter((r) => r.m.id !== id && r.item.court < it.court + it.span && it.court < r.item.court + r.item.span && r.item.start >= it.start && resultState(r.tp, r.m, state.results[r.m.id]) !== 'valid');
  const shiftFrom = (d: number) => {
    const later = [it, ...following.map((r) => r.item)];
    commit(
      later.map((o) => ({ id: o.matchId, court: o.court, start: o.start + d })),
      d > 0 ? 'Verzug eingetragen' : 'Spiele vorgezogen',
    );
    notify(`${later.length === 1 ? 'Spiel' : `${later.length} Spiele`} auf ${courtName(it.court)} ${d > 0 ? `${d} min später` : `${-d} min früher`}.`);
  };

  const reset = () => {
    if (!base) return;
    commit([{ id, court: base.court, start: base.start }], 'Spiel wie errechnet');
    notify(`Spiel ${row.nr} steht wieder wie errechnet: ${fmtTime(base.start)}, ${courtName(base.court)}.`);
  };

  const label = `Spiel ${row.nr}, ${row.pair.a} gegen ${row.pair.b}`;
  const later = following.length;

  return (
    <li id={`se-${id}`} className="se-row" data-open={open || undefined} data-tone={worst ?? undefined}>
      <div className="flex items-center gap-3">
        <span className={`display num w-[3.6rem] shrink-0 text-[1.45rem] ${isDone ? 'text-ink-3' : ''}`}>{fmtTime(it.start)}</span>
        <Bib index={row.tp.index} size={28} label={row.tp.label} />
        <span className="min-w-0 flex-1 leading-snug">
          <span className={`block truncate ${isDone ? 'text-ink-2' : 'font-semibold'}`}>
            {row.pair.a} <span className="font-normal text-ink-3">gegen</span> {row.pair.b}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-3">
            <span>
              Spiel {row.nr}, {row.courtLabel}
              {row.m.phase === 'ko' ? `, ${row.m.label}` : ''}
            </span>
            {isEdited && base && (
              <span className="chip chip-changed">
                verlegt, vorher {fmtTime(base.start)}
                {base.court !== it.court ? `, ${courtName(base.court)}` : ''}
              </span>
            )}
            {isDone && <span className="chip chip-src">gewertet</span>}
            {worst && (
              <span className="inline-flex items-center gap-1 font-semibold" style={{ color: worst === 'bad' ? 'var(--bad)' : 'var(--warn)' }}>
                <Icon name="alert" size={14} />
                {worst === 'bad' ? 'Konflikt' : 'prüfen'}
              </span>
            )}
          </span>
        </span>
        <button type="button" className="btn btn-ghost btn-sm shrink-0" aria-expanded={open} aria-controls={edId} aria-label={`${open ? 'Schließen' : 'Ändern'}: ${label}`} onClick={onToggle}>
          <Icon name={open ? 'up' : 'edit'} size={16} />
          <span className="max-sm:sr-only">{open ? 'Schließen' : 'Ändern'}</span>
        </button>
      </div>

      {open && (
        <div id={edId} role="group" aria-label={`${label} ändern`} className="se-editor">
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <div className="min-w-0">
              <span className="field-label" id={`${edId}-court`}>
                Feld
              </span>
              {courtOptions.length <= 4 ? (
                <Segmented label="Feld" className="w-full" value={String(it.court)} onChange={(v) => setCourt(Number(v))} options={courtOptions.map((c) => ({ value: String(c), label: courtName(c) }))} />
              ) : (
                <Select id={`${edId}-court-sel`} label="Feld" hideLabel value={String(it.court)} options={courtOptions.map((c) => ({ value: String(c), label: courtName(c) }))} onChange={(v) => setCourt(Number(v))} />
              )}
            </div>
            <div className="min-w-0">
              <label className="field-label" htmlFor={`${edId}-time`}>
                Beginn
              </label>
              <div className="flex items-center gap-2">
                <button type="button" className="icon-btn shrink-0" aria-label="5 Minuten früher" onClick={() => setStart(it.start - 5)}>
                  <Icon name="minus" size={18} />
                </button>
                <div className="ctl min-w-0 flex-1">
                  <input
                    id={`${edId}-time`}
                    name={`${edId}-time`}
                    className="input num"
                    type="time"
                    step={60}
                    value={timeDraft ?? hhmm(it.start)}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTimeDraft(v);
                      if (/^\d{2}:\d{2}$/.test(v)) setStart(toMin(v));
                    }}
                    onBlur={() => setTimeDraft(null)}
                  />
                </div>
                <button type="button" className="icon-btn shrink-0" aria-label="5 Minuten später" onClick={() => setStart(it.start + 5)}>
                  <Icon name="plus" size={18} />
                </button>
              </div>
            </div>
            <Select id={`${edId}-par`} label="Gleichzeitig mit" value="" options={pickOptions(false)} onChange={(v) => v && parallel(v)} hint="Übernimmt die Anfangszeit des anderen Spiels und sucht ein freies Feld." />
            <Select id={`${edId}-swap`} label="Tauschen mit" value="" options={pickOptions(true)} onChange={(v) => v && swap(v)} hint="Beide Spiele tauschen Feld und Anfangszeit." />
          </div>

          <div className="hairline mt-4 flex flex-col gap-2 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-2">
              Später oder früher auf {courtName(it.court)}: dieses {later > 0 ? `und ${later === 1 ? 'das folgende Spiel' : `die ${later} folgenden Spiele`}` : 'Spiel'}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={`Spiele auf ${courtName(it.court)} ab Spiel ${row.nr} verschieben`}>
              {[-5, 5, 10, 15].map((d) => (
                <button key={d} type="button" className="btn btn-ghost btn-sm num" onClick={() => shiftFrom(d)}>
                  {d > 0 ? `+${d}` : `−${-d}`} min
                </button>
              ))}
            </div>
          </div>

          {conflicts.length > 0 && (
            <ul className="mt-4 flex flex-col gap-1.5">
              {conflicts.map((c, k) => {
                const other = c.matchIds.find((m) => m !== id);
                return <ConflictLine key={k} c={c} onShow={other ? () => onShow(other) : undefined} />;
              })}
            </ul>
          )}

          {isEdited && (
            <button type="button" className="btn btn-ghost btn-sm mt-4" onClick={reset}>
              <Icon name="reset" size={16} />
              Wie errechnet: {base ? `${fmtTime(base.start)}, ${courtName(base.court)}` : ''}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

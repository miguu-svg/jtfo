/**
 * Die Ansicht fürs Handy: was läuft, was kommt, Ergebnisse und Tabellen.
 * LiveBoard zeigt einen Stand an (auch als Vorschau im Planer), LiveApp holt ihn laufend vom Live-Server.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AppState, TournamentPlan } from '../engine/types';
import { planTournaments, resolvePlan, resultText, runningText, teamName, type Resolved, type TableRow } from '../engine/plan';
import { scheduleWithEdits } from '../engine/schedEdits';
import { planRows, type PlanRow } from '../engine/view';
import { jtNorm } from '../engine/core/standings-core.js';
import { basisOf, coreScoring } from '../engine/rules';
import { fmtDate, fmtTime } from '../engine/time';
import { Bib, Icon, Segmented, Select, tColor, type Option } from '../ui/kit';
import { fromLiveState, isLiveState } from './snapshot';
import { appBase, pullLive, type LiveEnvelope } from './sync';
import { ThemeSwitch } from '../ui/ThemeSwitch';
import { FlashContext, FlipScore, hitWord, liveResults, useFlashes, useRowGlide, useScoreChanges } from './ticker';

export type BoardMode = 'live' | 'stale' | 'preview';
type Tab = 'now' | 'games' | 'tables';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clockMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Ein Hinweis gilt als neu, solange er jünger ist als diese Spanne. */
const FRESH_MS = 15 * 60 * 1000;

/** Hinweise der Turnierleitung: angeheftete zuerst, sonst die neuesten oben; zwei sichtbar, der Rest auf Tipp. */
function LiveNotes({ state, plans }: { state: AppState; plans: TournamentPlan[] }) {
  const [all, setAll] = useState(false);
  const notes = (state.notes ?? []).slice().sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at - a.at);
  if (!notes.length) return null;
  const shown = all ? notes : notes.slice(0, 2);
  const now = Date.now();
  return (
    <section aria-labelledby="lv-notes-h" className="mb-4">
      <h2 id="lv-notes-h" className="sr-only">
        Hinweise der Turnierleitung
      </h2>
      <ul className="flex flex-col gap-2">
        {shown.map((n) => {
          const tp = n.tId ? plans.find((t) => t.cfg.id === n.tId) : undefined;
          const fresh = now - n.at < FRESH_MS && now >= n.at;
          return (
            <li key={n.id} className="lv-note" data-pinned={n.pinned || undefined} data-fresh={fresh || undefined}>
              <span className="lv-note-icon" aria-hidden="true">
                <Icon name={n.pinned ? 'pin' : 'note'} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-line break-words font-medium leading-snug">{n.text}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                  {fresh && <span className="lv-note-new">neu</span>}
                  {tp && (
                    <span className="inline-flex items-center gap-1">
                      <Bib index={tp.index} size={16} label={tp.label} />
                      {tp.label}
                    </span>
                  )}
                  <span className="num">Turnierleitung, {stamp(n.at)} Uhr</span>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {notes.length > 2 && (
        <button type="button" className="btn btn-ghost btn-sm mt-2 w-full" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Weniger Hinweise' : `Alle ${notes.length} Hinweise`}
          <Icon name={all ? 'up' : 'down'} size={16} />
        </button>
      )}
    </section>
  );
}

/** Sieger eines Spiels: 1 = erstgenannt, -1 = zweitgenannt, 0 = unentschieden, null = offen. */
function outcome(row: PlanRow, state: AppState): number | null {
  const n = jtNorm(coreScoring(row.tp.rules), state.results[row.m.id], row.m.phase === 'ko');
  return n ? n.out : null;
}

function ModeBadge({ mode, updatedAt }: { mode: BoardMode; updatedAt?: number }) {
  const color = mode === 'live' ? 'var(--live)' : mode === 'stale' ? 'var(--warn)' : 'var(--ink-3)';
  const text = mode === 'live' ? 'Live' : mode === 'stale' ? 'Keine Verbindung' : 'Vorschau';
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-semibold" role="status">
      <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
        {mode === 'live' && <span className="live-ping absolute inset-0 rounded-full" style={{ background: color }} />}
        <span className="absolute inset-0 rounded-full" style={{ background: color }} />
      </span>
      <span className="num whitespace-nowrap">
        {text}
        {updatedAt ? `, Stand ${stamp(updatedAt)} Uhr` : ''}
      </span>
    </span>
  );
}

/** Eine Paarung mit Ergebnis; der Sieger steht fett. */
function Match({ row, state, compact }: { row: PlanRow; state: AppState; compact?: boolean }) {
  const out = outcome(row, state);
  const text = resultText(row.tp, row.m, state.results[row.m.id]);
  // Zwischenstand vom Feld: gilt, solange kein Endstand eingetragen ist
  const live = text ? '' : runningText(row.tp, state.running?.[row.m.id]);
  const open = row.pair.ai < 0 || row.pair.bi < 0;
  // gerade gefallen: Zeile leuchtet, die Mannschaft bekommt ein Schild
  const hit = useFlashes().get(row.m.id);
  const badge = <span className="goal-badge ml-2 align-middle">{hitWord(row.tp.cfg.sport)}</span>;
  const side = (name: string, won: boolean, extra?: ReactNode) => (
    <span style={{ overflowWrap: 'anywhere' }} className={`block ${won ? 'font-semibold text-ink' : out !== null ? 'text-ink-2' : open ? 'text-ink-2' : 'font-medium text-ink'}`}>
      {name}
      {extra}
    </span>
  );
  return (
    <div className={`grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 ${hit ? 'goal-row' : ''}`}>
      <span className={`display num ${compact ? 'w-[3.4rem] text-[1.25rem]' : 'w-[3.9rem] text-[1.45rem]'}`}>{fmtTime(row.item.start)}</span>
      <Bib index={row.tp.index} size={compact ? 26 : 30} label={row.tp.label} />
      <span className="min-w-0 leading-snug">
        {side(row.pair.a, out === 1, hit === 'a' ? badge : null)}
        {side(row.pair.b, out === -1, hit === 'b' ? badge : null)}
        <span className="block truncate text-[0.8125rem] text-ink-3">
          {live && <span className="mr-1.5 font-semibold text-accent-ink">läuft,</span>}
          {row.courtLabel}, {row.m.phase === 'ko' ? row.m.label : row.tp.short}
        </span>
      </span>
      <span className="display num shrink-0 text-right text-[1.45rem]" style={{ color: text ? 'var(--ink)' : live ? 'var(--accent-ink)' : 'var(--ink-3)' }}>
        {text || live ? <FlipScore text={(text || live).split(' (')[0].split(', ').pop() as string} /> : '–:–'}
      </span>
      {text.includes('(') && <span className="col-span-4 mt-0.5 truncate pl-[calc(3.9rem+30px+1.5rem)] text-[0.8125rem] text-ink-3">{text.slice(text.indexOf('(') + 1, -1)}</span>}
    </div>
  );
}

function NowView({ state, rows, courts }: { state: AppState; rows: PlanRow[]; courts: number }) {
  const today = state.venue.date === todayIso();
  const now = clockMin();
  const done = (r: PlanRow) => outcome(r, state) !== null;
  const recent = rows.filter(done).slice(-3).reverse();
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: courts }, (_, c) => {
        const here = rows.filter((r) => r.item.court <= c && c < r.item.court + r.item.span);
        // "läuft": ein Helfer meldet einen Zwischenstand, sonst entscheidet die Uhr
        const running = here.find((r) => !done(r) && runningText(r.tp, state.running?.[r.m.id])) ?? (today ? here.find((r) => r.item.start <= now && now < r.item.end && !done(r)) : undefined);
        const current = running ?? here.find((r) => !done(r));
        const next = current ? here.find((r) => r.item.start > current.item.start && !done(r)) : undefined;
        return (
          <section key={c} className="panel p-4" aria-label={state.venue.courtNames[c]}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="panel-h text-[1.3rem]">{state.venue.courtNames[c] ?? `Feld ${c + 1}`}</h3>
              <span className={`chip ${running ? 'chip-check' : 'chip-src'}`}>{running ? 'läuft' : current ? 'als Nächstes' : 'beendet'}</span>
            </div>
            {current ? <Match row={current} state={state} /> : <p className="text-ink-2">Auf diesem Feld sind alle Spiele gewertet.</p>}
            {next && (
              <p className="hairline mt-3 truncate pt-3 text-sm text-ink-2">
                Danach <span className="num font-semibold text-ink">{fmtTime(next.item.start)}</span>: {next.pair.a} gegen {next.pair.b}
              </p>
            )}
          </section>
        );
      })}
      {recent.length > 0 && (
        <section className="panel p-4">
          <h3 className="panel-h mb-3 text-[1.3rem]">Zuletzt gewertet</h3>
          <ul className="flex flex-col gap-3">
            {recent.map((r) => (
              <li key={r.m.id}>
                <Match row={r} state={state} compact />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function GamesView({ state, rows, team }: { state: AppState; rows: PlanRow[]; team: string }) {
  const shown = team ? rows.filter((r) => `${r.tp.cfg.id}|${r.pair.ai}` === team || `${r.tp.cfg.id}|${r.pair.bi}` === team) : rows;
  if (!shown.length) return <p className="panel p-4 text-ink-2">Für diese Mannschaft stehen noch keine Spiele fest.</p>;
  return (
    <ol className="panel flex flex-col px-4">
      {shown.map((r) => (
        <li key={r.m.id} className="border-t border-line py-3 first:border-t-0">
          <Match row={r} state={state} />
        </li>
      ))}
    </ol>
  );
}

/** Staffeltabelle; rücken Mannschaften auf, gleiten die Zeilen an ihren neuen Platz. */
function GroupTable({ tp, rows, team, short, playing }: { tp: TournamentPlan; rows: TableRow[]; team: string; short: string; playing: Set<number> }) {
  const body = useRef<HTMLTableSectionElement>(null);
  useRowGlide(body, rows.map((r) => r.t).join(','));
  const any = rows.some((r) => r.sp > 0);
  return (
    <table className="table">
      <thead>
        <tr>
          <th className="l" style={{ width: 34 }}>
            Pl.
          </th>
          <th className="l">Mannschaft</th>
          <th>Sp</th>
          <th>{short}</th>
          <th>Pkt</th>
        </tr>
      </thead>
      <tbody ref={body}>
        {rows.map((r) => {
          const mine = team === `${tp.cfg.id}|${r.t}`;
          return (
            <tr key={r.t} data-key={r.t} style={mine ? { background: 'var(--accent-soft)' } : undefined}>
              <td className="l display text-[1.2rem]">{any ? r.rank : ''}</td>
              <td className="l wrapcell font-semibold" style={{ minWidth: 0 }}>
                {playing.has(r.t) && (
                  <>
                    <span className="live-dot" aria-hidden="true" />
                    <span className="sr-only">spielt gerade: </span>
                  </>
                )}
                {teamName(tp, r.t)}
              </td>
              <td>{r.sp}</td>
              <td>
                {r.f[0]}:{r.a[0]}
              </td>
              <td className="display text-[1.2rem]">{tp.rules.sport.pointsAsRatio ? `${r.pts}:${r.pa}` : r.pts}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function TablesView({ state, rows, resolved, liveTables, liveIds, team }: { state: AppState; rows: PlanRow[]; resolved: Resolved[]; liveTables: Resolved[]; liveIds: Set<string>; team: string }) {
  const plans = useMemo(() => planTournaments(state), [state]);
  return (
    <div className="flex flex-col gap-4">
      {plans.map((tp) => {
        const res = resolved[tp.index];
        const lv = tp.rules.sport.levels[0];
        const kos = rows.filter((r) => r.tp.cfg.id === tp.cfg.id && r.m.phase === 'ko');
        const anyPlace = res.places.some((p) => p.t >= 0);
        // Mannschaften, deren Gruppenspiel gerade läuft und in der Tabelle mitzählt
        const playing = new Set<number>();
        rows.forEach((r) => {
          if (r.tp.cfg.id !== tp.cfg.id || !liveIds.has(r.m.id)) return;
          playing.add(r.pair.ai);
          playing.add(r.pair.bi);
        });
        const isLive = playing.size > 0;
        return (
          <section key={tp.cfg.id} className="panel p-4">
            <h3 className="panel-h mb-3 flex items-center gap-2.5 text-[1.3rem]">
              <Bib index={tp.index} size={30} label={tp.label} />
              <span className="min-w-0 truncate">{tp.label}</span>
            </h3>
            {isLive && (
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-accent-ink" role="status">
                <span className="live-dot" style={{ marginRight: 0 }} aria-hidden="true" />
                Live-Tabelle: Laufende Spiele sind eingerechnet.
              </p>
            )}
            {tp.structure.groups.map((_, g) => (
              <div key={g} className="mb-4 last:mb-0">
                {tp.structure.groups.length > 1 && <h4 className="mb-1 font-semibold">{tp.structure.groupNames[g]}</h4>}
                <GroupTable tp={tp} rows={liveTables[tp.index].tables[g]} team={team} short={lv.short} playing={playing} />
              </div>
            ))}
            {kos.length > 0 && (
              <div className="hairline mt-3 pt-3">
                <h4 className="mb-2 font-semibold">Finalrunde</h4>
                <ul className="flex flex-col gap-3">
                  {kos.map((r) => (
                    <li key={r.m.id}>
                      <Match row={r} state={state} compact />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {anyPlace && (
              <div className="hairline mt-3 pt-3">
                <h4 className="mb-1 font-semibold">Endplatzierung</h4>
                <ol>
                  {res.places.map((p, i) =>
                    p.t >= 0 ? (
                      <li key={i} className="flex items-baseline gap-3 py-1">
                        <span className="display w-7 text-right text-[1.3rem]" style={{ color: p.p <= 3 ? tColor(tp.index) : undefined }}>
                          {p.p}.
                        </span>
                        <span className="font-semibold">{teamName(tp, p.t)}</span>
                      </li>
                    ) : null,
                  )}
                </ol>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function LiveBoard({ state, mode, updatedAt, embedded }: { state: AppState; mode: BoardMode; updatedAt?: number; embedded?: boolean }) {
  const [tab, setTab] = useState<Tab>('now');
  const teamKey = `jtfo-turnierplaner:live-team:${state.venue.title}:${state.venue.date}`;
  const [team, setTeamState] = useState<string>(() => {
    if (embedded) return '';
    try {
      return window.localStorage.getItem(teamKey) ?? '';
    } catch {
      return '';
    }
  });
  const setTeam = (v: string) => {
    setTeamState(v);
    if (embedded) return;
    try {
      if (v) window.localStorage.setItem(teamKey, v);
      else window.localStorage.removeItem(teamKey);
    } catch {
      /* ohne Speicher gilt die Wahl für diese Sitzung */
    }
  };

  const view = useMemo(() => {
    const plans = planTournaments(state);
    const schedule = scheduleWithEdits(state.venue, plans, state);
    const resolved = plans.map((tp) => resolvePlan(tp, state.results, state.manual[tp.cfg.id]));
    // Live-Tabelle: Zwischenstände laufender Gruppenspiele zählen vorläufig mit; Finalrunde und Endplatzierung nicht.
    const live = liveResults(state, plans);
    const liveTables = live.liveIds.size ? plans.map((tp) => resolvePlan(tp, live.results, state.manual[tp.cfg.id])) : resolved;
    return { plans, resolved, liveTables, liveIds: live.liveIds, rows: planRows(state.venue, plans, schedule, resolved) };
  }, [state]);
  const { flashes, announce } = useScoreChanges(state, view.rows);

  const teamOptions: Option<string>[] = [{ value: '', label: 'alle Mannschaften' }, ...view.plans.flatMap((tp) => tp.cfg.teams.map((_, i) => ({ value: `${tp.cfg.id}|${i}`, label: teamName(tp, i), hint: tp.label, icon: <Bib index={tp.index} size={22} label={tp.label} /> })))];
  const played = view.resolved.reduce((s, r) => s + r.played, 0);
  const total = view.resolved.reduce((s, r) => s + r.total, 0);
  const id = embedded ? 'pv' : 'lv';

  return (
    <div className={embedded ? 'relative' : 'relative min-h-[100dvh]'}>
      {!embedded && <div className="backdrop" aria-hidden="true" />}
      <div className="relative z-10 mx-auto w-full max-w-[560px] px-4 pb-10" style={embedded ? undefined : { paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>
        <header className="pb-4 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ModeBadge mode={mode} updatedAt={updatedAt} />
            <span className="num text-sm font-semibold text-ink-2">
              {played} von {total} Spielen gewertet
            </span>
          </div>
          <h1 className="display mt-4 text-[2.3rem]">{state.venue.title || 'Turnier'}</h1>
          <p className="mt-1 text-ink-2">
            {fmtDate(state.venue.date)}
            {state.venue.hall ? `, ${state.venue.hall}` : ''}
          </p>
        </header>

        <LiveNotes state={state} plans={view.plans} />

        <div className="sticky z-20 -mx-1 mb-4 px-1 py-2" style={{ top: embedded ? 0 : 'env(safe-area-inset-top, 0px)' }}>
          <div className="glass glass-bar rounded-[18px] p-1.5" style={{ boxShadow: '0 0 0 1px var(--glass-edge), inset 0 1px 0 var(--glass-hi), var(--e2)' }}>
            <Segmented
              label="Ansicht"
              className="w-full"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'now', label: 'Jetzt' },
                { value: 'games', label: 'Spiele' },
                { value: 'tables', label: 'Tabellen' },
              ]}
            />
          </div>
        </div>

        {tab !== 'now' && <Select id={`${id}-team`} label="Meine Mannschaft" className="mb-4" value={team} options={teamOptions} onChange={setTeam} />}

        <FlashContext.Provider value={flashes}>
          {tab === 'now' && <NowView state={state} rows={view.rows} courts={state.venue.courts} />}
          {tab === 'games' && <GamesView state={state} rows={view.rows} team={team} />}
          {tab === 'tables' && <TablesView state={state} rows={view.rows} resolved={view.resolved} liveTables={view.liveTables} liveIds={view.liveIds} team={team} />}
        </FlashContext.Provider>
        <p className="sr-only" role="status">
          {announce}
        </p>

        {!embedded && (

          <div className="mt-6 flex justify-center">

            <ThemeSwitch labels />

          </div>

        )}

        <p className="mt-6 text-center text-sm text-ink-3">{basisOf(view.plans.map((tp) => tp.rules)).footer}. Angaben ohne Gewähr, maßgeblich ist die Turnierleitung.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Laden und Abrufen                                                   */
/* ------------------------------------------------------------------ */

function Skeleton() {
  return (
    <div className="relative min-h-[100dvh]">
      <div className="backdrop" aria-hidden="true" />
      <div className="relative z-10 mx-auto w-full max-w-[560px] px-4 pt-6" aria-busy="true" aria-label="Stand wird geladen …">
        <div className="skeleton h-9 w-40 rounded-full" />
        <div className="skeleton mt-5 h-11 w-3/4 rounded-[12px]" />
        <div className="skeleton mt-2 h-5 w-1/2 rounded-[8px]" />
        <div className="skeleton mt-6 h-14 rounded-[18px]" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton mt-4 h-32 rounded-[20px]" style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}

function Notice({ title, text, action }: { title: string; text: string; action?: { label: string; run: () => void } }) {
  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <div className="backdrop" aria-hidden="true" />
      <div className="panel relative z-10 w-full max-w-md p-7">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-3 text-ink-2">
          <Icon name="info" size={24} />
        </span>
        <h1 className="display mt-4 text-[2.1rem]">{title}</h1>
        <p className="mt-2 text-ink-2">{text}</p>
        {action && (
          <button type="button" className="btn btn-primary mt-5" onClick={action.run}>
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}

const POLL_MS = 4000;

/** Die Seite, die das Handy nach dem Scannen öffnet: holt den Stand alle vier Sekunden. */
export function LiveApp({ code }: { code: string }) {
  const base = appBase();
  const [env, setEnv] = useState<LiveEnvelope | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ok' | 'missing' | 'offline'>('loading');
  const rev = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = async () => {
      window.clearTimeout(timer);
      if (document.visibilityState === 'visible') {
        const res = await pullLive(base, code, rev.current);
        if (!alive) return;
        if (res.status === 'ok' && isLiveState(res.env.state)) {
          rev.current = res.env.rev;
          setEnv(res.env);
          setPhase('ok');
        } else if (res.status === 'unchanged') setPhase('ok');
        else if (res.status === 'missing') {
          // Kommt der Code zurück (neu gestartet), zählt seine Fassung von vorn.
          rev.current = undefined;
          setPhase('missing');
        }
        else setPhase('offline');
      }
      timer = window.setTimeout(tick, POLL_MS);
    };
    const wake = () => {
      if (document.visibilityState === 'visible') tick();
    };
    tick();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [base, code]);

  const state = useMemo(() => (env ? fromLiveState(env.state) : null), [env]);

  useEffect(() => {
    if (state) document.title = `${state.venue.title || 'Turnier'} live`;
  }, [state]);

  if (phase === 'missing') return <Notice title="Dieser Live-Code ist nicht aktiv." text="Die Turnierleitung hat die Übertragung beendet oder noch nicht gestartet. Scanne den aktuellen QR-Code vor Ort erneut." action={{ label: 'Noch einmal versuchen', run: () => window.location.reload() }} />;
  if (!state || !env) {
    if (phase === 'offline') return <Notice title="Keine Verbindung zum Live-Server." text="Prüfe die Internetverbindung oder das WLAN deines Handys. Die Seite versucht es von selbst weiter." action={{ label: 'Jetzt neu laden', run: () => window.location.reload() }} />;
    return <Skeleton />;
  }
  return <LiveBoard state={state} mode={phase === 'offline' ? 'stale' : 'live'} updatedAt={env.updatedAt} />;
}

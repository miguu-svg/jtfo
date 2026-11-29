import { useMemo, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Panel, Segmented, Select, SeverityIcon, StepHead, tColor, type Option } from './kit';
import { ScheduleEditor } from './ScheduleEditor';
import { CheckDraw, CountUp } from './fx';
import { reducedMotion } from './uiState';
import { HallLive } from './HallLive';
import { MatchList, Matrix, Timeline, type TeamFocus } from './PlanViews';
import { planRows } from '../engine/view';
import { dayFrame } from '../engine/scheduler';
import { optimizePlan } from '../engine/smartcheck';
import { teamName } from '../engine/plan';
import { fmtDur, fmtTime } from '../engine/time';
import { DEFAULT_PLAN } from '../engine/presets';
import type { Severity } from '../engine/types';

type View = 'timeline' | 'matrix' | 'list';
const SEV_ORDER: Record<Severity, number> = { error: 0, warn: 1, info: 2, ok: 3 };
/** 113 -> "1:53" */
const clock = (min: number) => `${Math.floor(Math.round(min) / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`;

/** Eine Zahl auf der Anzeigetafel. */
function Figure({ label, value, format, sub, tone }: { label: string; value: number; format?: (n: number) => string; sub?: string; tone?: 'bad' }) {
  return (
    <div className="board-cell min-w-0 px-4 py-4 sm:px-5">
      <div className="board-label text-[0.8125rem] font-semibold">{label}</div>
      <div className="board-digit display num mt-1.5 text-[2.6rem] sm:text-[3.3rem]" data-tone={tone}>
        <CountUp value={value} format={format} />
      </div>
      <div className="board-label mt-1.5 min-h-[1.25rem] text-[0.8125rem]">{sub}</div>
    </div>
  );
}

export function StepPlan({ notify }: { notify: (msg: string, undo?: boolean) => void }) {
  const { state, dispatch, plans, schedule, report } = useStore();
  // Auf dem Handy ist die Liste die lesbarste Ansicht; der Zeitstrahl bleibt einen Tipp entfernt.
  const [view, setView] = useState<View>(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? 'list' : 'timeline'));
  const [focus, setFocus] = useState<TeamFocus | null>(null);
  const rows = useMemo(() => planRows(state.venue, plans, schedule), [state.venue, plans, schedule]);
  const f = dayFrame(state.venue);
  const fits = schedule.overrun <= 0 && schedule.unscheduled.length === 0;
  const slack = f.latestEnd - schedule.endOfPlay;
  const findings = report.findings.slice().sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  const optimized = state.plan.seed !== 0 || state.plan.lookahead !== 0;
  const focusStat = focus ? schedule.teamStats.find((s) => s.tId === focus.tId && s.team === focus.team) : undefined;

  const optimize = () => {
    const res = optimizePlan(state, 400);
    if (!res.improved) {
      notify('Keine bessere Reihenfolge gefunden. Der Plan bleibt, wie er ist.', false);
      return;
    }
    dispatch({ type: 'apply', fn: (s) => ({ ...s, plan: res.plan }) });
    const maxWait = (r: typeof res.after) => r.teamStats.reduce((m, t) => Math.max(m, t.maxWait), 0);
    notify(res.after.endOfPlay < res.before.endOfPlay ? `Reihenfolge optimiert: Ende ${fmtTime(res.after.endOfPlay)} statt ${fmtTime(res.before.endOfPlay)}.` : `Reihenfolge optimiert: längste Wartezeit ${fmtDur(maxWait(res.after))} statt ${fmtDur(maxWait(res.before))}.`);
  };

  const teamOptions: Option<string>[] = [
    { value: '', label: 'alle Mannschaften' },
    ...plans.flatMap((tp) => tp.cfg.teams.map((_, i) => ({ value: `${tp.cfg.id}|${i}`, label: teamName(tp, i), hint: tp.label, icon: <Bib index={tp.index} size={22} label={tp.label} /> }))),
  ];

  if (rows.length === 0) {
    return (
      <>
        <StepHead title="Planung und Prüfung" lead="Sobald ein Turnier mindestens zwei Mannschaften hat, entsteht hier der Plan." />
        <Panel>
          <div className="flex flex-col items-start gap-3 py-6">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-3 text-ink-2">
              <Icon name="hall" size={24} />
            </span>
            <h3 className="panel-h">Noch kein Spiel im Plan</h3>
            <p className="max-w-[52ch] text-ink-2">Lege im ersten Schritt ein Turnier an oder lade ein Beispiel. Der Plan rechnet dann bei jeder Änderung neu.</p>
            <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'step', step: 0 })}>
              Zu Spielort und Tag
            </button>
          </div>
        </Panel>
      </>
    );
  }

  return (
    <>
      <StepHead title="Planung und Prüfung" lead="Der Planer verteilt alle Spiele auf Felder und Uhrzeiten und rechnet bei jeder Änderung neu. Der Smart-Check sucht nach Problemen, etwa zu wenig Zeit oder zu kurzen Pausen, und schlägt nur Lösungen vor, die er vorher durchgerechnet hat." />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Urteil und Anzeigetafel: das größte Feld */}
        <section className="panel rise overflow-hidden p-5 sm:p-7 lg:col-span-8" style={{ '--i': 1 } as CSSProperties}>
          <div className="flex items-start gap-4">
            <span key={String(fits)} className="pop mt-1 flex h-14 w-14 shrink-0 items-center justify-center rounded-full" style={{ background: fits ? 'var(--accent)' : 'color-mix(in srgb, var(--bad) 14%, transparent)', color: fits ? 'var(--on-accent)' : 'var(--bad)', boxShadow: fits ? 'inset 0 0 0 1px var(--accent-edge, transparent), 0 10px 26px -10px var(--accent)' : 'none' }}>
              {fits ? <CheckDraw size={30} /> : <Icon name="alert" size={30} />}
            </span>
            <div className="min-w-0" aria-live="polite" aria-atomic="true">
              <h3 id="verdict" tabIndex={-1} className="display text-[2.6rem] outline-none sm:text-[3.6rem]" style={{ color: fits ? undefined : 'var(--bad)' }}>
                {fits ? 'Der Plan passt.' : schedule.unscheduled.length ? 'Nicht alle Spiele haben ein Feld.' : `${fmtDur(schedule.overrun)} zu lang.`}
              </h3>
              <p className="mt-2 max-w-[58ch] text-[1.0625rem] text-ink-2">
                {fits
                  ? `Alle ${rows.length} Spiele liegen zwischen ${fmtTime(f.firstStart)} und ${fmtTime(f.latestEnd)} Uhr. Nach dem letzten Abpfiff ${slack > 0 ? `bleiben ${fmtDur(slack)} Luft` : 'bleibt keine Luft'} bis zur Siegerehrung.`
                  : `Das letzte Spiel endet um ${fmtTime(schedule.endOfPlay)} Uhr, Schluss muss spätestens um ${fmtTime(f.latestEnd)} Uhr sein. Die Vorschläge zeigen, wie alles in den Tag passt.`}
              </p>
            </div>
          </div>
          <div className="board mt-6 grid grid-cols-2 sm:grid-cols-4" role="group" aria-label="Kennzahlen des Plans">
            <Figure label="Spiele" value={rows.length} sub={`${plans.length} ${plans.length === 1 ? 'Turnier' : 'Turniere'}`} />
            <Figure label="Anpfiff" value={rows[0].item.start} format={fmtTime} sub="erstes Spiel" />
            <Figure label="Abpfiff" value={schedule.endOfPlay} format={fmtTime} tone={fits ? undefined : 'bad'} sub={`Schluss ${fmtTime(f.latestEnd)}`} />
            <Figure label={fits ? 'Luft' : 'Fehlt'} value={Math.abs(slack)} format={clock} tone={fits ? undefined : 'bad'} sub="Std : Min" />
          </div>
        </section>

        {/* Turniere und Ablauf */}
        <Panel className="lg:col-span-4" i={2} title="Ablauf">
          <ul className="flex flex-col gap-3">
            {plans.map((tp) => {
              const w = schedule.windows[tp.cfg.id];
              const wait = schedule.teamStats.filter((s) => s.tId === tp.cfg.id).reduce((m, s) => Math.max(m, s.maxWait), 0);
              return (
                <li key={tp.cfg.id} className="flex items-center gap-3">
                  <Bib index={tp.index} size={38} label={tp.label} />
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="block truncate font-semibold">{tp.label}</span>
                    <span className="num block text-sm text-ink-3">{w ? `${fmtTime(w.start)} bis ${fmtTime(w.end)}, längste Wartezeit ${fmtDur(wait)}` : 'noch ohne Spiele'}</span>
                  </span>
                  <span className="display num text-[1.6rem]" style={{ color: tColor(tp.index) }}>
                    {tp.structure.matches.length}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="hairline mt-5 pt-4">
            <span className="field-label">Turniere laufen</span>
            <Segmented
              label="Ablauf der Turniere"
              className="w-full"
              value={state.plan.mode}
              onChange={(mode) => dispatch({ type: 'plan', patch: { mode } })}
              options={[
                { value: 'parallel', label: 'ineinander' },
                { value: 'staggered', label: 'nacheinander', disabled: plans.length < 2 },
              ]}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-strong btn-sm" onClick={optimize}>
                <Icon name="spark" size={16} />
                Reihenfolge optimieren
              </button>
              {optimized && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => dispatch({ type: 'plan', patch: { seed: DEFAULT_PLAN.seed, lookahead: DEFAULT_PLAN.lookahead, wRound: 1, wWait: 1, wBalance: 1 } })}>
                  <Icon name="reset" size={16} />
                  Standard
                </button>
              )}
            </div>
          </div>
        </Panel>

        {/* Vorschläge */}
        <Panel className="lg:col-span-7 lg:self-start" i={3} title={report.suggestions.length ? (fits ? 'Verbesserungen' : 'So passt der Tag') : 'Vorschläge'}>
          {report.suggestions.length === 0 ? (
            <p className="text-ink-2">{fits ? 'Der Smart-Check hat nichts zu verbessern gefunden. Mit „Reihenfolge optimieren“ suchst du gezielt nach kürzeren Wartezeiten.' : 'Für diese Angaben gibt es keinen einzelnen Schritt, der den Tag passend macht. Mehr Zeit am Spielort oder ein weiteres Feld helfen am meisten.'}</p>
          ) : (
            <ul className="flex flex-col">
              {report.suggestions.map((s, i) => (
                <li key={s.id} className="rise grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-line py-3.5 first:border-t-0 first:pt-0 last:pb-0" style={{ '--i': i + 3 } as CSSProperties}>
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{s.title}</p>
                    <p className="text-sm text-ink-2">{s.detail}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <span className="num font-semibold" style={{ color: s.fits ? 'var(--ok)' : 'var(--ink)' }}>
                        {s.effect}
                      </span>
                      <span className={`chip ${s.deviates ? 'chip-check' : 'chip-src'}`}>{s.deviates ? 'ändert einen Wert der Vorlage' : 'ohne Regeländerung'}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${s.fits && !fits ? 'btn-primary' : 'btn-ghost'}`}
                    aria-label={`Übernehmen: ${s.title}`}
                    onClick={() => {
                      dispatch({ type: 'apply', fn: s.apply });
                      notify(`Übernommen: ${s.title}`);
                      // die Schaltfläche verschwindet mit dem Vorschlag: Fokus zum Ergebnis
                      document.getElementById('verdict')?.focus({ preventScroll: true });
                    }}
                  >
                    Übernehmen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Smart-Check */}
        <Panel className="lg:col-span-5 lg:self-start" i={4} title="Smart-Check">
          <ul className="flex flex-col gap-3.5">
            {findings.map((x) => {
              const tp = x.tId ? plans.find((p) => p.cfg.id === x.tId) : undefined;
              return (
                <li key={x.id} className="flex gap-2.5">
                  <SeverityIcon severity={x.severity} />
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">
                      {tp && (
                        <span className="mr-1.5 inline-block align-[-5px]">
                          <Bib index={tp.index} size={22} label={tp.label} />
                        </span>
                      )}
                      {x.title}
                    </p>
                    {x.detail && <p className="text-sm text-ink-2">{x.detail}</p>}
                  </div>
                </li>
              );
            })}
            {findings.length === 0 && <li className="text-ink-2">Keine Probleme gefunden.</li>}
          </ul>
        </Panel>

        {/* Felder im Tagesverlauf */}
        <Panel className="lg:col-span-12" reveal title="Felder im Tagesverlauf">
          <p className="-mt-3 mb-4 max-w-[62ch] text-ink-2">Zieh den Regler durch den Tag oder lass ihn laufen: So sieht es auf den Feldern zu jeder Minute aus.</p>
          <HallLive venue={state.venue} plans={plans} schedule={schedule} rows={rows} />
        </Panel>

        {/* Spielplan */}
        <Panel
          id="spielplan"
          className="lg:col-span-12"
          reveal
          title="Spielplan"
          action={
            <Segmented
              label="Ansicht"
              value={view}
              onChange={setView}
              options={[
                { value: 'timeline', label: 'Zeitstrahl' },
                { value: 'matrix', label: 'Raster' },
                { value: 'list', label: 'Liste' },
              ]}
            />
          }
        >
          <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
            <Select
              id="focus-team"
              label="Tag einer Mannschaft zeigen"
              className="w-full sm:w-[22rem]"
              value={focus ? `${focus.tId}|${focus.team}` : ''}
              options={teamOptions}
              onChange={(v) => {
                if (!v) return setFocus(null);
                const [tId, team] = v.split('|');
                setFocus({ tId, team: Number(team) });
              }}
            />
            {focus && focusStat && (
              <p className="num pb-3 text-sm text-ink-2">
                {focusStat.games} Vorrundenspiele, erstes {fmtTime(focusStat.first)}, längste Wartezeit {fmtDur(focusStat.maxWait)}
                {focusStat.games > 1 ? `, kürzeste Pause ${fmtDur(focusStat.minRest)}` : ''}
              </p>
            )}
          </div>

          {view === 'timeline' ? (
            <>
              <Timeline venue={state.venue} schedule={schedule} rows={rows} focus={focus} onFocus={setFocus} />
              <p className="mt-2.5 text-sm text-ink-3">Tippe auf ein Spiel, um alle Spiele dieser Mannschaft hervorzuheben. Der schraffierte Bereich liegt nach dem spätesten erlaubten Spielende.</p>
            </>
          ) : view === 'matrix' ? (
            <Matrix venue={state.venue} rows={rows} focus={focus} />
          ) : (
            <MatchList rows={rows} focus={focus} latestEnd={f.latestEnd} />
          )}
        </Panel>

        {/* Von Hand verlegen */}
        <div className="min-w-0 lg:col-span-12">
          <ScheduleEditor notify={notify} mode="plan" />
        </div>

        {/* Pausen */}
        <Panel className="lg:col-span-12" reveal title="Pausen und Wartezeiten je Mannschaft">
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
            {plans.map((tp) => {
              const stats = schedule.teamStats.filter((s) => s.tId === tp.cfg.id);
              const worst = stats.reduce((m, s) => Math.max(m, s.maxWait), 0);
              return (
                <div key={tp.cfg.id} className="min-w-0">
                  <h4 className="mb-1.5 flex items-center gap-2 font-semibold">
                    <Bib index={tp.index} size={26} label={tp.label} />
                    {tp.label}
                  </h4>
                  <div className="scroll-x" tabIndex={0} role="region" aria-label={`Pausen und Wartezeiten, ${tp.label}`}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th className="l">Mannschaft</th>
                          <th>Spiele</th>
                          <th>Erstes</th>
                          <th>Letztes Ende</th>
                          <th>Längste Wartezeit</th>
                          <th>Kürzeste Pause</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.map((s) => (
                          <tr key={s.team}>
                            <td className="l">
                              <button
                                type="button"
                                className="tap text-left font-medium underline-offset-4 hover:underline"
                                aria-pressed={focus?.tId === s.tId && focus.team === s.team}
                                onClick={() => {
                                  setFocus({ tId: s.tId, team: s.team });
                                  // die Hervorhebung liegt weiter oben: Spielplan ins Bild holen
                                  document.getElementById('spielplan')?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
                                }}
                              >
                                {teamName(tp, s.team)}
                              </button>
                            </td>
                            <td>{s.games}</td>
                            <td>{s.games ? fmtTime(s.first) : ''}</td>
                            <td>{s.games ? fmtTime(s.last) : ''}</td>
                            <td style={s.maxWait === worst && worst > 0 && stats.length > 1 ? { fontWeight: 700, color: 'var(--ink)' } : undefined}>{s.games > 1 ? fmtDur(s.maxWait) : ''}</td>
                            <td>{s.games > 1 ? fmtDur(s.minRest) : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-sm text-ink-3">Gezählt werden die Vorrundenspiele. Die Gegner der Finalrunde stehen erst fest, wenn die Tabellen fertig sind.</p>
        </Panel>
      </div>
    </>
  );
}

/**
 * Schritt 5: Turnierverlauf. Was am Turniertag passiert: Live schalten, Ergebnisse eintragen,
 * Fairness und Fair-Play-Mannschaft je Spiel, Tabellen, Auszeichnungen, Zeitplan von Hand ändern
 * und Hinweise an Handys und Vollbild schicken.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Icon, Panel, Segmented, StepHead } from './kit';
import { AwardsPanel } from './AwardsPanel';
import { DocsPanel } from './DocsPanel';
import { FocusEntry } from './FocusEntry';
import { LivePanel } from '../live/LivePanel';
import { LiveRegion, ResultRow, TournamentResult } from './Results';
import { ScheduleEditor } from './ScheduleEditor';
import { NotesPanel } from './NotesPanel';
import { reducedMotion, withTransition } from './uiState';
import { planRows } from '../engine/view';
import { simulateResults } from '../engine/simulate';
import './run.css';

/** Aussehen einer Schaltfläche, die gerade nichts tut, aber fokussierbar bleibt (aria-disabled). */
const OFF: CSSProperties = { opacity: 0.42, cursor: 'not-allowed' };

type View = 'list' | 'single';

/** Sprungmarken: Am Turniertag ist die Seite lang; jeder Bereich ist einen Tipp entfernt. */
function JumpBar({ conflicts, notes }: { conflicts: number; notes: number }) {
  const jump = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  };
  const items: { id: string; label: string; badge?: number; tone?: 'bad' }[] = [
    { id: 'live', label: 'Live' },
    { id: 'ergebnisse', label: 'Ergebnisse' },
    { id: 'tabellen', label: 'Tabellen' },
    { id: 'zeitplan-anpassen', label: 'Zeitplan', badge: conflicts || undefined, tone: conflicts ? 'bad' : undefined },
    { id: 'hinweise', label: 'Hinweise', badge: notes || undefined },
    { id: 'auszeichnungen', label: 'Auszeichnungen' },
  ];
  return (
    <nav aria-label="Bereiche dieses Schritts" className="scroll-x -mx-1 mb-5 px-1 py-1">
      <ul className="flex min-w-max gap-2">
        {items.map((it) => (
          <li key={it.id}>
            <button type="button" className="run-jump" onClick={() => jump(it.id)}>
              {it.label}
              {it.badge !== undefined && (
                <span className="run-jump-badge num" data-tone={it.tone} aria-label={it.tone === 'bad' ? `${it.badge} Konflikte` : `${it.badge}`}>
                  {it.badge}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function StepRun({ notify }: { notify: (msg: string, undo?: boolean) => void }) {
  const { state, dispatch, plans, schedule, resolved, conflicts } = useStore();
  const [filter, setFilter] = useState<string>('all');
  const [view, setView] = useState<View>('list');
  const rows = useMemo(() => planRows(state.venue, plans, schedule, resolved), [state.venue, plans, schedule, resolved]);
  const active = filter !== 'all' && plans.some((tp) => tp.cfg.id === filter) ? filter : 'all';
  const shown = active === 'all' ? rows : rows.filter((r) => r.tp.cfg.id === active);
  const hasResults = Object.values(state.results).some((r) => r.some((v) => v != null));
  const total = resolved.reduce((n, r) => n + r.total, 0);
  const played = resolved.reduce((n, r) => n + r.played, 0);
  const badConflicts = conflicts.filter((c) => c.severity === 'bad').length;

  if (rows.length === 0) {
    return (
      <>
        <StepHead title="Turnierverlauf" lead="Am Turniertag trägst du hier Ergebnisse ein, schaltest Live und passt den Zeitplan an." />
        <Panel i={1} className="text-center">
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-8">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-3 text-ink-2">
              <Icon name="rows" size={26} />
            </span>
            <h3 className="panel-h">Noch kein Spielplan</h3>
            <p className="text-ink-2">Lege im ersten Schritt ein Turnier mit mindestens zwei Mannschaften an und gib ihm ein Feld. Dann geht es hier mit dem Turnier los.</p>
            <button type="button" className="btn btn-primary mt-2" onClick={() => withTransition('back', () => dispatch({ type: 'step', step: 0 }))}>
              <Icon name="left" size={18} />
              Zu Spielort und Tag
            </button>
          </div>
        </Panel>
      </>
    );
  }

  return (
    <>
      <StepHead title="Turnierverlauf" lead="Der Turniertag an einem Ort: Live schalten, Ergebnisse eintragen, Tabellen verfolgen. Wird ein Feld frei oder verschiebt sich etwas, passt du den Zeitplan an und gibst einen Hinweis an alle Handys." />

      <JumpBar conflicts={badConflicts} notes={(state.notes ?? []).length} />

      <LivePanel />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel
          id="ergebnisse"
          i={2}
          title="Ergebnisse"
          action={
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-strong btn-sm"
                onClick={() => {
                  dispatch({ type: 'results', results: simulateResults(state, Math.floor(Math.random() * 1e9) + 1) });
                  notify('Alle Spiele mit Zufallsergebnissen gefüllt.');
                }}
              >
                <Icon name="spark" size={16} />
                Ergebnisse simulieren
              </button>
              {/* aria-disabled statt disabled: Nach dem Leeren bleibt der Fokus auf der Schaltfläche. */}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-disabled={!hasResults}
                style={hasResults ? undefined : OFF}
                onClick={() => {
                  if (!hasResults) return;
                  dispatch({ type: 'clearResults' });
                  notify('Alle Ergebnisse gelöscht.');
                }}
              >
                Leeren
              </button>
            </div>
          }
        >
          <div className="mb-4">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">
                <span className="num">{played}</span> von <span className="num">{total}</span> Spielen gewertet
              </span>
              <span className="text-ink-3 max-sm:hidden">Enter springt ins nächste Feld</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <div className="h-full origin-left rounded-full" style={{ background: 'var(--strong)', transform: `scaleX(${total ? played / total : 0})`, transition: 'transform 700ms var(--spring-soft)' } as CSSProperties} />
            </div>
          </div>

          <LiveRegion />

          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Segmented
              label="Ansicht der Ergebnisse"
              value={view}
              onChange={setView}
              options={[
                { value: 'list', label: 'Liste' },
                { value: 'single', label: 'Einzeln' },
              ]}
            />
            {plans.length > 1 && (
              <div className="scroll-x -my-1 min-w-0 py-1">
                <Segmented label="Turnier filtern" className="min-w-max" value={active} onChange={setFilter} options={[{ value: 'all', label: 'alle' }, ...plans.map((tp) => ({ value: tp.cfg.id, label: tp.short }))]} />
              </div>
            )}
          </div>

          {view === 'single' ? (
            <FocusEntry rows={shown} />
          ) : (
            <ol>
              {shown.map((r) => (
                <ResultRow key={r.m.id} row={r} />
              ))}
            </ol>
          )}
        </Panel>

        <div id="tabellen" tabIndex={-1} className="flex min-w-0 flex-col gap-5 outline-none" style={{ scrollMarginTop: 'var(--scroll-pad, 140px)' }}>
          {plans.map((tp, k) => (
            <TournamentResult key={tp.cfg.id} tp={tp} res={resolved[tp.index]} rows={rows} i={3 + k} reveal={k > 0} />
          ))}
          <AwardsPanel />
          <DocsPanel kinds={['report']} title="Turnierverlauf als PDF" i={4} />
        </div>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <ScheduleEditor notify={notify} mode="run" />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <NotesPanel notify={notify} />
        </div>
      </div>
    </>
  );
}

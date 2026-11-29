import { DocsPanel } from './DocsPanel';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Panel, Segmented, StepHead, Switch } from './kit';
import { OriginChip } from './OriginChip';
import { CheckDraw, SpotCard } from './fx';
import { useLive } from '../live/liveStore';
import { reducedMotion, withTransition } from './uiState';
import { PARAM_LABELS, basisOf, playTimeLabel, pointsLabel, tiebreakLabel } from '../engine/rules';
import { FORMAT_LABELS } from '../engine/formats';
import { buildPdf, pdfFileName } from '../pdf/buildPdf';
import { saveFile } from './download';
import type { ParamKey, PdfOptions, TournamentPlan } from '../engine/types';

const LETTER = 'abcdefghijkl';

/** Aussehen einer Schaltfläche, die gerade nichts tut, aber fokussierbar bleibt (aria-disabled). */
const OFF: CSSProperties = { opacity: 0.42, cursor: 'not-allowed' };

/* ------------------------------------------------------------------ */
/* Regel-Legende                                                       */
/* ------------------------------------------------------------------ */

function Legend({ tp, open }: { tp: TournamentPlan; open: boolean }) {
  const r = tp.rules;
  const check = (['periodMin', 'koPeriodMin', 'estMatchMin', 'changeoverMin', 'minRestMin', 'ptsWin'] as ParamKey[]).filter((k) => r.meta[k].source === 'pruefbar' && (r.params.periods > 0 ? k !== 'estMatchMin' : k !== 'periodMin' && k !== 'koPeriodMin'));
  return (
    <details className="group min-w-0 border-t border-line first:border-t-0" open={open}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 py-2 [&::-webkit-details-marker]:hidden">
        <Bib index={tp.index} size={26} label={tp.label} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{tp.label}</span>
        </span>
        <span className="chip chip-src hidden sm:inline-flex">{r.ruleset.document ? `Abschnitt ${r.sport.section}, Seite ${r.sport.page}` : r.ruleset.name}</span>
        <span className="shrink-0 text-ink-3 transition-transform duration-300 group-open:rotate-180">
          <Icon name="down" size={18} />
        </span>
      </summary>
      <div className="pb-4 pl-[2.3rem] text-sm">
        <p className="sm:hidden">
          <span className="chip chip-src">{r.ruleset.document ? `Abschnitt ${r.sport.section}, Seite ${r.sport.page}` : r.ruleset.name}</span>
        </p>
        <p className="mt-1 text-ink-2">
          {FORMAT_LABELS[tp.structure.format]}. Spielzeit {playTimeLabel(r)}
          {r.params.periods > 0 && r.params.koPeriodMin !== r.params.periodMin ? `, Finalrunde ${playTimeLabel(r, true)}` : ''}. {pointsLabel(r)}.
        </p>
        <p className="mb-1 mt-3 font-semibold">Reihenfolge bei Gleichstand</p>
        <ol className="flex flex-col gap-0.5">
          {r.params.tiebreakers.map((k, i) => (
            <li key={`${k}-${i}`} className="flex gap-2">
              <span className="display w-5 shrink-0 text-[1.05rem] text-ink-3">{LETTER[i]})</span>
              <span>{tiebreakLabel(r.sport, k)}</span>
            </li>
          ))}
        </ol>
        {r.deviations.length > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="chip chip-changed">geändert</span>
            <span className="text-ink-2">{r.deviations.map((d) => (d.key === 'tiebreakers' ? 'Reihenfolge bei Punktgleichheit' : `${d.label}: ${d.from} auf ${d.to}`)).join('; ')}</span>
          </p>
        )}
        {check.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <OriginChip meta={{ source: 'pruefbar' }} />
            <span className="text-ink-2">{check.map((k) => PARAM_LABELS[k]).join(', ')}</span>
          </p>
        )}
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

function ModeCard({ active, icon, title, text, onClick }: { active: boolean; icon: string; title: string; text: string; onClick: () => void }) {
  return (
    <SpotCard
      as="button"
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="flex min-w-0 items-start gap-3.5 p-4 text-left sm:p-5"
      style={{
        borderRadius: 'var(--r-2)',
        background: active ? 'var(--surface-1)' : 'var(--surface-2)',
        boxShadow: active ? '0 0 0 2px var(--strong), var(--e2)' : 'inset 0 0 0 1px var(--line)',
      }}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px]" style={{ background: active ? 'var(--strong)' : 'var(--surface-3)', color: active ? 'var(--on-strong)' : 'var(--ink-2)' }}>
        <Icon name={icon} size={24} strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="panel-h block text-[1.35rem]">{title}</span>
        <span className="mt-1 block text-sm leading-snug text-ink-2">{text}</span>
      </span>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: active ? 'var(--strong)' : 'transparent', color: 'var(--on-strong)', boxShadow: active ? 'none' : 'inset 0 0 0 1.5px var(--line-strong)' }} aria-hidden="true">
        {active && (
          <span className="pop inline-flex">
            <Icon name="check" size={14} strokeWidth={3} />
          </span>
        )}
      </span>
    </SpotCard>
  );
}

/** Schmaler Balken, der läuft, solange das PDF entsteht. Bewegt nur transform. */
function RunBar() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof el.animate !== 'function') return;
    const a = el.animate([{ transform: 'translateX(-110%)' }, { transform: 'translateX(310%)' }], { duration: 950, iterations: Infinity, easing: 'cubic-bezier(.45,0,.25,1)' });
    return () => a.cancel();
  }, []);
  return (
    <span className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden" aria-hidden="true">
      <span ref={ref} className="block h-full w-1/3 rounded-full" style={{ background: 'var(--on-accent)', opacity: 0.6 }} />
    </span>
  );
}

type Phase = 'idle' | 'busy' | 'done';

function ExportPanel() {
  const { state, dispatch, plans, schedule } = useStore();
  const [phase, setPhase] = useState<Phase>('idle');
  const running = useRef(false);
  const noPlan = schedule.items.length === 0;
  const [status, setStatus] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const timer = useRef(0);
  const o = state.pdf;
  const set = (patch: Partial<PdfOptions>) => dispatch({ type: 'pdf', patch });
  const hasResults = Object.values(state.results).some((r) => r.some((v) => v != null));

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const download = async () => {
    // Die Schaltfläche bleibt bedienbar (der Fokus soll nicht verloren gehen); ein zweiter Klick läuft ins Leere.
    if (running.current || noPlan) return;
    running.current = true;
    window.clearTimeout(timer.current);
    setPhase('busy');
    setStatus(null);
    const started = performance.now();
    let ok = false;
    try {
      const bytes = await buildPdf({ venue: state.venue, plans, schedule, results: state.results, manual: state.manual }, o);
      const name = pdfFileName(state.venue, o);
      // Der Zustand "läuft" soll nicht aufblitzen: kurz stehen lassen, bevor die Datei übergeben wird.
      const wait = 380 - (performance.now() - started);
      if (wait > 0 && !reducedMotion()) await new Promise((r) => window.setTimeout(r, wait));
      const out = await saveFile(name, bytes);
      if (out === 'saved') {
        ok = true;
        setStatus({ tone: 'ok', text: `Gespeichert: ${name}` });
      } else if (out === 'declined') {
        setStatus({ tone: 'bad', text: 'Speichern abgebrochen. Das PDF wurde nicht gesichert.' });
      } else {
        setStatus({ tone: 'bad', text: 'Diese Ansicht kann keine Dateien speichern. Öffne den Planer in einem Browserfenster und lade das PDF dort herunter.' });
      }
    } catch (e) {
      setStatus({ tone: 'bad', text: `Das PDF konnte nicht erzeugt werden: ${(e as Error).message}` });
    } finally {
      running.current = false;
      setPhase(ok ? 'done' : 'idle');
      if (ok) timer.current = window.setTimeout(() => setPhase('idle'), 2800);
    }
  };

  return (
    <Panel id="pdf-export" i={1} title="PDF erzeugen">
      <div className="grid gap-3 md:grid-cols-2" role="group" aria-label="Art des PDFs">
        <ModeCard active={o.mode === 'interactive'} icon="file" onClick={() => set({ mode: 'interactive' })} title="Zum Ausfüllen am Gerät" text="Ergebnisse direkt im PDF eintragen. Tabellen, Finalrunde und Endplatzierung rechnen in Acrobat Reader, Chrome, Edge und Firefox von selbst mit." />
        <ModeCard active={o.mode === 'print'} icon="print" onClick={() => set({ mode: 'print' })} title="Zum Drucken fürs Klemmbrett" text="Spielplan mit Kästchen für Ergebnisse, leere Rangtabellen, Kreuztabellen und Regelhinweise. Zum Ausfüllen von Hand." />
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] md:items-start">
        <div>
          <span className="field-label">Format</span>
          <Segmented
            label="Seitenformat"
            value={o.orientation}
            onChange={(orientation) => set({ orientation })}
            options={[
              { value: 'portrait', label: 'A4 hoch' },
              { value: 'landscape', label: 'A4 quer' },
            ]}
          />
        </div>
        <Switch label="Eingetragene Ergebnisse übernehmen" checked={o.includeResults} onChange={(includeResults) => set({ includeResults })} hint={hasResults ? 'Die Ergebnisse aus der Vorschau stehen bereits im PDF.' : 'Noch sind keine Ergebnisse eingetragen; das PDF bleibt leer.'} />
        <Switch label="Regel- und Wertungshinweise anhängen" checked={o.includeRules} onChange={(includeRules) => set({ includeRules })} hint="Spielzeit, Punkte und die Reihenfolge bei Punktgleichheit je Turnier, mit der Quelle jedes Werts." />
      </div>

      <div className="hairline mt-5 flex flex-col items-stretch gap-x-5 gap-y-3 pt-5 sm:flex-row sm:items-center">
        <button type="button" className="btn btn-primary sm:min-w-[15.5rem]" aria-disabled={phase === 'busy' || noPlan} aria-busy={phase === 'busy'} style={noPlan ? OFF : phase === 'busy' ? { cursor: 'progress' } : undefined} onClick={download}>
          {phase === 'done' ? (
            <>
              <CheckDraw size={20} />
              <span>Gespeichert</span>
            </>
          ) : phase === 'busy' ? (
            <>
              <Icon name="download" size={18} />
              <span>PDF wird erzeugt …</span>
              <RunBar />
            </>
          ) : (
            <>
              <Icon name="download" size={18} />
              <span>PDF herunterladen</span>
            </>
          )}
        </button>
        <p className="flex min-w-0 flex-1 items-start gap-2 text-sm" role="status" aria-live="polite" style={{ color: status ? (status.tone === 'ok' ? 'var(--ok)' : 'var(--bad)') : 'var(--ink-3)' }}>
          {status && (
            <span className="mt-px shrink-0">
              <Icon name={status.tone === 'ok' ? 'check' : 'alert'} size={17} strokeWidth={status.tone === 'ok' ? 2.6 : 2} />
            </span>
          )}
          <span className="min-w-0 break-words font-medium">
            {status
              ? status.text
              : `${schedule.items.length} Spiele, ${plans.length} ${plans.length === 1 ? 'Turnier' : 'Turniere'}, A4 ${o.orientation === 'portrait' ? 'hoch' : 'quer'}. Das PDF entsteht auf diesem Gerät; es werden keine Daten übertragen.`}
          </span>
        </p>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */

/** Hinweis auf die QR-Codes: Sie kommen auf die Unterlagen, sobald Live läuft. */
function QrHint() {
  const live = useLive();
  const { dispatch } = useStore();
  const on = !!live.session;
  return (
    <div className="mt-5 flex flex-col gap-3 rounded-[16px] px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4" style={{ background: on ? 'color-mix(in srgb, var(--ok) 10%, var(--surface-1))' : 'var(--surface-2)', boxShadow: 'inset 0 0 0 1px var(--line)' }}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: on ? 'var(--ok)' : 'var(--surface-3)', color: on ? 'var(--on-strong, #fff)' : 'var(--ink-2)' }} aria-hidden="true">
        <Icon name={on ? 'check' : 'qr'} size={20} strokeWidth={on ? 2.8 : 1.9} />
      </span>
      <p className="min-w-0 flex-1 text-sm leading-snug">
        <span className="block font-semibold">{on ? 'Live läuft: Die Unterlagen bekommen QR-Codes.' : 'QR-Codes auf den Unterlagen'}</span>
        <span className="block text-ink-2">
          {on
            ? 'Klemmbrett und Aushang führen zur Handy-Ansicht, jede Schiedsrichterkarte zu ihrem Spielbericht.'
            : 'Schaltest du Live ein, bekommen Klemmbrett, Schiedsrichterkarten und Aushang QR-Codes für Handy-Ansicht und Spielbericht. Drucke sie danach.'}
        </span>
      </p>
      {!on && (
        <button
          type="button"
          className="btn btn-ghost btn-sm shrink-0 self-start sm:self-center"
          onClick={() =>
            withTransition('fwd', () => {
              dispatch({ type: 'step', step: 4 });
              window.requestAnimationFrame(() => document.getElementById('live')?.scrollIntoView({ block: 'start' }));
            })
          }
        >
          Live einschalten
          <Icon name="right" size={16} />
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Schritt 4: Vorschau und Druck                                       */
/* ------------------------------------------------------------------ */

export function StepExport({ notify: _notify }: { notify: (msg: string, undo?: boolean) => void }) {
  const { dispatch, plans, schedule } = useStore();

  if (!plans.length || schedule.items.length === 0) {
    return (
      <>
        <StepHead title="Vorschau und Druck" lead="Hier entstehen aus dem Plan der Turnierplan als PDF und alle Unterlagen zum Drucken." />
        <Panel i={1} className="text-center">
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-8">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-3 text-ink-2">
              <Icon name="rows" size={26} />
            </span>
            <h3 className="panel-h">Noch kein Spielplan</h3>
            <p className="text-ink-2">Lege im ersten Schritt ein Turnier mit mindestens zwei Mannschaften an und gib ihm ein Feld. Danach findest du hier den Turnierplan und alle Unterlagen zum Drucken.</p>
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
      <StepHead title="Vorschau und Druck" lead="Alles, was vor dem Turnier aufs Papier muss: der Turnierplan als PDF und die Unterlagen für Spielfelder, Schiedsrichter und Kabinen. Ergebnisse trägst du im nächsten Schritt ein." />

      <ExportPanel />

      <QrHint />

      <div className="mt-5">
        <DocsPanel />
      </div>

      <div className="mt-5">
        <Panel reveal title="Regeln und Wertung">
          <p className="mb-2 text-sm text-ink-2">
            {basisOf(plans.map((tp) => tp.rules))
              .rulesets.map((rs) => (rs.document ? `Vorlage „${rs.name}“: ${rs.document.title}, Stand ${rs.document.asOf}.` : `${rs.long}: übliche Werte, an die Ausschreibung angepasst.`))
              .join(' ')}{' '}
            Diese Hinweise stehen auch im PDF.
          </p>
          <div>
            {plans.map((tp, k) => (
              <Legend key={tp.cfg.id} tp={tp} open={k === 0} />
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

import { Component, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { STEP_COUNT, StoreProvider, useHistory, useStore } from './state/store';
import { BrandMark, Icon } from './ui/kit';
import { ThemeSwitch } from './ui/ThemeSwitch';
import { StepVenue } from './ui/StepVenue';
import { StepTeams } from './ui/StepTeams';
import { StepPlan } from './ui/StepPlan';
import { StepExport } from './ui/StepExport';
import { StepRun } from './ui/StepRun';
import { StepCertificates } from './ui/StepCertificates';
import { CommandPalette } from './ui/CommandPalette';
import { LiveSync } from './live/LivePanel';
import { clearToast, notify, openPalette, pauseToast, reducedMotion, resumeToast, useToast, withTransition } from './ui/uiState';
import { fmtDur, fmtTime } from './engine/time';

/** short: Tablet und schmaler Desktop, mid: breiter Desktop, long: Vorlesen und Fußleiste */
const STEPS = [
  { short: 'Spielort', mid: 'Spielort und Tag', long: 'Spielort und Tag' },
  { short: 'Teams', mid: 'Sportarten, Teams', long: 'Sportarten und Mannschaften' },
  { short: 'Planung', mid: 'Planung, Prüfung', long: 'Planung und Prüfung' },
  { short: 'Druck', mid: 'Vorschau, Druck', long: 'Vorschau und Druck' },
  { short: 'Verlauf', mid: 'Turnierverlauf', long: 'Turnierverlauf' },
  { short: 'Urkunden', mid: 'Urkunden', long: 'Urkunden' },
];
const LAST = STEPS.length - 1;

function StatusPill() {
  const { schedule, plans } = useStore();
  if (!plans.length || !schedule.items.length) return null;
  const fits = schedule.overrun <= 0 && schedule.unscheduled.length === 0;
  return (
    <div className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-semibold sm:flex" style={{ viewTransitionName: 'status' } as CSSProperties}>
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inset-0 rounded-full" style={{ background: fits ? 'var(--ok)' : 'var(--bad)' }} />
      </span>
      <span className="num whitespace-nowrap">{fits ? `Plan passt, Ende ${fmtTime(schedule.endOfPlay)}` : `${fmtDur(schedule.overrun)} zu lang`}</span>
    </div>
  );
}


const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function Shell() {
  const { state, dispatch } = useStore();
  const history = useHistory();
  const { canUndo, canRedo, undoLabel, redoLabel } = history;
  const step = state.step;
  const toast = useToast();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // Nach einem Schrittwechsel: nach oben, Fokus auf den Inhalt (sonst fällt er ins Leere).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    main.current?.focus({ preventScroll: true });
  }, [step]);

  // Verschwindet der gedrückte Knopf (Meldung ersetzt, nichts mehr zurückzunehmen), geht der Fokus auf den Inhalt statt ins Leere.
  const keepFocus = () => {
    window.requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) main.current?.focus({ preventScroll: true });
    });
  };
  const undo = () => {
    history.undo();
    keepFocus();
  };
  const redo = () => {
    history.redo();
    keepFocus();
  };

  // Strg/Cmd+Z nimmt die letzte Änderung zurück, Strg/Cmd+Umschalt+Z (oder Strg+Y) stellt sie wieder her – außer beim Tippen in einem Feld.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const wantsRedo = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
      const wantsUndo = k === 'z' && !e.shiftKey;
      if (!wantsUndo && !wantsRedo) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (wantsUndo ? !history.canUndo : !history.canRedo) return;
      e.preventDefault();
      if (wantsUndo) history.undo();
      else history.redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history]);

  const go = (s: number) => {
    if (s === step) return;
    withTransition(s > step ? 'fwd' : 'back', () => dispatch({ type: 'step', step: s }));
  };

  return (
    <div data-step={step} className="relative min-h-full">
      <div className="backdrop" aria-hidden="true" />
      <a
        className="skip btn btn-strong btn-sm"
        href="#inhalt"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Zum Inhalt springen
      </a>

      <header className="gutter sticky z-40 pt-3" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
        <div className="wrap glass glass-bar relative overflow-hidden" style={{ borderRadius: 'var(--r-4)', boxShadow: '0 0 0 1px var(--glass-edge), inset 0 1px 0 var(--glass-hi), var(--e2)' }}>
          <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3 sm:gap-3 sm:px-5">
            {/* Logo und Name führen zur Startseite; die Überschrift bleibt für Screenreader erhalten. Unter 380 px passt nur die Bildmarke, der Name steht im aria-label. */}
            <h1 className="min-w-0">
              <a href="#start" className="brand-link group flex min-h-11 min-w-0 items-center gap-2 rounded-[12px] sm:gap-3 sm:pr-2" aria-label="Spielstand – zur Startseite" title="Zur Startseite">
                <span className="brand-link-mark inline-flex">
                  <BrandMark size={36} variant="card" />
                </span>
                <span className="min-w-0 max-[379px]:hidden">
                  <span className="display block truncate text-[1.6rem] uppercase tracking-[0.01em] sm:text-[1.85rem]">Spielstand</span>
                  <span className="-mt-1 hidden truncate text-[0.75rem] font-semibold uppercase tracking-[0.22em] text-ink-2 sm:block">Der Turnierplaner</span>
                </span>
              </a>
            </h1>
            <div className="flex shrink-0 items-center gap-2">
              <StatusPill />
              {/* Erklärseite mit allen Schritten und häufigen Fragen; auf schmalen Handys über die Suche erreichbar, damit der Name ganz bleibt */}
              <a href="#so-funktionierts" className="btn btn-ghost btn-sm max-[439px]:hidden" aria-label="Hilfe: So funktioniert Spielstand" title="So funktioniert Spielstand">
                <Icon name="info" size={16} />
                <span className="hidden lg:inline">Hilfe</span>
              </a>
              <button type="button" className="btn btn-ghost btn-sm" onClick={openPalette} aria-label="Suchen und springen" aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}>
                <Icon name="search" size={16} />
                <span className="hidden lg:inline">Suchen</span>
                <span className="kbd hidden lg:inline-flex">{isMac ? '⌘ K' : 'Strg K'}</span>
              </button>
              <ThemeSwitch />
            </div>
          </div>

          <nav aria-label="Schritte" className="px-2 pb-2 sm:px-3">
            <ol className="relative flex gap-0.5 sm:gap-1 lg:grid lg:grid-cols-6 lg:gap-0" style={{ '--i': step } as CSSProperties}>
              {/* Ab Desktop-Breite gleitet eine Fläche zum aktiven Schritt; an Handy und Tablet wächst der aktive Schritt selbst. */}
              <li aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 hidden w-1/6 p-0.5 lg:block" style={{ transform: 'translateX(calc(var(--i) * 100%))', transition: 'transform var(--dur-3) var(--spring-soft)' }}>
                <span className="block h-full rounded-[14px] border border-line bg-thumb" style={{ boxShadow: 'var(--e1)' }} />
              </li>
              {STEPS.map((s, i) => {
                const active = i === step;
                const done = i < step;
                return (
                  <li key={s.short} className={`relative min-w-0 ${active ? 'flex-1' : 'flex-none'} lg:flex-auto`}>
                    <button
                      type="button"
                      onClick={() => go(i)}
                      aria-current={active ? 'step' : undefined}
                      aria-label={`Schritt ${i + 1}: ${s.long}`}
                      className={`flex min-h-11 w-full items-center gap-1.5 rounded-[14px] py-1.5 text-left min-[380px]:gap-2 lg:px-3 xl:px-3.5 ${active ? 'px-2 min-[380px]:px-2.5 max-lg:border max-lg:border-line max-lg:bg-thumb' : 'px-1 min-[380px]:px-1.5 sm:px-2 hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]'}`}
                      style={active ? { boxShadow: 'var(--e1)' } : undefined}
                    >
                      <span className="display flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[1.15rem]" style={{ background: active ? 'var(--accent)' : 'transparent', color: active ? 'var(--on-accent)' : done ? 'var(--ok)' : 'var(--ink-2)', boxShadow: active ? 'inset 0 0 0 1px var(--accent-edge, transparent)' : 'inset 0 0 0 1.5px var(--line-strong)' }}>
                        {done ? <Icon name="check" size={15} strokeWidth={3} /> : i + 1}
                      </span>
                      <span className={`min-w-0 truncate text-[0.875rem] font-semibold min-[380px]:text-[0.9375rem] ${active ? '' : 'max-lg:hidden'}`} style={{ color: active ? 'var(--ink)' : 'var(--ink-2)' }}>
                        {/* Handy: kurz; Tablet (nur der aktive Schritt hat Text): lang; schmaler Desktop: kurz; breit: mittel */}
                        <span className="sm:hidden">{s.short}</span>
                        <span className="hidden sm:inline lg:hidden">{s.long}</span>
                        <span className="hidden lg:inline xl:hidden">{s.short}</span>
                        <span className="hidden xl:inline">{s.mid}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          <div className="scroll-progress absolute inset-x-0 bottom-0 h-[2px]" style={{ background: 'var(--accent-ink)' }} aria-hidden="true" />
        </div>
      </header>

      <main id="inhalt" ref={main} tabIndex={-1} className="gutter relative z-10 pb-36 outline-none" style={{ viewTransitionName: 'page' } as CSSProperties}>
        <div className="wrap" key={step}>
          {step === 0 && <StepVenue notify={notify} />}
          {step === 1 && <StepTeams />}
          {step === 2 && <StepPlan notify={notify} />}
          {step === 3 && <StepExport notify={notify} />}
          {step === 4 && <StepRun notify={notify} />}
          {step === 5 && <StepCertificates notify={notify} />}
        </div>
      </main>

      <footer className="gutter fixed inset-x-0 bottom-0 z-30" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', viewTransitionName: 'footer' } as CSSProperties}>
        <div className="wrap relative">
          {/* Meldung: eigene Zeile über der Leiste, bricht um, bleibt stehen, solange Zeiger oder Fokus darauf liegen */}
          <div className="pointer-events-none absolute inset-x-0 bottom-full flex justify-center pb-2" role="status" aria-live="polite">
            {toast && (
              <div key={toast.id} className="pop pointer-events-auto flex max-w-full items-center gap-2 rounded-[18px] py-1.5 pl-4 pr-1.5 text-sm font-medium" style={{ background: 'var(--strong)', color: 'var(--on-strong)', boxShadow: 'var(--e3)' }} onMouseEnter={pauseToast} onMouseLeave={resumeToast} onFocus={pauseToast} onBlur={resumeToast}>
                <span className="min-w-0 py-1.5 leading-snug">{toast.text}</span>
                {canUndo && toast.undo ? (
                  <button type="button" className="btn btn-sm shrink-0" style={{ background: 'color-mix(in srgb, var(--on-strong) 16%, transparent)', minHeight: 44 }} onClick={undo}>
                    <Icon name="undo" size={16} />
                    Rückgängig
                  </button>
                ) : canRedo && toast.redo ? (
                  <button type="button" className="btn btn-sm shrink-0" style={{ background: 'color-mix(in srgb, var(--on-strong) 16%, transparent)', minHeight: 44 }} onClick={redo}>
                    <span className="inline-flex -scale-x-100" aria-hidden="true">
                      <Icon name="undo" size={16} />
                    </span>
                    Wiederholen
                  </button>
                ) : (
                  <button type="button" className="icon-btn icon-btn-sm shrink-0" style={{ background: 'transparent', borderColor: 'transparent', color: 'inherit', width: 44, height: 44 }} aria-label="Meldung schließen" onClick={clearToast}>
                    <Icon name="x" size={16} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="glass glass-bar flex items-center justify-between gap-2 p-2 sm:gap-3" style={{ borderRadius: 'var(--r-3)', boxShadow: '0 0 0 1px var(--glass-edge), inset 0 1px 0 var(--glass-hi), var(--e3)' }}>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-ghost" disabled={step === 0} onClick={() => go(step - 1)} aria-label="Zurück zum vorherigen Schritt">
                <Icon name="left" size={18} />
                <span className="hidden sm:inline">Zurück</span>
              </button>
              {canUndo && (
                <button type="button" className="icon-btn" onClick={undo} aria-label={`Rückgängig: ${undoLabel}`} title={`Rückgängig: ${undoLabel} (${isMac ? '⌘ Z' : 'Strg Z'})`} aria-keyshortcuts={isMac ? 'Meta+Z' : 'Control+Z'}>
                  <Icon name="undo" size={18} />
                </button>
              )}
              {canRedo && (
                <button type="button" className="icon-btn" onClick={redo} aria-label={`Wiederholen: ${redoLabel}`} title={`Wiederholen: ${redoLabel} (${isMac ? '⇧ ⌘ Z' : 'Strg Y'})`} aria-keyshortcuts={isMac ? 'Meta+Shift+Z' : 'Control+Y'}>
                  <span className="inline-flex -scale-x-100" aria-hidden="true">
                    <Icon name="undo" size={18} />
                  </span>
                </button>
              )}
            </div>
            <p className="min-w-0 flex-1 text-center text-sm text-ink-2 max-sm:sr-only" aria-live="polite">
              Schritt {step + 1} von {STEP_COUNT}, {STEPS[step].long}
            </p>
            {step < LAST ? (
              <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}>
                <span>
                  Weiter<span className="hidden md:inline">: {STEPS[step + 1].long}</span>
                </span>
                <Icon name="right" size={18} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-strong"
                onClick={() => {
                  const el = document.getElementById('step-export');
                  el?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
                  el?.focus({ preventScroll: true });
                }}
              >
                <Icon name="download" size={18} />
                <span>Zum Download</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      <CommandPalette />
      <LiveSync />
    </div>
  );
}

/** Wenn etwas Unerwartetes passiert: klare Seite mit zwei Auswegen statt weißem Bildschirm. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; confirm: boolean }> {
  state = { error: null as Error | null, confirm: false };
  static getDerivedStateFromError(error: Error) {
    return { error, confirm: false };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="gutter relative flex min-h-[100dvh] items-center justify-center py-10">
        <div className="backdrop" aria-hidden="true" />
        <div className="panel relative z-10 max-w-lg p-7 sm:p-9">
          <BrandMark size={40} />
          <h1 className="display mt-5 text-[2.4rem]">Hier ist etwas schiefgegangen.</h1>
          <p className="mt-3 text-ink-2">Die Anzeige konnte nicht aufgebaut werden. Deine Eingaben liegen weiterhin auf diesem Gerät. Lade die Seite neu; hilft das nicht, starte mit dem Beispiel neu.</p>
          <p className="mt-3 rounded-[10px] bg-surface-2 px-3 py-2 text-sm text-ink-3">{this.state.error.message}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Seite neu laden
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                if (!this.state.confirm) return this.setState({ confirm: true });
                try {
                  window.localStorage.removeItem('jtfo-turnierplaner:v1');
                } catch {
                  /* ohne Speicher gibt es nichts zu löschen */
                }
                window.location.reload();
              }}
            >
              {this.state.confirm ? 'Wirklich alles verwerfen' : 'Mit dem Beispiel neu starten'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ErrorBoundary>
  );
}

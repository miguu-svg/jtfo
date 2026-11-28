/**
 * Einzel-Eingabe: ein Spiel pro Ansicht, groß wie eine Anzeigetafel.
 * Gültige Ergebnisse bekommen sofort ein Häkchen. Weiter zum nächsten offenen Spiel geht es erst,
 * wenn das letzte Feld verlassen wird (Enter, Tab, Tastatur zugeklappt) – nie mitten im Tippen.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Switch } from './kit';
import { CheckDraw, ProgressRing } from './fx';
import type { PlanRow } from '../engine/view';
import { resultSlots, resultState, type ResultState } from '../engine/plan';
import { jtNorm } from '../engine/core/standings-core.js';
import { coreScoring } from '../engine/rules';
import { fmtTime } from '../engine/time';
import type { RawResult } from '../engine/types';

/** Bedienelemente, die einen Klick oder den Fokus selbst verarbeiten: Dann wechselt die Ansicht nicht von allein. */
const CONTROL = 'button, a[href], input, select, textarea, label, summary, [role="radio"], [role="tab"], [role="option"], [role="switch"], [role="slider"], [tabindex]:not([tabindex="-1"])';
const isControl = (n: EventTarget | null) => n instanceof Element && !!n.closest(CONTROL);

const KEYFRAMES = `
@keyframes jt-focus-in { from { opacity: 0; transform: translateX(var(--from, 28px)); } }
`;

/** Aussehen einer Schaltfläche, die gerade nichts tut, aber fokussierbar bleibt (aria-disabled). */
const OFF: CSSProperties = { opacity: 0.35, cursor: 'not-allowed' };

interface PairDef {
  /** Index des Heimwerts im Rohergebnis; der Gastwert liegt bei i + 1. */
  i: number;
  /** Beschriftung in der Mitte ("1. Satz", "Sätze") oder leer für das Hauptergebnis. */
  label: string;
  /** Wofür die Zahl steht – für Screenreader. */
  what: string;
}

function pairsFor(row: PlanRow, raw: RawResult): PairDef[] {
  const tp = row.tp;
  const ko = row.m.phase === 'ko';
  const type = tp.rules.sport.scoring;
  if (type === 'sets') {
    return Array.from({ length: resultSlots(tp, ko) / 2 }, (_, s) => ({ i: s * 2, label: `${s + 1}. Satz`, what: `${s + 1}. Satz` }));
  }
  if (type === 'agg') {
    return tp.rules.sport.levels.map((lv, k) => ({ i: k * 2, label: lv.name, what: lv.name }));
  }
  const out: PairDef[] = [{ i: 0, label: '', what: tp.rules.sport.levels[0].name }];
  const drawn = ko && raw[0] != null && raw[1] != null && raw[0] === raw[1];
  if (drawn) out.push({ i: 2, label: tp.rules.sport.manualLabel, what: tp.rules.sport.manualLabel });
  return out;
}

function BigScore({
  id,
  value,
  label,
  size,
  disabled,
  dim,
  invalid,
  describedBy,
  onChange,
  onEnter,
  onTab,
}: {
  id: string;
  value: number | null | undefined;
  label: string;
  size: 'xl' | 'lg';
  disabled?: boolean;
  dim?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onChange: (v: number | null) => void;
  onEnter: (el: HTMLInputElement) => void;
  onTab: (el: HTMLInputElement, e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const font = size === 'xl' ? 'clamp(3.25rem, 15vw, 5rem)' : 'clamp(2.25rem, 10vw, 3.25rem)';
  return (
    <div className="ctl" style={{ fontSize: font }}>
      <input
        id={id}
        name={id}
        data-score="true"
        className="display num block text-center outline-none"
        style={{
          width: '1.9em',
          height: '1.32em',
          fontSize: 'inherit',
          padding: 0,
          background: 'var(--surface-1)',
          // Rahmen wie bei allen Eingabefeldern: mindestens 3:1 zur Fläche
          border: '1px solid var(--control)',
          borderRadius: 'var(--r-2)',
          boxShadow: 'inset 0 2px 4px rgba(10, 15, 26, 0.08)',
          // Die unterlegene Seite tritt über die Ziffernfarbe zurück; das Feld selbst bleibt voll sichtbar.
          color: dim ? 'var(--ink-3)' : 'var(--ink)',
          opacity: disabled ? 0.4 : 1,
        }}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        autoComplete="off"
        enterKeyHint="next"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        value={value ?? ''}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
          onChange(digits === '' ? null : Number(digits));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onEnter(e.currentTarget);
          } else if (e.key === 'Tab') {
            onTab(e.currentTarget, e);
          }
        }}
      />
    </div>
  );
}

export function FocusEntry({ rows }: { rows: PlanRow[] }) {
  const { state, dispatch } = useStore();
  const states: ResultState[] = useMemo(() => rows.map((r) => resultState(r.tp, r.m, state.results[r.m.id])), [rows, state.results]);
  const isBlocked = (r: PlanRow) => r.m.phase === 'ko' && (r.pair.ai < 0 || r.pair.bi < 0);

  const [curId, setCurId] = useState<string>(() => {
    const i = rows.findIndex((r, k) => states[k] !== 'valid' && !isBlocked(r));
    return (rows[i >= 0 ? i : 0]?.m.id ?? '') as string;
  });
  const [dir, setDir] = useState(1);
  const [auto, setAuto] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const focusFirst = useRef(false);

  const found = rows.findIndex((r) => r.m.id === curId);
  const idx = found >= 0 ? found : 0;
  const row: PlanRow | undefined = rows[idx];

  useEffect(() => {
    if (found < 0 && rows[0]) setCurId(rows[0].m.id);
  }, [found, rows]);

  const go = useCallback(
    (i: number, keepFocus = false) => {
      const next = Math.max(0, Math.min(rows.length - 1, i));
      if (!rows[next] || next === idx) return;
      focusFirst.current = keepFocus;
      setDir(next > idx ? 1 : -1);
      setCurId(rows[next].m.id);
    },
    [rows, idx],
  );

  /** Nächstes Spiel ohne gültiges Ergebnis, dessen Gegner feststehen. Sucht nach vorn, dann von vorn. */
  const nextOpen = useCallback(
    (from: number): number => {
      for (let k = 1; k <= rows.length; k++) {
        const i = (from + k) % rows.length;
        if (i !== from && states[i] !== 'valid' && !isBlocked(rows[i])) return i;
      }
      return -1;
    },
    [rows, states],
  );

  const raw: RawResult = (row && state.results[row.m.id]) || [];
  const st: ResultState = row ? states[idx] : 'empty';
  const sig = raw.join(',');
  const done = states.filter((s) => s === 'valid').length;
  const allDone = rows.length > 0 && done === rows.length;

  // Immer die aktuellen Werte greifbar halten, ohne die Effekte unten neu zu starten
  const rowId = row?.m.id ?? '';
  const latest = useRef({ idx, nextOpen, go, rowId, st, auto });
  latest.current = { idx, nextOpen, go, rowId, st, auto };

  // Wurde in diesem Spiel etwas eingetragen? Nur dann geht es beim Verlassen von selbst weiter.
  const touched = useRef('');
  // Wann wurde zuletzt ein Bedienelement angetippt? (Safari gibt Schaltflächen beim Klick keinen Fokus.)
  const controlDown = useRef(-1e9);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      controlDown.current = isControl(e.target) ? performance.now() : -1e9;
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, []);

  // Schütteln, sobald ein Ergebnis ungültig wird
  const last = useRef({ id: rowId, st });
  useEffect(() => {
    const prev = last.current;
    last.current = { id: rowId, st };
    if (!rowId || prev.id !== rowId) return;
    if (st === 'invalid' && prev.st !== 'invalid' && board.current) {
      const el = board.current;
      el.classList.remove('shake');
      void el.offsetWidth;
      el.classList.add('shake');
    }
  }, [rowId, st]);

  // Nach dem Wechsel per Tastatur oder Automatik im ersten Feld weiterschreiben
  useEffect(() => {
    touched.current = '';
    if (!focusFirst.current) return;
    focusFirst.current = false;
    stage.current?.querySelector<HTMLInputElement>('input[data-score]:not(:disabled)')?.focus({ preventScroll: true });
  }, [curId]);

  // Pfeiltasten wechseln das Spiel, solange kein Eingabefeld den Fokus hat
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = root.current;
      if (!el) return;
      const a = document.activeElement as HTMLElement | null;
      // Fokus liegt nirgends, in dieser Ansicht oder auf einem umgebenden Bereich (z. B. <main>)
      const near = !a || a === document.body || el.contains(a) || a.contains(el);
      if (!near) return;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
      // nur, wenn die Ansicht gerade im Bild ist
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      e.preventDefault();
      latest.current.go(latest.current.idx + (e.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!row) {
    return (
      <div className="inset flex flex-col items-center gap-2 px-5 py-10 text-center">
        <span className="text-ink-3">
          <Icon name="focus" size={28} />
        </span>
        <p className="font-semibold">Noch keine Spiele im Plan.</p>
        <p className="max-w-[44ch] text-sm text-ink-2">Lege im ersten Schritt ein Turnier mit mindestens zwei Mannschaften an. Danach trägst du hier Spiel für Spiel die Ergebnisse ein.</p>
      </div>
    );
  }

  const tp = row.tp;
  const ko = row.m.phase === 'ko';
  const blocked = isBlocked(row);
  const type = tp.rules.sport.scoring;
  const pairs = pairsFor(row, raw);
  const norm = st === 'valid' ? jtNorm(coreScoring(tp.rules), raw, ko) : null;
  const winner = norm ? (norm.out > 0 ? 'a' : norm.out < 0 ? 'b' : 'draw') : null;
  const sizeOf = (p: PairDef): 'xl' | 'lg' => (type === 'goals' && p.i === 0 ? 'xl' : 'lg');
  const openAhead = nextOpen(idx);
  const msgId = `fe-msg-${row.m.id}`;

  let tone: 'ok' | 'bad' | 'quiet' = 'quiet';
  let message = 'Trage das Ergebnis ein.';
  if (blocked) {
    message = 'Die Gegner stehen fest, sobald die Spiele davor gewertet sind.';
  } else if (st === 'valid' && norm) {
    tone = 'ok';
    const [x, y] = norm.lv[0];
    if (winner === 'draw') message = `Gewertet: Unentschieden ${x}:${y}.`;
    else {
      const name = winner === 'a' ? row.pair.a : row.pair.b;
      const how = type === 'sets' ? `${x}:${y} nach Sätzen` : type === 'agg' ? `die Begegnung ${x}:${y}` : raw[0] === raw[1] ? `nach ${tp.rules.sport.manualLabel}` : `${x}:${y}`;
      message = `Gewertet: ${name} gewinnt ${how}.`;
    }
  } else if (st === 'invalid') {
    tone = 'bad';
    message = ko ? `Unentschieden: Trage das Ergebnis aus ${tp.rules.sport.manualLabel} ein.` : 'Ein Unentschieden ist nach diesen Regeln nicht möglich.';
  } else if (st === 'partial') {
    message = type === 'sets' ? `Noch nicht vollständig: ${tp.rules.params.setsToWin} Gewinnsätze.` : 'Noch nicht vollständig.';
  }

  const set = (index: number) => (value: number | null) => {
    touched.current = row.m.id;
    dispatch({ type: 'result', matchId: row.m.id, index, value });
  };

  const scoreInputs = () => Array.from(stage.current?.querySelectorAll<HTMLInputElement>('input[data-score]:not(:disabled)') ?? []);
  const isLast = (el: HTMLInputElement) => {
    const inputs = scoreInputs();
    return inputs[inputs.length - 1] === el;
  };
  /** Soll es nach diesem Spiel von selbst weitergehen? Nur mit Schalter, gültigem Ergebnis und eigener Eingabe. */
  const mayAdvance = () => auto && st === 'valid' && touched.current === row.m.id && openAhead >= 0;

  /** Eingabetaste: nächstes Feld, nach dem letzten Feld zum nächsten Spiel. */
  const onEnter = (el: HTMLInputElement) => {
    const inputs = scoreInputs();
    const next = inputs[inputs.indexOf(el) + 1];
    if (next) {
      next.focus();
      return;
    }
    const n = st === 'valid' && openAhead >= 0 ? openAhead : idx + 1;
    if (n < rows.length && n !== idx) go(n, true);
  };

  /** Tab aus dem letzten Feld eines frisch gewerteten Spiels führt ins erste Feld des nächsten offenen Spiels. */
  const onTab = (el: HTMLInputElement, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!isLast(el) || !mayAdvance()) return;
    e.preventDefault();
    go(openAhead, true);
  };

  /**
   * Das letzte Feld verliert den Fokus, ohne dass ein anderes Bedienelement ihn bekommt
   * (Bildschirmtastatur zugeklappt, Tipp auf eine freie Fläche): weiter, aber ohne den Fokus zu setzen.
   */
  const onStageBlur = (e: FocusEvent<HTMLDivElement>) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !el.dataset.score) return;
    // Der Fokus geht an ein anderes Bedienelement, oder es wird gerade eins angetippt: nichts verschieben.
    if (isControl(e.relatedTarget) || performance.now() - controlDown.current < 700) return;
    if (!isLast(el) || !mayAdvance()) return;
    const id = row.m.id;
    window.setTimeout(() => {
      // Fenster gewechselt: Das Feld ist weiter das aktive Element, es bleibt alles stehen.
      if (document.activeElement === el) return;
      const l = latest.current;
      if (l.rowId !== id || l.st !== 'valid' || !l.auto) return;
      const n = l.nextOpen(l.idx);
      if (n >= 0) l.go(n);
    }, 0);
  };

  const nameClass = (side: 'a' | 'b') => `min-w-0 text-[1.0625rem] font-semibold leading-snug sm:text-xl ${side === 'a' ? 'text-right' : 'text-left'}`;
  const nameStyle = (side: 'a' | 'b') =>
    ({
      color: blocked ? 'var(--ink-2)' : undefined,
      opacity: winner && winner !== 'draw' && winner !== side ? 0.6 : 1,
      transition: 'opacity var(--dur-2) var(--ease)',
      textWrap: 'balance',
      overflowWrap: 'anywhere',
    }) as CSSProperties;
  const mark = (side: 'a' | 'b') => (
    <span
      aria-hidden="true"
      className="mt-1.5 block h-1 rounded-full"
      style={{
        background: 'var(--accent)',
        width: '2.5rem',
        marginLeft: side === 'a' ? 'auto' : undefined,
        transformOrigin: side === 'a' ? '100% 50%' : '0 50%',
        transform: winner === side ? 'scaleX(1)' : 'scaleX(0)',
        opacity: winner === side ? 1 : 0,
        transition: 'transform var(--dur-3) var(--spring-soft), opacity var(--dur-2) var(--ease)',
      }}
    />
  );

  return (
    <div ref={root} className="flex min-w-0 flex-col gap-4">
      <style>{KEYFRAMES}</style>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <ProgressRing value={rows.length ? done / rows.length : 0} size={56} stroke={5} color={allDone ? 'var(--ok)' : done === 0 ? 'transparent' : 'var(--accent-ink)'} label={`${done} von ${rows.length} Spielen gewertet`}>
          {allDone ? (
            <span style={{ color: 'var(--ok)' }}>
              <CheckDraw size={22} />
            </span>
          ) : (
            <span className="display num text-xl">{done}</span>
          )}
        </ProgressRing>
        <div className="min-w-0 flex-[1_1_11rem]">
          <p className="display num text-[1.75rem] sm:text-[2rem]" aria-live="polite">
            Spiel {idx + 1} <span className="text-ink-3">von {rows.length}</span>
          </p>
          <p className="num mt-1 text-sm text-ink-2">
            {fmtTime(row.item.start)} Uhr, {row.courtLabel}, {row.m.label}
            {row.nr !== idx + 1 ? `, Nr. ${row.nr} im Spielplan` : ''}
          </p>
        </div>
        <div className="flex min-w-0 basis-full items-center justify-between gap-4 sm:basis-auto">
          <div className="flex min-w-0 items-center gap-2">
            <Bib index={tp.index} size={34} label={tp.label} />
            <span className="min-w-0 max-w-[14rem] text-sm font-semibold leading-tight">{tp.label}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* aria-disabled statt disabled: Am ersten und letzten Spiel bleibt der Fokus auf der Schaltfläche. */}
            <button type="button" className="icon-btn" aria-label="Vorheriges Spiel" aria-disabled={idx === 0} style={idx === 0 ? OFF : undefined} onClick={() => go(idx - 1)}>
              <Icon name="left" size={20} />
            </button>
            <button type="button" className="icon-btn" aria-label="Nächstes Spiel" aria-disabled={idx >= rows.length - 1} style={idx >= rows.length - 1 ? OFF : undefined} onClick={() => go(idx + 1)}>
              <Icon name="right" size={20} />
            </button>
          </div>
        </div>
      </div>

      <div className="inset overflow-hidden">
        <div ref={stage} key={row.m.id} className="px-3 py-6 sm:px-8 sm:py-8" onBlur={onStageBlur} style={{ animation: 'jt-focus-in var(--dur-3) var(--spring-soft) both', '--from': `${dir * 30}px` } as CSSProperties}>
          <div ref={board} className="mx-auto grid max-w-[44rem] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-4 sm:gap-x-5">
            <div className="self-end">
              <p className={nameClass('a')} style={nameStyle('a')}>
                {row.pair.a}
              </p>
              {mark('a')}
            </div>
            <span className="self-end pb-2 text-sm text-ink-3">gegen</span>
            <div className="self-end">
              <p className={nameClass('b')} style={nameStyle('b')}>
                {row.pair.b}
              </p>
              {mark('b')}
            </div>

            {pairs.map((p) => {
              // In Satz- und Summenzeilen die Seite abdunkeln, die diese Zeile verloren hat
              const x = raw[p.i];
              const y = raw[p.i + 1];
              const rowWon = x != null && y != null && x !== y ? (x > y ? 'a' : 'b') : null;
              const dimSide = (side: 'a' | 'b') => (pairs.length > 1 ? rowWon !== null && rowWon !== side : winner !== null && winner !== 'draw' && winner !== side);
              const size = sizeOf(p);
              return (
                <div key={p.i} className="contents">
                  <div className="justify-self-end">
                    <BigScore id={`fe-${row.m.id}-${p.i}`} size={size} value={x} disabled={blocked} dim={dimSide('a')} invalid={st === 'invalid'} describedBy={msgId} label={`${p.what} ${row.pair.a}`} onChange={set(p.i)} onEnter={onEnter} onTab={onTab} />
                  </div>
                  <div className="flex min-w-[2.5rem] flex-col items-center justify-center text-center">
                    {p.label && <span className="max-w-[6.5rem] text-xs font-semibold leading-tight text-ink-2">{p.label}</span>}
                    <span className="display text-ink-3" style={{ fontSize: size === 'xl' ? 'clamp(2.25rem, 9vw, 3.5rem)' : '1.75rem', lineHeight: 0.9 }} aria-hidden="true">
                      :
                    </span>
                  </div>
                  <div className="justify-self-start">
                    <BigScore id={`fe-${row.m.id}-${p.i + 1}`} size={size} value={y} disabled={blocked} dim={dimSide('b')} invalid={st === 'invalid'} describedBy={msgId} label={`${p.what} ${row.pair.b}`} onChange={set(p.i + 1)} onEnter={onEnter} onTab={onTab} />
                  </div>
                </div>
              );
            })}
          </div>

          <p id={msgId} className="mx-auto mt-6 flex min-h-[1.75rem] max-w-[44rem] items-center justify-center gap-2 text-center text-[0.9375rem] font-medium" role="status" style={{ color: tone === 'ok' ? 'var(--ok)' : tone === 'bad' ? 'var(--bad)' : 'var(--ink-2)' }}>
            {tone === 'ok' && (
              <span key={sig} className="inline-flex shrink-0">
                <CheckDraw size={22} />
              </span>
            )}
            {tone === 'bad' && (
              <span className="inline-flex shrink-0">
                <Icon name="alert" size={20} />
              </span>
            )}
            <span>{message}</span>
          </p>
        </div>
      </div>

      {rows.length > 1 && (
        <div>
          <input
            id="fe-spiel"
            name="fe-spiel"
            className="range"
            type="range"
            min={1}
            max={rows.length}
            step={1}
            value={idx + 1}
            aria-label="Spiel auswählen"
            aria-valuetext={`Spiel ${idx + 1} von ${rows.length}: ${row.pair.a} gegen ${row.pair.b}`}
            style={{ '--p': `${(idx / (rows.length - 1)) * 100}%` } as CSSProperties}
            onChange={(e) => go(Number(e.target.value) - 1)}
          />
          <div className="num -mt-1 flex justify-between text-xs text-ink-3" aria-hidden="true">
            <span>
              Spiel 1, {fmtTime(rows[0].item.start)}
            </span>
            <span>
              Spiel {rows.length}, {fmtTime(rows[rows.length - 1].item.start)}
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Switch label="Automatisch weiter" checked={auto} onChange={setAuto} hint="Nach Enter oder Tab im letzten Feld eines gültigen Ergebnisses folgt das nächste offene Spiel." />
        {allDone ? (
          <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--ok)' }}>
            <Icon name="check" size={18} />
            Alle Spiele sind gewertet.
          </p>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} disabled={openAhead < 0} onClick={() => go(openAhead, true)}>
            Nächstes offenes Spiel
            <Icon name="right" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

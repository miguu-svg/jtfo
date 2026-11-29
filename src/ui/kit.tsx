import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ParamMeta } from '../engine/types';
import { MARK_CARD, MARK_TILE } from '../brandMarkShape';

/* ------------------------------------------------------------------ */
/* Symbole                                                             */
/* ------------------------------------------------------------------ */

const PATHS: Record<string, string> = {
  check: 'M4.5 12.5l5 5L19.5 7',
  x: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  left: 'M14 6l-6 6 6 6',
  right: 'M10 6l6 6-6 6',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 010 12h-2',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  info: 'M12 11v6M12 7.5v.5',
  alert: 'M12 8v5M12 16.5v.5',
  clock: 'M12 7v5l3 2',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  spark: 'M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.8-2.7z',
  reset: 'M4 12a8 8 0 108-8H6M6 4L3 7l3 3',
  search: 'M11 4a7 7 0 105 12l4 4M16 16a7 7 0 00-5-12',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M6.3 6.3L4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 8a4 4 0 100 8 4 4 0 000-8z',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  monitor: 'M4 5h16v11H4zM9 20h6M12 16v4',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 5v14M16 5v14',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  rows: 'M3 6h18M3 12h18M3 18h18',
  trophy: 'M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8M10 17h4',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6.5M18 14a6 6 0 013.5 6',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  focus: 'M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4M9 12h6',
  file: 'M7 3h7l5 5v13H7zM14 3v5h5',
  print: 'M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z',
  hall: 'M3 6h18v12H3zM12 6v12M12 9.5a2.5 2.5 0 010 5 2.5 2.5 0 010-5z',
  error: 'M9 9l6 6M15 9l-6 6',
  // Turniertag: QR-Code, verlegen/tauschen, Hinweis, anheften, Urkunde
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18v2h2M18 18h2v2h-2',
  move: 'M7 4L3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8',
  note: 'M4 10v4h3l8 4.5v-13L7 10zM18 9.5a3.5 3.5 0 010 5M8 14l1.2 5h2.3',
  pin: 'M9 3.5h6M10 3.5l-.5 6.5L6.5 13h11l-3-3-.5-6.5M12 13v7.5',
  award: 'M12 3a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM8.6 12.8L7 21l5-2.6 5 2.6-1.6-8.2',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
};

const CIRCLED = new Set(['info', 'alert', 'clock', 'error']);

/**
 * Bildmarke „Klappziffer“: ein S als Fallblatt-Ziffer, geteilt an der Klappkante, mit orangen Achsen.
 * variant 'tile' = Kachel (App-Symbol, Live-Ansichten), 'card' = Fallblatt frei stehend (neben dem Namen).
 * size ist die Höhe; die Kachel ist quadratisch, das Fallblatt schmaler. Farben über die Tokens
 * --brand-tile (Karte), --brand-top (obere Blatthälfte), --brand-field (Ziffer), --brand-dot (Achsen).
 * Geometrie aus src/brandMarkShape.ts, dieselbe wie im Druck.
 */
export function BrandMark({ size = 30, className, title, variant = 'tile' }: { size?: number; className?: string; title?: string; variant?: 'tile' | 'card' }) {
  const id = useId().replace(/:/g, '');
  const g = variant === 'card' ? MARK_CARD : MARK_TILE;
  const [bx, by, bw, bh] = g.box;
  const lo = g.mid - g.gap / 2;
  const hi = g.mid + g.gap / 2;
  return (
    <svg width={(size * bw) / bh} height={size} viewBox={`${bx} ${by} ${bw} ${bh}`} className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} style={{ flexShrink: 0 }}>
      <defs>
        <clipPath id={`bm${id}`}>
          <rect x={g.x} y={g.y} width={g.w} height={lo - g.y} />
          <rect x={g.x} y={hi} width={g.w} height={g.y + g.h - hi} />
        </clipPath>
      </defs>
      <g clipPath={`url(#bm${id})`}>
        <rect x={g.x} y={g.y} width={g.w} height={g.h} rx={g.r} fill="var(--brand-tile, #0b1320)" />
        <path d={`M${g.x} ${g.y + g.r}A${g.r} ${g.r} 0 0 1 ${g.x + g.r} ${g.y}H${g.x + g.w - g.r}A${g.r} ${g.r} 0 0 1 ${g.x + g.w} ${g.y + g.r}V${g.mid}H${g.x}Z`} fill="var(--brand-top, #1a2840)" />
        <path d={g.s} fill="var(--brand-field, #f1f4f6)" />
      </g>
      {g.axes.map(([x, y, w, h, r], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx={r} fill="var(--brand-dot, #f26a1b)" />
      ))}
    </svg>
  );
}

export function Icon({ name, size = 20, className, strokeWidth = 2 }: { name: keyof typeof PATHS | string; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {CIRCLED.has(name) && <circle cx="12" cy="12" r="9" />}
      <path d={PATHS[name] ?? ''} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Leibchen: jede Turnierfarbe ist eine Leibchenfarbe                  */
/* ------------------------------------------------------------------ */

export const tColor = (index: number) => `var(--t${(index % 4) + 1})`;

/** vt: Name für den Seitenübergang – das Leibchen wandert von der Übersicht in die Detailansicht. */
export function Bib({ index, size = 36, label, vt }: { index: number; size?: number; label?: string; vt?: string }) {
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size, viewTransitionName: vt } as CSSProperties} role="img" aria-label={label ?? `Turnier ${index + 1}`}>
      <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true">
        <path d="M9 3h5c0 3 1.8 4.6 4 4.6S22 6 22 3h5v8.5c-1.6.6-2.5 2-2.5 3.8V33h-13V15.3c0-1.8-.9-3.2-2.5-3.8z" fill={tColor(index)} />
        <path d="M9 3h5c0 3 1.8 4.6 4 4.6S22 6 22 3h5v8.5c-1.6.6-2.5 2-2.5 3.8V33h-13V15.3c0-1.8-.9-3.2-2.5-3.8z" fill="url(#bib-sheen)" />
        <defs>
          <linearGradient id="bib-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".28" />
            <stop offset=".5" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity=".16" />
          </linearGradient>
        </defs>
      </svg>
      <span className="display absolute" style={{ color: 'var(--on-t)', fontSize: size * 0.42, top: size * 0.4 }}>
        {index + 1}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Formularbausteine                                                   */
/* ------------------------------------------------------------------ */

export function Field({ label, hint, children, htmlFor, className }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-sm text-ink-3">{hint}</p>}
    </div>
  );
}

export function TextInput({ id, label, value, onChange, placeholder, hint, className, type = 'text' }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: ReactNode; className?: string; type?: string }) {
  return (
    <Field label={label} htmlFor={id} hint={hint} className={className}>
      <div className="ctl">
        <input id={id} name={id} autoComplete="off" className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  );
}

/** Kleine ganze Zahl mit Minus und Plus – für Anzahlen wie Felder, Teams, Punkte. */
export function Stepper({ id, label, value, min, max, step = 1, unit, onChange, hint, compact }: { id: string; label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; hint?: ReactNode; compact?: boolean }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  // Beim Tippen bleibt der Text stehen ("1" auf dem Weg zur "10"); begrenzt wird erst beim Verlassen oder mit Enter.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft);
    if (draft !== '' && Number.isFinite(v)) onChange(clamp(Math.round(v)));
    setDraft(null);
  };
  const body = (
    <div className="inline-flex items-center gap-1.5">
      <button type="button" className="icon-btn" aria-label={`${label} verringern`} disabled={value <= min} onClick={() => onChange(clamp(value - step))}>
        <Icon name="minus" size={18} />
      </button>
      <div className="ctl">
        <div className="input num justify-center gap-1 px-1" style={{ width: unit ? '5.4rem' : '3.6rem' }}>
          <input
            id={id}
            name={id}
            autoComplete="off"
            className="display min-h-[44px] w-full min-w-0 border-0 bg-transparent p-0 text-center text-[1.45rem] outline-none"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            role="spinbutton"
            aria-valuenow={value}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-label={compact ? label : undefined}
            value={draft ?? (Number.isFinite(value) ? String(value) : '')}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const text = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
              setDraft(text);
              const v = Number(text);
              if (text !== '' && v >= min && v <= max) onChange(v);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setDraft(null);
                onChange(clamp(value + step));
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setDraft(null);
                onChange(clamp(value - step));
              }
            }}
          />
          {unit && <span className="pr-1.5 text-sm text-ink-3">{unit}</span>}
        </div>
      </div>
      <button type="button" className="icon-btn" aria-label={`${label} erhöhen`} disabled={value >= max} onClick={() => onChange(clamp(value + step))}>
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
  if (compact) return body;
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      {body}
    </Field>
  );
}

/** Regler für Minuten und andere Bereiche. Pfeiltasten ändern um einen Schritt. */
export function Slider({ id, label, value, min, max, step = 1, unit = 'min', onChange, hint, bare, format }: { id: string; label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; hint?: ReactNode; bare?: boolean; format?: (v: number) => string }) {
  const p = max > min ? ((Math.max(min, Math.min(max, value)) - min) / (max - min)) * 100 : 0;
  const text = format ? format(value) : `${value}`;
  const range = (
    <input
      id={id}
      name={id}
      className="range"
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={bare ? label : undefined}
      aria-valuetext={`${text}${unit ? ` ${unit}` : ''}`}
      style={{ '--p': `${p}%` } as CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
  if (bare) {
    return (
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0 flex-1">{range}</div>
        <output htmlFor={id} className="num flex w-[4.4rem] shrink-0 items-baseline justify-end gap-1">
          <span className="display text-[1.5rem]">{text}</span>
          {unit && <span className="text-sm text-ink-3">{unit}</span>}
        </output>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <label className="field-label mb-0" htmlFor={id}>
          {label}
        </label>
        <output htmlFor={id} className="num flex shrink-0 items-baseline gap-1">
          <span className="display text-[1.5rem]">{text}</span>
          {unit && <span className="text-sm text-ink-3">{unit}</span>}
        </output>
      </div>
      {range}
      {hint && <p className="-mt-1 text-sm text-ink-3">{hint}</p>}
    </div>
  );
}

/** Umschalter mit Griff, der zur gewählten Option gleitet. Eine Auswahl aus mehreren: Pfeiltasten wechseln. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; className?: string }) {
  const i = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const move = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    let k = from;
    for (let n = 0; n < options.length; n++) {
      k = (k + d + options.length) % options.length;
      if (!options[k].disabled) break;
    }
    if (k === from) return;
    onChange(options[k].value);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[k]?.focus();
  };
  return (
    <div className={`seg ${className ?? ''}`} role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': i } as CSSProperties}>
      <span className="seg-thumb" aria-hidden="true" />
      {options.map((o, k) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={k === i ? 0 : -1} disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)} onKeyDown={(e) => move(e, k)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Schalter. `labelledBy` nennt ein Element, das den Schalter benennt, wenn der sichtbare Text daneben
 * nur den Zustand beschreibt ("möglich" / "nicht möglich") und sich mit dem Umschalten ändert.
 */
export function Switch({ label, checked, onChange, hint, disabled, labelledBy }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode; disabled?: boolean; labelledBy?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className={`flex min-h-11 cursor-pointer items-start gap-3 py-1.5 ${disabled ? 'opacity-50' : ''}`}>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input id={id} name={id} type="checkbox" role="switch" className="peer sr-only" aria-labelledby={labelledBy} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <span className="switch-track" />
        <span className="switch-on" />
        <span className="switch-thumb" />
      </span>
      <span className="min-w-0">
        <span className="block font-medium leading-snug">{label}</span>
        {hint && <span className="block text-sm text-ink-3">{hint}</span>}
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Auswahl: eigenes Aufklappmenü aus Glas, vollständig per Tastatur     */
/* ------------------------------------------------------------------ */

export interface Option<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

interface PopPos {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  up: boolean;
}

export function Select<T extends string>({ id, label, value, options, onChange, hideLabel, className, hint, placeholder = 'Auswählen …' }: { id: string; label: string; value: T; options: Option<T>[]; onChange: (v: T) => void; hideLabel?: boolean; className?: string; hint?: ReactNode; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<PopPos | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const listId = `${id}-list`;
  const current = options.find((o) => o.value === value);

  const place = useCallback(() => {
    const el = trigger.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    // unten bleibt Platz für die schwebende Fußleiste, oben für die Kopfleiste
    const below = window.innerHeight - r.bottom - 100;
    const above = r.top - 132;
    const want = Math.min(360, options.length * 46 + 14);
    const up = below < Math.min(want, 220) && above > below;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - r.width - 8)), width: r.width, up, top: up ? undefined : r.bottom + 6, bottom: up ? window.innerHeight - r.top + 6 : undefined, maxHeight: Math.max(160, Math.min(want, up ? above : below)) });
  }, [options.length]);

  const show = () => {
    place();
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setClosing(false);
    setOpen(true);
  };
  const hide = useCallback((focusBack = true) => {
    setClosing(true);
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 120);
    if (focusBack) trigger.current?.focus();
  }, []);
  const choose = (o: Option<T>) => {
    if (o.disabled) return;
    if (o.value !== value) onChange(o.value);
    hide();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) hide(false);
    };
    // Beim Scrollen bleibt das Menü am Auslöser; es schließt erst, wenn der Auslöser aus dem Bild läuft.
    const follow = (e: Event) => {
      if (e.type === 'scroll' && list.current?.contains(e.target as Node)) return;
      const r = trigger.current?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > window.innerHeight) hide(false);
      else place();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [open, hide, place]);

  // Der Fokus geht ins Menü: Tastatur und Vorlese-Cursor landen dort, wo die Auswahl steht.
  useLayoutEffect(() => {
    if (open && !closing) list.current?.focus({ preventScroll: true });
  }, [open, closing]);
  useLayoutEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const step = (d: number) => {
    let i = active;
    for (let k = 0; k < options.length; k++) {
      i = (i + d + options.length) % options.length;
      if (!options[i].disabled) break;
    }
    setActive(i);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      hide();
    } else if (e.key === 'Tab') {
      // zurück zum Auslöser, von dort geht die Tab-Reihenfolge normal weiter
      e.preventDefault();
      hide();
    } else if (e.key.length === 1) {
      const now = Date.now();
      typed.current = { text: now - typed.current.at > 700 ? e.key : typed.current.text + e.key, at: now };
      const q = typed.current.text.toLowerCase();
      const hit = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(q));
      if (hit >= 0) setActive(hit);
    }
  };

  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <label className={hideLabel ? 'sr-only' : 'field-label'} id={`${id}-label`} htmlFor={id}>
        {label}
      </label>
      <div className="ctl" data-open={open && !closing}>
        <button ref={trigger} id={id} type="button" className="input justify-between gap-2 text-left" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-labelledby={`${id}-label ${id}`} onClick={() => (open ? hide() : show())} onKeyDown={onKey}>
          <span className="flex min-w-0 items-center gap-2.5">
            {current?.icon && <span className="shrink-0 text-ink-2">{current.icon}</span>}
            <span className={`truncate ${current ? '' : 'font-normal text-ink-3'}`}>{current ? current.label : placeholder}</span>
          </span>
          <span className="shrink-0 text-ink-3" style={{ transform: open && !closing ? 'rotate(180deg)' : 'none', transition: 'transform var(--dur-3) var(--spring)' }}>
            <Icon name="down" size={18} />
          </span>
        </button>
      </div>
      {hint && <p className="mt-1.5 text-sm text-ink-3">{hint}</p>}
      {open &&
        pos &&
        createPortal(
          <div
            ref={list}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={`${id}-label`}
            aria-activedescendant={`${id}-opt-${active}`}
            onKeyDown={onKey}
            onBlur={(e) => {
              const to = e.relatedTarget as Node | null;
              if (to && !list.current?.contains(to) && to !== trigger.current) hide(false);
            }}
            className="popover glass glass-menu scroll-x outline-none"
            data-closing={closing}
            style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width, maxWidth: 'min(92vw, 26rem)', maxHeight: pos.maxHeight, overflowY: 'auto', '--origin': pos.up ? 'bottom' : 'top', '--dir': pos.up ? -1 : 1 } as CSSProperties}
          >
            {options.map((o, i) => (
              <div key={o.value} id={`${id}-opt-${i}`} role="option" aria-selected={o.value === value} aria-disabled={o.disabled} data-active={i === active} className="opt" style={{ '--i': Math.min(i, 10), opacity: o.disabled ? 0.45 : undefined } as CSSProperties} onPointerMove={() => i !== active && setActive(i)} onClick={() => choose(o)}>
                {o.icon && <span className="shrink-0 text-ink-2">{o.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && <span className="block truncate text-sm font-normal text-ink-2">{o.hint}</span>}
                </span>
                {o.value === value && (
                  <span className="shrink-0" style={{ color: 'var(--accent-ink)' }}>
                    <Icon name="check" size={18} strokeWidth={2.6} />
                  </span>
                )}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Herkunft, Flächen, Überschriften                                    */
/* ------------------------------------------------------------------ */

/** Herkunft eines Regelwerts: Broschüre, vor Ort prüfen oder geändert. */
export function SourceChip({ meta, changed }: { meta: ParamMeta; changed?: boolean }) {
  if (changed) return <span className="chip chip-changed">geändert</span>;
  if (meta.source === 'broschuere') return <span className="chip chip-src">Broschüre {meta.ref ?? ''}</span>;
  if (meta.source === 'pruefbar') return <span className="chip chip-check">vor Ort prüfen</span>;
  return <span className="chip chip-src">Standard</span>;
}

/** Ruhige, deckende Arbeitsfläche. i staffelt das Einblenden beim Seitenaufbau. */
export function Panel({ title, action, children, className, id, i = 0, reveal }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string; i?: number; reveal?: boolean }) {
  return (
    <section id={id} className={`panel min-w-0 p-5 sm:p-6 ${reveal ? 'reveal' : 'rise'} ${className ?? ''}`} style={{ '--i': i } as CSSProperties}>
      {(title || action) && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {title && <h3 className="panel-h">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StepHead({ title, lead, aside }: { title: string; lead: string; aside?: ReactNode }) {
  return (
    <header className="rise mb-6 mt-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 sm:mt-10">
      <div className="min-w-0">
        <h2 className="display text-[2.4rem] sm:text-[3.4rem]">{title}</h2>
        <p className="mt-2.5 max-w-[60ch] text-[1.0625rem] text-ink-2">{lead}</p>
      </div>
      {aside}
    </header>
  );
}

const SEV_STYLE: Record<string, { icon: string; color: string; text: string }> = {
  ok: { icon: 'check', color: 'var(--ok)', text: 'In Ordnung:' },
  info: { icon: 'info', color: 'var(--ink-3)', text: 'Hinweis:' },
  warn: { icon: 'alert', color: 'var(--warn)', text: 'Warnung:' },
  error: { icon: 'error', color: 'var(--bad)', text: 'Fehler:' },
};

/** Zustand als Symbol; Form und Text unterscheiden ihn auch ohne Farbe. */
export function SeverityIcon({ severity, size = 20 }: { severity: string; size?: number }) {
  const s = SEV_STYLE[severity] ?? SEV_STYLE.info;
  return (
    <span style={{ color: s.color }} className="mt-0.5 inline-flex shrink-0">
      <Icon name={s.icon} size={size} />
      <span className="sr-only">{s.text}</span>
    </span>
  );
}

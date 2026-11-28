/**
 * Effekte mit Zweck: Lichtkegel auf Karten (Orientierung), Fortschrittsring und Häkchen (Rückmeldung),
 * Konfetti (Belohnung). Alles respektiert "Bewegung reduzieren".
 */
import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { reducedMotion } from './uiState';

/* ------------------------------------------------------------------ */
/* Lichtkegel, der dem Zeiger folgt, plus leichte Neigung              */
/* ------------------------------------------------------------------ */

export function useSpotlight<T extends HTMLElement>(tilt = 4) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || !window.matchMedia('(pointer: fine)').matches) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.dataset.tracking = 'true';
        el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
        el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
        el.style.setProperty('--ry', `${((x - 0.5) * 2 * tilt).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${((0.5 - y) * 2 * tilt).toFixed(2)}deg`);
      });
    };
    const leave = () => {
      cancelAnimationFrame(frame);
      delete el.dataset.tracking;
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [tilt]);
  return ref;
}

type SpotProps = {
  as?: ElementType;
  tilt?: number;
  className?: string;
  children: ReactNode;
  style?: CSSProperties;
  [key: string]: unknown;
};

/** Karte mit Lichtkegel. Für Auswahlkarten, nicht für Formulare. */
export function SpotCard({ as: Tag = 'div', tilt = 4, className, children, ...rest }: SpotProps) {
  const ref = useSpotlight<HTMLElement>(tilt);
  return (
    <Tag ref={ref} className={`spot ${className ?? ''}`} {...rest}>
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------------ */
/* Fortschrittsring                                                    */
/* ------------------------------------------------------------------ */

export function ProgressRing({ value, size = 44, stroke = 4, color = 'var(--accent-ink)', children, label }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        {/* bei 0 unsichtbar: runde Linienenden würden sonst einen Punkt zeichnen */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={v > 0 ? 1 : 0} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: 'stroke-dashoffset 700ms var(--ease)' }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">{children}</span>
    </span>
  );
}

/** Häkchen, das sich zeichnet. */
export function CheckDraw({ size = 20, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path className="draw" pathLength={1} d="M4.5 12.5l5 5L19.5 7" stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Zahlen, die hochzählen                                              */
/* ------------------------------------------------------------------ */

/** Zeigt eine Zahl und läuft bei Änderung weich zum neuen Wert. format macht daraus Text (z. B. Uhrzeit). */
export function CountUp({ value, format = (n) => String(Math.round(n)), duration = 650 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reducedMotion() || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const cur = a + (value - a) * eased;
      from.current = cur;
      setShown(cur);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  // Vorlesen soll nur den Endwert, nicht jede Zwischenzahl.
  return (
    <>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Konfetti: einmal, kurz, in den Markenfarben                         */
/* ------------------------------------------------------------------ */

// Türkis, Orange, Kreide – keine Farbreihe eines Verbands oder Wettbewerbs
const CONFETTI = ['#22ddbe', '#00756a', '#f26a1b', '#ff9a5c', '#f1f4f6'];

export function confetti(origin?: Element | null) {
  if (typeof document === 'undefined' || reducedMotion()) return;
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '90' });
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.remove();
  ctx.scale(dpr, dpr);
  const r = origin?.getBoundingClientRect();
  const ox = r ? r.left + r.width / 2 : w / 2;
  const oy = r ? r.top + r.height / 3 : h / 3;
  const parts = Array.from({ length: 70 }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    const speed = 5 + Math.random() * 8;
    return { x: ox, y: oy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, s: 4 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: CONFETTI[i % CONFETTI.length] };
  });
  const start = performance.now();
  const life = 1700;
  const tick = (now: number) => {
    const t = (now - start) / life;
    ctx.clearRect(0, 0, w, h);
    parts.forEach((p) => {
      p.vy += 0.24;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - Math.pow(t, 3));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    });
    if (t < 1) requestAnimationFrame(tick);
    else canvas.remove();
  };
  requestAnimationFrame(tick);
}

/**
 * Bewegung der Startseite: ein gemeinsamer Scroll-Takt schreibt Fortschrittswerte als
 * CSS-Variablen an die Abschnitte. Kein React-State je Bild.
 *
 *   --in   0 → 1, während der Abschnitt von unten ins Bild kommt
 *   --p    0 → 1, Fortschritt innerhalb des Abschnitts (bei angehefteten Szenen: über die ganze Strecke)
 *   --out  0 → 1, während der Abschnitt oben hinausläuft
 *
 * Bei „Bewegung reduzieren" stehen alle Werte fest auf dem Endzustand.
 */
import { createElement, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;

type Job = () => void;
const jobs = new Set<Job>();
let ticking = false;
const run = () => {
  ticking = false;
  jobs.forEach((j) => j());
};
const schedule = () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(run);
  }
};
let bound = false;
function subscribe(job: Job) {
  if (!bound && typeof window !== 'undefined') {
    bound = true;
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
  }
  jobs.add(job);
  schedule();
  return () => {
    jobs.delete(job);
  };
}

/**
 * - 'pin':  hoher Abschnitt mit `position: sticky`-Inhalt. --p läuft, solange der Inhalt angeheftet ist.
 * - 'pass': normaler Abschnitt. --p läuft, während er durchs Fenster wandert.
 * - 'leave': erster Bildschirm. --p = Anteil, der schon oben hinausgescrollt ist.
 */
export function useScrollProgress<T extends HTMLElement>(ref: RefObject<T | null>, opts: { mode?: 'pin' | 'pass' | 'leave'; onProgress?: (p: number) => void } = {}) {
  const { mode = 'pass' } = opts;
  const cb = useRef(opts.onProgress);
  cb.current = opts.onProgress;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion()) {
      el.style.setProperty('--in', '1');
      el.style.setProperty('--p', mode === 'leave' ? '0' : '1');
      el.style.setProperty('--out', '0');
      cb.current?.(mode === 'leave' ? 0 : 1);
      return;
    }
    let last = '';
    return subscribe(() => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      let p: number;
      let inn: number;
      let out: number;
      if (mode === 'pin') {
        const span = r.height - vh;
        // Ohne Anheften (sehr niedriges Fenster): Der Fortschritt läuft, während der Abschnitt hereinkommt.
        p = span > vh * 0.5 ? clamp01(-r.top / span) : clamp01((vh * 0.8 - r.top) / (vh * 0.6));
        inn = clamp01((vh - r.top) / (vh * 0.85));
        out = clamp01((vh - r.bottom) / (vh * 0.5));
      } else if (mode === 'leave') {
        p = clamp01(-r.top / Math.max(1, r.height));
        inn = 1;
        out = 0;
      } else {
        p = clamp01((vh - r.top) / (vh + r.height));
        inn = clamp01((vh - r.top) / (vh * 0.5));
        out = clamp01((vh * 0.42 - r.bottom) / (vh * 0.34));
      }
      const sig = `${p.toFixed(3)}|${inn.toFixed(3)}|${out.toFixed(3)}`;
      if (sig === last) return;
      last = sig;
      el.style.setProperty('--p', p.toFixed(4));
      el.style.setProperty('--in', inn.toFixed(4));
      el.style.setProperty('--out', out.toFixed(4));
      cb.current?.(p);
    });
  }, [ref, mode]);
}

/** Einmalig true, sobald das Element sichtbar wird. */
export function useInView<T extends HTMLElement>(ref: RefObject<T | null>, threshold = 0.25) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold, seen]);
  return seen;
}

/**
 * Überschrift wie eine Hallenbeleuchtung: Die Buchstaben steigen beim ersten Erscheinen auf,
 * beim Scrollen läuft das Licht von links nach rechts über die Zeilen. `\n` bricht die Zeile.
 */
export function KineticTitle({ text, as = 'h2', className = '', id, hold = false }: { text: string; as?: 'h1' | 'h2' | 'h3'; className?: string; id?: string; hold?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pass' });
  const seen = useInView(ref, 0.2) && !hold;
  const lines = text.split('\n');
  const total = text.replace(/\n/g, '').length;
  let i = 0;
  const children = lines.map((line, li) =>
    createElement(
      'span',
      { className: 'lp-kt-line', key: li, 'aria-hidden': true },
      line.split(' ').map((word, wi, all) =>
        createElement(
          'span',
          { className: 'lp-kt-word', key: wi },
          [...word].map((ch) => {
            const idx = i++;
            return createElement('span', { className: 'lp-kt-ch', key: idx, style: { '--i': idx } as CSSProperties }, ch);
          }),
          wi < all.length - 1 ? createElement('span', { className: 'lp-kt-sp', key: 'sp' }, ' ') : null,
        ),
      ),
    ),
  );
  return createElement(as, { ref, id, className: `lp-kinetic display ${seen ? 'is-in' : ''} ${className}`, 'aria-label': text.replace(/\n/g, ' '), style: { '--n': total } as CSSProperties }, children);
}

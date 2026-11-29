/**
 * Leiste der Website (Startseite und „So funktioniert Spielstand“): Marke, Seitenwechsel, Darstellung, Planer.
 * Sobald die Seite gescrollt ist, wird die Leiste zu Glas; das erkennt ein unsichtbarer Messpunkt am Seitenanfang.
 */
import { useEffect, useRef, useState } from 'react';
import { ThemeSwitch } from '../ThemeSwitch';
import { BrandMark } from './parts';
import { reducedMotion } from './motion';

export const HOWTO_HASH = '#so-funktionierts';

export function SiteNav({ page, onOpen, openLabel }: { page: 'start' | 'howto'; onOpen: () => void; openLabel: string }) {
  const probe = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = probe.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div ref={probe} className="lp-nav-probe" aria-hidden="true" />
      <header className={`lp-nav ${scrolled ? 'is-scrolled glass glass-bar' : ''}`}>
        <a
          className="lp-brand"
          href="#start"
          onClick={(e) => {
            if (page !== 'start') return;
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
          }}
          aria-label={page === 'start' ? 'Spielstand, Der Turnierplaner: zum Seitenanfang' : 'Spielstand, Der Turnierplaner: zur Startseite'}
        >
          <BrandMark size={32} />
          <span className="lp-wordmark">
            <span className="display">Spielstand</span>
            <span className="lp-wordmark-sub">Der Turnierplaner</span>
          </span>
        </a>
        <nav aria-label="Website" className="flex items-center gap-1 sm:gap-2">
          {page === 'start' ? (
            <a className="lp-navlink" href={HOWTO_HASH}>
              So funktioniert’s
            </a>
          ) : (
            <a className="lp-navlink" href="#start">
              Startseite
            </a>
          )}
          <ThemeSwitch className="max-md:hidden" />
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>
            {openLabel}
          </button>
        </nav>
      </header>
    </>
  );
}

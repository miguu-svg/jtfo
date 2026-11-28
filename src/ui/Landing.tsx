/**
 * Startseite der Website: oben der Erklärfilm, darunter erklärt sich der Planer beim Scrollen.
 * Die Seite steht für sich (kein Zustand des Planers); alle Zahlen sind mit der Engine
 * aus den Beispielen gerechnet.
 */
import { ThemeSwitch } from './ThemeSwitch';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './kit';
import { Film, type FilmHandle } from './landing/Film';
import { KineticTitle, reducedMotion, useScrollProgress } from './landing/motion';
import { BrandMark } from './landing/parts';
import { CheckSection, HallSection, LiveSection, PrintSection, ResultsSection, RulesSection } from './landing/sections';
import './landing/landing.css';

/** `returning`: Auf diesem Gerät liegt schon ein Plan – die Knöpfe heißen dann „Weiter planen“. */
export function Landing({ onOpen, returning = false }: { onOpen: () => void; returning?: boolean }) {
  const openLabel = returning ? 'Weiter planen' : 'Planer öffnen';
  const film = useRef<FilmHandle>(null);
  const hero = useRef<HTMLElement>(null);
  const story = useRef<HTMLDivElement>(null);
  useScrollProgress(hero, { mode: 'leave' });

  // Seitentitel nur für diese Seite
  useEffect(() => {
    const prev = document.title;
    document.title = 'Spielstand – Der Turnierplaner';
    return () => {
      document.title = prev;
    };
  }, []);

  // Die Leiste wird beim Scrollen zu Glas
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  const smooth = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth');
  const toStory = () => {
    story.current?.scrollIntoView({ behavior: smooth(), block: 'start' });
    story.current?.focus({ preventScroll: true });
  };
  const replay = () => {
    window.scrollTo({ top: 0, behavior: smooth() });
    film.current?.replay();
    hero.current?.querySelector<HTMLElement>('.lp-film-btn')?.focus({ preventScroll: true });
  };

  return (
    <div className="lp">
      <div className="backdrop" aria-hidden="true" />
      <a
        className="skip btn btn-strong btn-sm"
        href="#lp-inhalt"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('lp-inhalt')?.focus();
        }}
      >
        Zum Inhalt springen
      </a>

      <header className={`lp-nav ${scrolled ? 'is-scrolled glass glass-bar' : ''}`}>
        <a
          className="lp-brand"
          href="#start"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: smooth() });
          }}
          aria-label="Spielstand – Der Turnierplaner, zum Seitenanfang"
        >
          <BrandMark size={32} />
          <span className="lp-wordmark">
            <span className="display">Spielstand</span>
            <span className="lp-wordmark-sub">Der Turnierplaner</span>
          </span>
        </a>
        <div className="flex items-center gap-2">
          <ThemeSwitch className="max-sm:hidden" />
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>
            {openLabel}
          </button>
        </div>
      </header>

      <main id="lp-inhalt" tabIndex={-1} className="relative z-10 outline-none">
        <section ref={hero} className="lp-hero" aria-labelledby="lp-hero-title">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-text">
              <p className="lp-kicker">Für Vereine, Schulen, Betriebs- und Freizeitturniere</p>
              <KineticTitle as="h1" id="lp-hero-title" className="lp-hero-title" text={'Der ganze Turniertag.\nEin Plan.'} />
              <p className="lp-lede">Turniere anlegen, planen und leiten: Spielstand verteilt bis zu vier Turniere auf deine Felder, rechnet Tabellen und Platzierungen und bringt jeden Spielstand live aufs Handy und auf den großen Bildschirm.</p>
              <div className="lp-cta">
                <button type="button" className="btn btn-primary" onClick={onOpen}>
                  {openLabel}
                  <Icon name="right" size={18} />
                </button>
                <button type="button" className="btn btn-ghost" onClick={toStory}>
                  So funktioniert es
                  <Icon name="down" size={18} />
                </button>
              </div>
              <p className="lp-note">Läuft im Browser, ohne Anmeldung. Deine Daten bleiben auf deinem Gerät.</p>
            </div>
            <Film ref={film} />
          </div>
        </section>

        <div ref={story} id="lp-story" tabIndex={-1} className="outline-none">
          <HallSection />
          <RulesSection />
          <CheckSection />
          <ResultsSection />
          <LiveSection />
          <PrintSection />
        </div>

        <section className="lp-section lp-close" aria-labelledby="lp-close-title">
          <div className="lp-wrap">
            <KineticTitle id="lp-close-title" className="lp-title" text={'Plane deinen\nTurniertag.'} />
            <ul className="lp-points">
              <li>
                <Icon name="monitor" size={20} />
                <span>
                  <b>Läuft im Browser.</b> Am Laptop, Tablet oder Handy, ohne Installation und ohne Anmeldung.
                </span>
              </li>
              <li>
                <Icon name="file" size={20} />
                <span>
                  <b>Deine Daten bleiben bei dir.</b> Der Plan liegt auf deinem Gerät. Nur im Live-Modus geht der Spielstand an die Handys in der Halle.
                </span>
              </li>
              <li>
                <Icon name="flag" size={20} />
                <span>
                  <b>Sechs Sportarten.</b> Badminton, Basketball, Handball, Zweifelderball, Fußball und Volleyball, jede mit eigenen Regeln und Spielmodi.
                </span>
              </li>
            </ul>
            <div className="lp-cta">
              <button type="button" className="btn btn-primary" onClick={onOpen}>
                {openLabel}
                <Icon name="right" size={18} />
              </button>
              <button type="button" className="btn btn-ghost" onClick={replay}>
                <Icon name="play" size={18} />
                Film noch einmal ansehen
              </button>
            </div>
          </div>
          <footer className="lp-wrap lp-foot">
            <span>Mannschaften, Ergebnisse und Zeiten auf dieser Seite sind Beispieldaten.</span>
            <span className="flex flex-wrap items-center gap-3">
              <span>Spielstand – Der Turnierplaner</span>
              <ThemeSwitch labels />
            </span>
          </footer>
        </section>
      </main>
    </div>
  );
}

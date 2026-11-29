/**
 * Startseite der Website: oben der Trailer, darunter erklärt sich der Planer beim Scrollen,
 * Schritt für Schritt wie im Planer. Alle Erklärungen und Fragen stehen gesammelt unter
 * „So funktioniert Spielstand“ (#so-funktionierts). Die Seite steht für sich (kein Zustand des Planers);
 * alle Zahlen sind mit der Engine aus den Beispielen gerechnet.
 */
import { useEffect, useRef } from 'react';
import { ThemeSwitch } from './ThemeSwitch';
import { Icon } from './kit';
import { Trailer } from './landing/Trailer';
import { KineticTitle, useScrollProgress } from './landing/motion';
import { SiteNav, HOWTO_HASH } from './landing/SiteNav';
import { CheckSection, HallSection, LiveSection, PrintSection, ResultsSection, RulesSection } from './landing/sections';
import './landing/landing.css';

/** Die häufigsten Fragen als Abkürzung auf die Erklärseite */
const QUICK_FAQ: [string, string][] = [
  ['faq-konto', 'Brauche ich ein Konto?'],
  ['faq-draussen', 'Geht das auch draußen?'],
  ['faq-offline', 'Was passiert ohne Internet?'],
  ['faq-daten', 'Wer sieht meine Daten?'],
];

/** `returning`: Auf diesem Gerät liegt schon ein Plan – die Knöpfe heißen dann „Weiter planen“. */
export function Landing({ onOpen, returning = false }: { onOpen: () => void; returning?: boolean }) {
  const openLabel = returning ? 'Weiter planen' : 'Planer öffnen';
  const hero = useRef<HTMLElement>(null);
  useScrollProgress(hero, { mode: 'leave' });

  // Seitentitel nur für diese Seite
  useEffect(() => {
    const prev = document.title;
    document.title = 'Spielstand – Der Turnierplaner';
    return () => {
      document.title = prev;
    };
  }, []);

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

      <SiteNav page="start" onOpen={onOpen} openLabel={openLabel} />

      <main id="lp-inhalt" tabIndex={-1} className="relative z-10 outline-none">
        <section ref={hero} className="lp-hero" aria-labelledby="lp-hero-title">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-text">
              <KineticTitle as="h1" id="lp-hero-title" className="lp-hero-title" text={'Der ganze Turniertag.\nEin Plan.'} />
              <p className="lp-lede">Für Vereine, Schulen und Freizeitturniere: Spielstand plant die Spiele, rechnet die Tabellen und zeigt jeden Stand live.</p>
              <div className="lp-cta">
                <button type="button" className="btn btn-primary" onClick={onOpen}>
                  {openLabel}
                  <Icon name="right" size={18} />
                </button>
                <a className="btn btn-ghost" href={HOWTO_HASH}>
                  So funktioniert’s
                </a>
              </div>
              <p className="lp-note">Im Browser, ohne Konto. Dein Plan bleibt auf deinem Gerät.</p>
            </div>
            <Trailer id="lp-trailer" />
          </div>
        </section>

        <div id="lp-story">
          <HallSection />
          <RulesSection />
          <CheckSection />
          <PrintSection />
          <ResultsSection />
          <LiveSection />
        </div>

        <section className="lp-section lp-close" aria-labelledby="lp-close-title">
          <div className="lp-wrap">
            <KineticTitle id="lp-close-title" className="lp-title" text={'Plane deinen\nTurniertag.'} />
            <ul className="lp-points">
              <li>
                <Icon name="monitor" size={20} />
                <span>
                  <b>Läuft im Browser.</b> Am Laptop, Tablet oder Handy. Ohne Installation, ohne Konto.
                </span>
              </li>
              <li>
                <Icon name="file" size={20} />
                <span>
                  <b>Dein Plan bleibt bei dir.</b> Er liegt auf deinem Gerät. Nur im Live-Modus gehen Spielplan und Ergebnisse an die Handys am Spielort.
                </span>
              </li>
              <li>
                <Icon name="flag" size={20} />
                <span>
                  <b>Sechs Sportarten, drinnen und draußen.</b> Badminton, Basketball, Fußball, Handball, Volleyball und Zweifelderball, jede mit eigenen Regeln und Spielmodi.
                </span>
              </li>
            </ul>
            <div className="lp-cta">
              <button type="button" className="btn btn-primary" onClick={onOpen}>
                {openLabel}
                <Icon name="right" size={18} />
              </button>
              <a className="btn btn-ghost" href={HOWTO_HASH}>
                So funktioniert’s
              </a>
            </div>
            <div className="lp-faq">
              <h3 className="display">Häufige Fragen</h3>
              <ul>
                {QUICK_FAQ.map(([id, q]) => (
                  <li key={id}>
                    <a href={`${HOWTO_HASH}/${id}`}>
                      <span>{q}</span>
                      <Icon name="right" size={18} />
                    </a>
                  </li>
                ))}
              </ul>
              <a className="lp-faq-all" href={`${HOWTO_HASH}/fragen`}>
                Alle Fragen und Antworten
              </a>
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

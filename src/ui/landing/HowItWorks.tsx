/**
 * „So funktioniert Spielstand“: alle Erklärungen an einer Stelle. Trailer, die sechs Schritte des Planers,
 * wer am Turniertag was tut, die Unterlagen, Regeln, Datenschutz und häufige Fragen.
 * Erreichbar unter #so-funktionierts; einzelne Abschnitte und Fragen unter #so-funktionierts/<id>.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../kit';
import { SiteNav, HOWTO_HASH } from './SiteNav';
import { Trailer } from './Trailer';
import { reducedMotion } from './motion';
import { BRAND_SITE } from '../../brand';
import './landing.css';

interface Step {
  title: string;
  text: string;
  result: string;
}

const STEPS: Step[] = [
  {
    title: 'Spielort und Tag',
    text: 'Du trägst ein, wo und wann gespielt wird: Spielort, Datum, Uhrzeiten und wie viele Felder nebeneinander bespielt werden. Das geht in der Halle genauso wie draußen auf dem Platz.',
    result: 'Bis zu 8 Felder und bis zu 4 Turniere am selben Tag.',
  },
  {
    title: 'Sportarten und Teams',
    text: 'Für jedes Turnier wählst du Sportart, Klasse und Spielmodus und trägst die Mannschaften ein. Spielzeit, Punkte und die Regeln bei Gleichstand sind vorbelegt. Du kannst jeden Wert ändern.',
    result: '2 bis 12 Mannschaften je Turnier. Die Staffeln, also die Gruppen der Vorrunde, lost du auf Wunsch per Handy aus.',
  },
  {
    title: 'Planung und Prüfung',
    text: 'Spielstand verteilt alle Spiele auf die Felder. Keine Mannschaft spielt zweimal gleichzeitig, die Pausen werden eingehalten. Passt der Tag nicht, schlägt der Smart-Check Lösungen vor und zeigt, was jede bringt.',
    result: 'Ein Zeitplan, der in dein Zeitfenster passt.',
  },
  {
    title: 'Vorschau und Druck',
    text: 'Du siehst den fertigen Plan und druckst, was du am Tag brauchst: Spielplan, Klemmbrett, Schiedsrichterkarten, Feldkarten, Kabinenschilder und den QR-Aushang.',
    result: 'Alle Unterlagen als PDF, erstellt auf deinem Gerät.',
  },
  {
    title: 'Turnierverlauf',
    text: 'Am Turniertag schaltest du den Live-Modus ein. Ergebnisse trägst du selbst ein, oder sie kommen vom Feld. Läuft etwas anders als geplant, änderst du Feld, Uhrzeit oder Reihenfolge von Hand und schreibst Hinweise an alle.',
    result: 'Alle sehen denselben Stand. Am Ende gibt es den Turnierverlauf als PDF.',
  },
  {
    title: 'Urkunden',
    text: 'Aus den Platzierungen entstehen Urkunden für alle Mannschaften. Dazu kommen Urkunden für die beste Spielerin oder den besten Spieler und für die Fair-Play-Mannschaft.',
    result: 'Fertig zum Drucken für die Siegerehrung.',
  },
];

interface Role {
  name: string;
  icon: string;
  access: string;
  does: string;
}

const ROLES: Role[] = [
  { name: 'Turnierleitung', icon: 'monitor', access: 'Laptop oder Tablet', does: 'Plant das Turnier, schaltet live, behält eingehende Meldungen im Blick, ändert bei Bedarf Feld oder Uhrzeit und schreibt Hinweise.' },
  { name: 'Helfer am Feld', icon: 'flag', access: 'Handy, Link und 6-stellige PIN', does: 'Melden Zwischen- und Endstände ihres Feldes. Sie sehen sofort, ob die Meldung angekommen ist.' },
  { name: 'Schiedsrichter', icon: 'file', access: 'Schiedsrichterkarte mit QR-Code', does: 'Scannen nach dem Spiel den Code und schicken den Spielbericht: Ergebnis, Fairness-Noten, Fair-Play-Mannschaft, die Besten und eine Bemerkung.' },
  { name: 'Mannschaften', icon: 'users', access: 'Handy und QR-Code', does: 'Ziehen bei der Auslosung ihr Los, filtern die Live-Ansicht auf die eigene Mannschaft und stimmen über die Besten ab, wenn die Turnierleitung das anbietet.' },
  { name: 'Zuschauer', icon: 'search', access: 'Handy und QR-Aushang', does: 'Sehen laufende Spiele, Ergebnisse und Tabellen. Fällt ein Tor, springt die Ziffer um. Keine App, keine Anmeldung.' },
  { name: 'Beamer oder Fernseher', icon: 'grid', access: 'Vollbild', does: 'Zeigt je Feld das laufende Spiel groß, dazu im Wechsel Spieltag, Tabellen und Hinweise. Am Laptop der Turnierleitung läuft das auch ohne Internet.' },
];

const DOCS_BEFORE: [string, string][] = [
  ['Spielplan', 'Alle Spiele auf einer A4-Seite, mit Kästchen für die Ergebnisse.'],
  ['Klemmbrett', 'Spielplan, Kreuztabelle zum Ausrechnen, Logo des Veranstalters und QR-Code zur Live-Ansicht auf einem Blatt.'],
  ['Schiedsrichterkarten', 'Vier Karten je Blatt: Ergebnis, Fairness, Fair-Play-Mannschaft, die Besten und der QR-Code für den Spielbericht.'],
  ['Feldkarten', 'Große Schilder „Feld 1“, „Feld 2“ und so weiter, damit jeder sein Feld findet.'],
  ['Kabinenschilder', 'Je Mannschaft ein Schild, auf Wunsch mit Logo.'],
  ['QR-Aushang', 'Der Code zur Live-Ansicht für Eingang, Tribüne oder Spielfeldrand.'],
  ['Ausfüllbares PDF', 'Ergebnisse direkt im PDF eintragen. Tabellen und Finalrunde rechnen dort mit.'],
];
const DOCS_AFTER: [string, string][] = [
  ['Turnierverlauf und Abschlussprotokoll', 'Alle Ergebnisse, Tabellen, Platzierungen, Auszeichnungen, Fair-Play-Wertung und Bemerkungen.'],
  ['Urkunden', 'Für jede Platzierung, für die beste Spielerin oder den besten Spieler und für die Fair-Play-Mannschaft.'],
];

interface Faq {
  id: string;
  q: string;
  a: ReactNode;
}

const FAQ: Faq[] = [
  { id: 'faq-konto', q: 'Brauche ich ein Konto?', a: 'Nein. Spielstand läuft im Browser, ohne Anmeldung und ohne Installation. Auch Helfer, Schiedsrichter und Zuschauer brauchen kein Konto und keine App.' },
  { id: 'faq-draussen', q: 'Geht das auch draußen?', a: 'Ja. Ein Feld ist alles, worauf gleichzeitig ein Spiel läuft: ein Hallenfeld, ein Rasenplatz oder ein Beachfeld. Für die Live-Ansicht und Meldungen vom Feld brauchen die Handys mobiles Internet.' },
  { id: 'faq-offline', q: 'Was passiert ohne Internet?', a: 'Planen, Ergebnisse eintragen, Drucken und das Vollbild am selben Laptop gehen ohne Internet, solange die Seite geöffnet ist. Zum ersten Öffnen brauchst du Internet. Live-Ansicht auf den Handys, Meldungen vom Feld, Spielberichte, Abstimmung und Auslosung brauchen eine Verbindung.' },
  { id: 'faq-geraete', q: 'Welche Geräte brauche ich?', a: 'Für die Turnierleitung einen Laptop oder ein Tablet mit aktuellem Browser. Für Helfer und Schiedsrichter reicht ein Handy. Ein Beamer oder Fernseher ist praktisch, aber nicht nötig.' },
  { id: 'faq-groesse', q: 'Wie groß darf ein Turnier sein?', a: 'Bis zu 4 Turniere am selben Tag, bis zu 8 Felder und 2 bis 12 Mannschaften je Turnier.' },
  {
    id: 'faq-aendern',
    q: 'Wie ändere ich während des Turniers Feld oder Uhrzeit?',
    a: 'Im Schritt Turnierverlauf verschiebst du ein Spiel auf ein anderes Feld, auf eine andere Uhrzeit oder an eine andere Stelle in der Reihenfolge. Wird ein Feld frei, laufen so zum Beispiel das Spiel um Platz 3 und das Finale gleichzeitig. Spielstand zeigt dir, wenn dabei eine Mannschaft oder ein Feld doppelt belegt wäre. Handys und Beamer zeigen den neuen Plan.',
  },
  {
    id: 'faq-ergebnisse',
    q: 'Wie kommen die Ergebnisse vom Feld?',
    a: 'Auf drei Wegen. Du trägst sie selbst ein. Helfer melden Zwischen- und Endstände mit Link und PIN. Oder die Schiedsrichterin scannt nach dem Spiel den QR-Code auf ihrer Karte und schickt den Spielbericht. Alles landet in deinem Plan, und du kannst jedes Ergebnis korrigieren.',
  },
  {
    id: 'faq-auslosung',
    q: 'Wie funktioniert die Auslosung?',
    a: 'Die Auslosung ist freiwillig und geht bei Turnieren mit zwei Staffeln (Gruppen der Vorrunde). Die Turnierleitung öffnet sie in Schritt 2, der Live-Modus startet dabei mit. Jede Mannschaft scannt den QR-Code, wählt sich aus und drückt einmal auf den Losknopf. Spielstand teilt sie zufällig einer Staffel mit freiem Platz zu, die Staffeln bleiben gleich groß. Das Ergebnis sehen alle sofort, auf dem Beamer füllt sich die Auslosungstafel.',
  },
  {
    id: 'faq-fairplay',
    q: 'Wie wird die Fair-Play-Mannschaft ermittelt?',
    a: 'Nach jedem Spiel geben die Schiedsrichter beiden Mannschaften eine Note von 1 (sehr fair) bis 5 (unfair) und wählen die fairere Mannschaft des Spiels. Vorn liegt, wer am häufigsten gewählt wurde. Bei Gleichstand zählt der bessere Notendurchschnitt.',
  },
  {
    id: 'faq-falsch',
    q: 'Was mache ich, wenn ein Ergebnis falsch ist?',
    a: 'Trag es neu ein. Tabellen, Finalpaarungen und Platzierungen rechnen sofort neu, Handys und Beamer zeigen den neuen Stand. Jede Änderung lässt sich rückgängig machen.',
  },
  {
    id: 'faq-daten',
    q: 'Wer sieht meine Daten?',
    a: 'Ohne Live-Modus niemand: Der Plan bleibt auf deinem Gerät. Im Live-Modus sieht jeder mit dem Link oder QR-Code Turniername, Spielort, Mannschaften, Spielplan und Ergebnisse. 24 Stunden nach der letzten Änderung löscht der Server den Live-Stand, beim Beenden des Live-Modus sofort.',
  },
  {
    id: 'faq-zweites-geraet',
    q: 'Kann ich auf einem zweiten Gerät weiterplanen?',
    a: 'Noch nicht. Der Plan liegt in dem Browser, in dem du ihn angelegt hast. Andere Geräte sehen im Live-Modus den Stand und können Ergebnisse melden. Den Plan ändern kann nur die Turnierleitung.',
  },
  { id: 'faq-drucker', q: 'Brauche ich einen Farbdrucker?', a: 'Nein. Alle Unterlagen sind in Schwarzweiß gut lesbar. Die Farben der Turniere helfen nur beim schnellen Zuordnen.' },
  { id: 'faq-sportarten', q: 'Welche Sportarten gehen?', a: 'Badminton, Basketball, Fußball, Handball, Volleyball und Zweifelderball. Jede Sportart bringt ihre Spielfelder, ihre Zählweise und ihre Regeln bei Gleichstand mit.' },
  {
    id: 'faq-jtfo',
    q: 'Ist Spielstand die offizielle Software von „Jugend trainiert für Olympia“?',
    a: 'Nein. Spielstand ist ein eigenständiger Turnierplaner. Die Vorlage übernimmt die Werte der Schulsportbroschüre Brandenburg 2026/27. Verbindlich sind die Ausschreibung und die Turnierleitung vor Ort.',
  },
];

const TOC: [string, string][] = [
  ['schritte', 'Sechs Schritte'],
  ['turniertag', 'Am Turniertag'],
  ['unterlagen', 'Unterlagen'],
  ['regeln', 'Regeln und Vorlagen'],
  ['daten', 'Deine Daten'],
  ['fragen', 'Häufige Fragen'],
];

const link = (id: string) => `${HOWTO_HASH}/${id}`;

/** Ziel aus der Adresse: "#so-funktionierts/faq-konto" -> "faq-konto" */
function targetFromHash(): string | null {
  const h = window.location.hash;
  if (!h.startsWith(HOWTO_HASH + '/')) return null;
  return decodeURIComponent(h.slice(HOWTO_HASH.length + 1)) || null;
}

const TITLE = 'So funktioniert Spielstand: Turniere planen, leiten und auswerten';
const DESCRIPTION = 'Alle Schritte des Turnierplaners, wer am Turniertag was tut, die Unterlagen zum Drucken, Datenschutz und häufige Fragen.';

export function HowItWorks({ onOpen, returning = false }: { onOpen: () => void; returning?: boolean }) {
  const openLabel = returning ? 'Weiter planen' : 'Planer öffnen';
  const main = useRef<HTMLElement>(null);

  // Titel und Beschreibung nur für diese Seite
  useEffect(() => {
    const prev = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const prevDesc = meta?.content;
    document.title = TITLE;
    if (meta) meta.content = DESCRIPTION;
    return () => {
      document.title = prev;
      if (meta && prevDesc !== undefined) meta.content = prevDesc;
    };
  }, []);

  // Sprungziel aus der Adresse: Abschnitt oder Frage (die dann aufgeklappt wird)
  useEffect(() => {
    const go = (first: boolean) => {
      const id = targetFromHash();
      const el = id ? document.getElementById(id) : null;
      if (!el) {
        window.scrollTo({ top: 0, behavior: first || reducedMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (el instanceof HTMLDetailsElement) el.open = true;
      el.scrollIntoView({ behavior: first || reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      const focusable = el instanceof HTMLDetailsElement ? el.querySelector('summary') : el;
      (focusable as HTMLElement | null)?.focus({ preventScroll: true });
    };
    go(true);
    const onHash = () => go(false);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div className="lp hw">
      <div className="backdrop" aria-hidden="true" />
      <a
        className="skip btn btn-strong btn-sm"
        href="#hw-inhalt"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Zum Inhalt springen
      </a>
      <SiteNav page="howto" onOpen={onOpen} openLabel={openLabel} />

      <main ref={main} id="hw-inhalt" tabIndex={-1} className="relative z-10 outline-none">
        <header className="lp-wrap hw-hero">
          <h1 className="display hw-title">So funktioniert Spielstand</h1>
          <p className="hw-lede">Vom leeren Plan bis zur Siegerehrung: was du einträgst, was Spielstand ausrechnet und wer am Turniertag was sieht.</p>
          <Trailer id="hw-trailer" className="hw-trailer" />
          <nav aria-label="Auf dieser Seite" className="hw-toc">
            <ul>
              {TOC.map(([id, label]) => (
                <li key={id}>
                  <a href={link(id)}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <section id="schritte" tabIndex={-1} className="hw-section lp-wrap" aria-labelledby="hw-steps-title">
          <h2 id="hw-steps-title" className="display hw-h2">
            In sechs Schritten zum Turniertag
          </h2>
          <p className="hw-intro">Der Planer führt dich der Reihe nach durch. Du kannst jederzeit zurückspringen, alles rechnet sofort neu.</p>
          <ol className="hw-steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="hw-step-nr display" aria-hidden="true">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="display hw-h3">
                    <span className="sr-only">Schritt {i + 1}: </span>
                    {s.title}
                  </h3>
                  <p>{s.text}</p>
                  <p className="hw-result">
                    <Icon name="check" size={18} strokeWidth={2.5} />
                    <span>{s.result}</span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="turniertag" tabIndex={-1} className="hw-section lp-wrap" aria-labelledby="hw-roles-title">
          <h2 id="hw-roles-title" className="display hw-h2">
            Am Turniertag: Wer macht was?
          </h2>
          <p className="hw-intro">Eine Person leitet das Turnier am Laptop oder Tablet. Alle anderen kommen über einen Link oder einen QR-Code dazu, ohne Konto und ohne App.</p>
          <dl className="hw-roles">
            {ROLES.map((r) => (
              <div key={r.name} className="hw-role">
                <dt>
                  <span className="hw-role-icon" aria-hidden="true">
                    <Icon name={r.icon} size={22} />
                  </span>
                  <span className="display hw-h3">{r.name}</span>
                </dt>
                <dd className="hw-role-access">{r.access}</dd>
                <dd className="hw-role-does">{r.does}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="unterlagen" tabIndex={-1} className="hw-section lp-wrap" aria-labelledby="hw-docs-title">
          <h2 id="hw-docs-title" className="display hw-h2">
            Unterlagen zum Drucken
          </h2>
          <p className="hw-intro">Alle Unterlagen sind PDF-Dateien. Sie entstehen auf deinem Gerät, passen auf A4 und sind auch in Schwarzweiß gut lesbar.</p>
          <div className="hw-docs">
            <div>
              <h3 className="display hw-h3">Vor dem Turnier</h3>
              <DocList items={DOCS_BEFORE} />
            </div>
            <div>
              <h3 className="display hw-h3">Nach dem Turnier</h3>
              <DocList items={DOCS_AFTER} />
            </div>
          </div>
        </section>

        <div className="lp-wrap hw-pair">
          <section id="regeln" tabIndex={-1} className="hw-section" aria-labelledby="hw-rules-title">
            <h2 id="hw-rules-title" className="display hw-h2">
              Regeln und Vorlagen
            </h2>
            <div className="hw-prose">
              <p>Sechs Sportarten: Badminton, Basketball, Fußball, Handball, Volleyball und Zweifelderball. Jede bringt ihre Spielfelder, ihre Zählweise und ihre Regeln bei Gleichstand mit.</p>
              <p>Als Spielmodus wählst du „Jeder gegen jeden“, auf Wunsch mit Rückrunde, oder zwei Staffeln (Gruppen) mit Halbfinale und Finale oder mit Platzierungsspielen.</p>
              <p>Die allgemeine Vorlage ist ein Startpunkt. Spielzeit, Punkte für Sieg und Unentschieden und die Reihenfolge bei Gleichstand stellst du je Turnier ein.</p>
              <p>
                Die Vorlage „Jugend trainiert für Olympia (Brandenburg 2026/27)“ übernimmt die Werte der Schulsportbroschüre. Wo die Broschüre nichts festlegt, steht im Planer „vor Ort prüfen“.
              </p>
            </div>
          </section>
          <section id="daten" tabIndex={-1} className="hw-section" aria-labelledby="hw-data-title">
            <h2 id="hw-data-title" className="display hw-h2">
              Deine Daten
            </h2>
            <div className="hw-prose">
              <p>Kein Konto, keine Anmeldung. Dein Plan liegt im Browser des Geräts, auf dem du planst.</p>
              <p>Im Live-Modus gehen Turniername, Datum, Spielort, Mannschaften, Spielplan und Ergebnisse an einen Server in Frankfurt, damit Handys und Beamer sie zeigen können. Der Name des Ausrichters und die Logos bleiben auf deinem Gerät.</p>
              <p>24 Stunden nach der letzten Änderung löscht der Server den Live-Stand. Beendest du den Live-Modus, ist er sofort weg.</p>
              <p>Helfer brauchen eine 6-stellige PIN, eine neue PIN macht die alte ungültig. Jeder Spielbericht trägt einen eigenen Schlüssel der Karte, den der Planer vor dem Übernehmen prüft.</p>
              <p>Löschst du die Browserdaten, ist der Plan weg. Druck dir wichtige Unterlagen rechtzeitig aus.</p>
            </div>
          </section>
        </div>

        <section id="fragen" tabIndex={-1} className="hw-section lp-wrap" aria-labelledby="hw-faq-title">
          <h2 id="hw-faq-title" className="display hw-h2">
            Häufige Fragen
          </h2>
          <div className="hw-faq">
            {FAQ.map((f) => (
              <details key={f.id} id={f.id} className="hw-q">
                <summary>
                  <span>{f.q}</span>
                  <span className="hw-q-icon" aria-hidden="true">
                    <Icon name="plus" size={20} />
                  </span>
                </summary>
                <div className="hw-a">
                  <p>{f.a}</p>
                  <a className="hw-anchor" href={link(f.id)}>
                    Link zu dieser Frage
                  </a>
                </div>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-wrap hw-end" aria-labelledby="hw-end-title">
          <h2 id="hw-end-title" className="display hw-h2">
            Bereit für deinen Turniertag?
          </h2>
          <p className="hw-intro">Öffne den Planer und probier ein Beispiel aus. Du brauchst kein Konto.</p>
          <div className="lp-cta">
            <button type="button" className="btn btn-primary" onClick={onOpen}>
              {openLabel}
              <Icon name="right" size={18} />
            </button>
            <a className="btn btn-ghost" href="#start">
              Zur Startseite
            </a>
          </div>
          <footer className="lp-foot hw-foot">
            <span>Spielstand, Der Turnierplaner. {BRAND_SITE}</span>
          </footer>
        </section>
      </main>
    </div>
  );
}

function DocList({ items }: { items: [string, string][] }) {
  return (
    <ul className="hw-doclist">
      {items.map(([t, d]) => (
        <li key={t}>
          <Icon name="file" size={20} />
          <span>
            <b>{t}</b>
            {d}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Zuerst die Grundstile: Ansichten bringen eigene CSS-Dateien mit, die darauf aufbauen.
import './styles.css';
import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LiveApp } from './live/LiveView';
import { ScreenApp } from './live/ScreenView';
import { HelperApp } from './live/HelperView';
import { VoteApp } from './live/VoteView';
import { ReportApp } from './live/ReportView';
import { DrawApp } from './live/DrawView';
import { Landing } from './ui/Landing';
import { HowItWorks } from './ui/landing/HowItWorks';
import { HOWTO_HASH } from './ui/landing/SiteNav';
import { routeFromLocation } from './live/sync';

document.documentElement.lang = 'de';

const PLANNER = '#planer';

/** Liegt auf diesem Gerät schon ein Plan? Dann bietet die Startseite „Weiter planen“ an. */
function knowsPlanner(): boolean {
  try {
    return window.localStorage.getItem('jtfo-turnierplaner:v1') !== null;
  } catch {
    return false;
  }
}

/**
 * Startseite, Erklärseite oder Planer. Die Adresse ohne Zusatz (und #start) zeigt immer die Startseite,
 * #so-funktionierts (auch mit /abschnitt) die Erklärseite, #planer den Planer – so sind alle verlinkbar.
 */
function Site() {
  const pick = () => {
    const h = window.location.hash;
    if (h === PLANNER) return 'app';
    if (h === HOWTO_HASH || h.startsWith(HOWTO_HASH + '/')) return 'howto';
    return 'start';
  };
  const [view, setView] = useState<'app' | 'start' | 'howto'>(pick);
  useEffect(() => {
    const onHash = () =>
      setView((was) => {
        const next = pick();
        // Seitenwechsel beginnen oben (Sprungziele auf der Erklärseite regelt die Seite selbst)
        if (next !== was && next !== 'howto') window.scrollTo({ top: 0 });
        return next;
      });
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  if (view === 'app') return <App />;
  const open = () => {
    window.location.hash = PLANNER;
    window.scrollTo({ top: 0 });
  };
  if (view === 'howto') return <HowItWorks returning={knowsPlanner()} onOpen={open} />;
  return <Landing returning={knowsPlanner()} onOpen={open} />;
}

// Sonderansichten kommen über die Adresse: ?live= (Handy), ?screen= (Vollbild), ?helfer= (Eingabe am Feld), ?vote= (Abstimmung), ?los= (Auslosung)
const route = routeFromLocation();
let page: ReactNode;
if (!route) page = <Site />;
else if (route.kind === 'live') page = <LiveApp code={route.code} />;
else if (route.kind === 'screen') page = <ScreenApp code={route.code} />;
else if (route.kind === 'screen-local') page = <ScreenApp code={null} />;
else if (route.kind === 'helper') page = <HelperApp code={route.code} />;
else if (route.kind === 'report') page = <ReportApp code={route.code} match={route.match} token={route.token} />;
else if (route.kind === 'draw') page = <DrawApp code={route.code} />;
else page = <VoteApp code={route.code} match={route.match} />;

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode>{page}</StrictMode>);

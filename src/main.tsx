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
 * Startseite oder Planer. Die Adresse ohne Zusatz (und #start) zeigt immer die Startseite,
 * #planer den Planer – so ist die Startseite jederzeit erreichbar und der Planer bleibt verlinkbar.
 */
function Site() {
  const pick = () => (window.location.hash === PLANNER ? 'app' : 'start');
  const [view, setView] = useState<'app' | 'start'>(pick);
  useEffect(() => {
    const onHash = () => setView(pick());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  if (view === 'app') return <App />;
  return (
    <Landing
      returning={knowsPlanner()}
      onOpen={() => {
        window.location.hash = PLANNER;
        window.scrollTo({ top: 0 });
      }}
    />
  );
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

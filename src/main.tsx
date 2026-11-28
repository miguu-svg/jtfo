import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LiveApp } from './live/LiveView';
import { liveCodeFromLocation } from './live/sync';
import './styles.css';

document.documentElement.lang = 'de';

// Mit ?live=CODE geöffnet (QR-Code gescannt): nur die Handy-Ansicht mit dem aktuellen Stand.
const liveCode = liveCodeFromLocation();

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode>{liveCode ? <LiveApp code={liveCode} /> : <App />}</StrictMode>);

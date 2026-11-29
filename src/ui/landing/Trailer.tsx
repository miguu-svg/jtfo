/**
 * Der Trailer: ein kurzes Video ohne Ton aus echten Bildschirmen der App.
 * Er spielt stumm in Schleife, solange er zu sehen ist. Auf dem Handy, im Datensparmodus und bei
 * „Bewegung reduzieren“ steht zuerst nur das Standbild mit Abspielknopf da; geladen wird dann erst beim Antippen.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Icon } from '../kit';
import { reducedMotion } from './motion';

const BASE = import.meta.env.BASE_URL;
const SRC = {
  webm: `${BASE}trailer/spielstand-trailer.webm`,
  mp4: `${BASE}trailer/spielstand-trailer.mp4`,
  poster: `${BASE}trailer/spielstand-trailer.jpg`,
};

/** Was im Video zu sehen und zu lesen ist: für Screenreader und für alle, die es nicht abspielen. */
export const TRAILER_SCRIPT = [
  'Eine Anzeigetafel springt von 0:0 auf 1:0: Tor auf Feld 1. Sekunden später steht es auf jedem Handy.',
  'Spielstand, der Turnierplaner: Turniere planen, leiten und auswerten. Im Browser, ohne Konto.',
  'Spielort, Felder und Mannschaften eintragen, den Zeitplan rechnet Spielstand selbst. Der Plan passt: 16 Spiele, Anpfiff 10:10.',
  'Jedes Spiel hat sein Feld. Drinnen oder draußen siehst du jederzeit, wer wo spielt.',
  'Auf dem Handy springt der Stand von 1:1 auf 2:1. Helfer melden das Tor direkt vom Feld. Live auf Handy und Beamer: Zuschauer scannen einen QR-Code, ohne App und ohne Anmeldung.',
  'Spielbericht per QR-Code: Schiedsrichter melden Ergebnis, Fairness und die Besten vom Handy.',
  'Siegerehrung vorbereitet: Platzierungen, Protokoll und Urkunden als PDF.',
  'Plane deinen Turniertag. jtfo.vercel.app',
];

export interface TrailerHandle {
  /** Von vorn abspielen (auch wenn der Trailer angehalten war). */
  replay: () => void;
}

/** Spielt der Trailer von selbst? Nicht bei reduzierter Bewegung, Datensparmodus oder schmalem Bildschirm. */
function mayAutoplay(): boolean {
  if (typeof window === 'undefined' || reducedMotion()) return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return false;
  return window.matchMedia('(min-width: 768px)').matches;
}

export const Trailer = forwardRef<TrailerHandle, { id?: string; className?: string }>(function Trailer({ id, className = '' }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  const [auto] = useState(mayAutoplay);
  // Ladet erst, wenn der Trailer von selbst laufen darf oder jemand auf Abspielen drückt.
  const [armed, setArmed] = useState(auto);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  // Wer selbst anhält, dem startet der Trailer beim Scrollen nicht wieder von allein.
  const held = useRef(!auto);
  const visible = useRef(false);
  const want = useRef(false);

  const play = useCallback(() => {
    const v = video.current;
    if (!v) return;
    v.muted = true;
    void v.play().catch(() => setPlaying(false));
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      replay: () => {
        held.current = false;
        const v = video.current;
        if (!armed) {
          want.current = true;
          setArmed(true);
          return;
        }
        if (v) v.currentTime = 0;
        play();
      },
    }),
    [play, armed],
  );

  // Quellen sind gerade dazugekommen: laden und, wenn gewünscht, starten
  useEffect(() => {
    const v = video.current;
    if (!armed || !v) return;
    v.load();
    if (want.current || (!held.current && visible.current)) play();
    want.current = false;
  }, [armed, play]);

  // Nur laufen, solange er im Bild ist
  useEffect(() => {
    const el = video.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        visible.current = e.isIntersecting;
        if (e.isIntersecting && !held.current) play();
        else if (!e.isIntersecting) el.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [play, armed]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (!armed) {
      held.current = false;
      want.current = true;
      setArmed(true);
      return;
    }
    if (v.paused) {
      held.current = false;
      play();
    } else {
      held.current = true;
      v.pause();
    }
  };

  return (
    <figure id={id} className={`lp-trailer ${className}`} data-playing={playing || undefined}>
      <div className="lp-trailer-frame">
        <video
          ref={video}
          className="lp-trailer-video"
          poster={SRC.poster}
          muted
          loop
          playsInline
          preload={armed ? 'auto' : 'none'}
          aria-label="Trailer: So läuft ein Turniertag mit Spielstand, ohne Ton"
          aria-describedby={id ? `${id}-text` : undefined}
          onPlay={() => {
            setPlaying(true);
            setStarted(true);
          }}
          onPause={() => setPlaying(false)}
          onClick={toggle}
        >
          {armed && <source src={SRC.webm} type="video/webm" />}
          {armed && <source src={SRC.mp4} type="video/mp4" />}
        </video>
        {!started && !playing && (
          <button type="button" className="lp-trailer-start" onClick={toggle} aria-label="Trailer abspielen, 42 Sekunden, ohne Ton">
            <span className="lp-trailer-start-icon" aria-hidden="true">
              <Icon name="play" size={30} />
            </span>
            <span className="lp-trailer-start-label">Trailer ansehen</span>
            <span className="lp-trailer-start-meta">42 Sekunden, ohne Ton</span>
          </button>
        )}
        {started && (
          <button type="button" className="lp-trailer-ctl" onClick={toggle} aria-label={playing ? 'Trailer anhalten' : 'Trailer weiter abspielen'} title={playing ? 'Anhalten' : 'Abspielen'}>
            <Icon name={playing ? 'pause' : 'play'} size={18} />
          </button>
        )}
      </div>
      <figcaption className="sr-only" id={id ? `${id}-text` : undefined}>
        {TRAILER_SCRIPT.join(' ')}
      </figcaption>
    </figure>
  );
});

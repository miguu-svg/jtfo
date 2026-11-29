/**
 * Live-Modus für die Turnierleitung: Übertragung starten, QR-Code zeigen, Handy-Ansicht prüfen.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store';
import { Icon, Panel, Select } from '../ui/kit';
import { notify, reducedMotion } from '../ui/uiState';
import { fmtDate } from '../engine/time';
import { saveFile } from '../ui/download';
import { buildQrPoster, qrPosterFileName } from '../pdf/qrPoster';
import { Qr } from './Qr';
import { LiveBoard } from './LiveView';
import { checkLive, endLive, liveHelperLink, liveLink, liveScreenLink, liveVoteLink, pollInbox, renewPin, sendLive, setPublicBase, startLive, useLive } from './liveStore';
import { localScreenUrl } from './sync';
import { applyInbox } from './inbox';
import { applyDrawRequests, cryptoRandom } from '../engine/draw';
import { cardToken, sameToken } from './cardToken';
import { loadSession } from './sync';

const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Überträgt jede Änderung, solange eine Übertragung läuft. Einmal in der App eingehängt. */
export function LiveSync() {
  const { state, dispatch } = useStore();
  const live = useLive();
  const code = live.session?.code;
  const first = useRef(true);

  useEffect(() => {
    checkLive();
  }, []);

  useEffect(() => {
    if (!code) return;
    // direkt nach dem Start hat startLive schon gesendet
    if (first.current) {
      first.current = false;
      if (live.phase === 'sending') return;
    }
    // gebündelt senden: beim schnellen Eintragen nicht jede Ziffer einzeln (der Server drosselt ab 30 Schreibzugriffen je Minute)
    const id = window.setTimeout(() => sendLive(state), 700);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, state.venue, state.tournaments, state.results, state.manual, state.plan, state.running, state.draw, state.notes, state.schedEdits]);

  // Rückkanal: Spielstände von Helfern und Stimmen alle drei Sekunden abholen,
  // während einer offenen Auslosung öfter, damit das Handy sein Los schnell sieht
  const drawing = Object.values(state.draw ?? {}).some((d) => d.status === 'open');
  useEffect(() => {
    if (!code) return;
    const tick = () => {
      if (document.visibilityState === 'hidden' && !navigator.onLine) return;
      void pollInbox((items) => {
        const key = loadSession()?.key;
        // Der Zufall für die Auslosung wird hier gezogen, nicht im Reducer (der bleibt rein)
        const rands = items.filter((i) => i.kind === 'draw').map(() => cryptoRandom());
        dispatch({ type: 'sync', fn: (s) => applyDrawRequests(applyInbox(s, items, key), items, rands) });
        // Spielberichte von der Schiedsrichterkarte kurz melden (nur mit passendem Kartenschlüssel)
        const reports = items.filter((i) => i.kind === 'report' && key && sameToken(i.token, cardToken(key, i.matchId)));
        if (reports.length === 1 && reports[0].kind === 'report') notify(`Spielbericht zu Spiel ${reports[0].matchNr} eingegangen.`, false);
        else if (reports.length > 1) notify(`${reports.length} Spielberichte eingegangen.`, false);
      });
    };
    tick();
    const id = window.setInterval(tick, drawing ? 1500 : 3000);
    return () => window.clearInterval(id);
  }, [code, dispatch, drawing]);

  // Lebenszeichen: Auch ohne Änderung geht der Stand regelmäßig raus. Verliert ein Online-Speicher
  // den Eintrag, ist er so nach spätestens zwei Minuten wieder da.
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    if (!code) return;
    const id = window.setInterval(() => sendLive(latest.current), 120_000);
    return () => window.clearInterval(id);
  }, [code]);

  return null;
}

/** Schwebende Ebene mit Fokusführung: Escape schließt, der Fokus kehrt zum Auslöser zurück. */
function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab') {
        const items = box.current?.querySelectorAll<HTMLElement>('button, [href], input, select, [tabindex]:not([tabindex="-1"])');
        if (!items || !items.length) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === firstEl || document.activeElement === box.current)) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  return createPortal(
    <div className="overlay flex items-center justify-center p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className="relative max-h-full outline-none" style={{ animation: reducedMotion() ? undefined : 'sheet-in var(--dur-3) var(--spring-soft) both' }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="icon-btn absolute right-3 top-3 z-10" aria-label="Schließen" onClick={onClose}>
      <Icon name="x" size={18} />
    </button>
  );
}

/** Der QR-Code groß: für Beamer, Bildschirm am Eingang oder zum Abfotografieren. */
export function QrSheet({ link, title, sub, hint = 'Mit der Handy-Kamera scannen und Ergebnisse live verfolgen.', onClose }: { link: string; title: string; sub: string; hint?: string; onClose: () => void }) {
  return (
    <Sheet label={`QR-Code: ${title}`} onClose={onClose}>
      <div className="panel flex w-[min(92vw,34rem)] flex-col items-center gap-4 p-6 text-center sm:p-8">
        <CloseButton onClose={onClose} />
        <div>
          <h3 className="display text-[2.2rem]">{title}</h3>
          <p className="text-ink-2">{sub}</p>
        </div>
        <Qr value={link} size="min(72vw, 54vh, 22rem)" label={`QR-Code: ${link}`} />
        <p className="text-[1.0625rem] font-semibold">{hint}</p>
        <p className="num break-all text-sm text-ink-2">{link}</p>
      </div>
    </Sheet>
  );
}

/** So sieht es auf dem Handy aus: dieselbe Ansicht, gespeist aus dem aktuellen Stand. */
function PreviewSheet({ onClose }: { onClose: () => void }) {
  const { state } = useStore();
  return (
    <Sheet label="Vorschau der Handy-Ansicht" onClose={onClose}>
      <div className="relative">
        <CloseButton onClose={onClose} />
        <div className="scroll-x overflow-y-auto" style={{ width: 'min(92vw, 390px)', height: 'min(88vh, 780px)', borderRadius: 38, background: 'var(--bg)', border: '10px solid var(--strong)', boxShadow: 'var(--e3)' }} tabIndex={0} role="region" aria-label="Handy-Ansicht, scrollbar">
          <LiveBoard state={state} mode="preview" embedded />
        </div>
      </div>
    </Sheet>
  );
}

/** Öffnet die Anzeige für Beamer oder Fernseher in einem eigenen Fenster, das sich auf den zweiten Bildschirm ziehen lässt. */
export function openLocalScreen() {
  const w = window.open(localScreenUrl(), 'jtfo-vollbild', 'popup,width=1280,height=720');
  if (!w) notify('Der Browser hat das Fenster blockiert. Erlaube Pop-ups für diese Seite und versuche es noch einmal.', false);
}

/** Schaltfläche, die eine Adresse kopiert und das kurz bestätigt. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      style={{ minHeight: 44 }}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          window.setTimeout(() => setDone(false), 2200);
        } catch {
          notify(`Kopieren nicht möglich. Die Adresse lautet: ${text}`, false);
        }
      }}
    >
      <Icon name={done ? 'check' : 'file'} size={16} />
      <span aria-live="polite">{done ? 'Kopiert' : label}</span>
    </button>
  );
}

/** Was außer der Handy-Ansicht über die Übertragung läuft: Vollbild, Helfer am Feld, Abstimmung. */
function LiveExtras({ onQr }: { onQr: (q: { link: string; title: string; sub: string; hint: string }) => void }) {
  const { state } = useStore();
  const live = useLive();
  const pin = live.session?.pin ?? '';
  const votes = state.votes?.length ?? 0;
  const tile = 'inset flex min-w-0 flex-col gap-2 p-4';
  return (
    <div className="hairline mt-6 grid gap-3 pt-5 lg:grid-cols-3">
      <section className={tile} aria-labelledby="live-x-screen">
        <h4 id="live-x-screen" className="flex items-center gap-2 font-semibold">
          <Icon name="monitor" size={18} />
          Vollbild für Beamer oder Fernseher
        </h4>
        <p className="text-sm text-ink-2">Spielstände, Spieltag, Tabellen und Hinweise groß für alle am Spielort. Auf diesem Rechner als eigenes Fenster für den zweiten Bildschirm, auf einem anderen Gerät über den Link.</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44 }} onClick={openLocalScreen}>
            Hier öffnen
          </button>
          <CopyButton text={liveScreenLink()} label="Link kopieren" />
        </div>
      </section>

      <section className={tile} aria-labelledby="live-x-helper">
        <h4 id="live-x-helper" className="flex items-center gap-2 font-semibold">
          <Icon name="users" size={18} />
          Helfer am Feld
        </h4>
        <p className="text-sm text-ink-2">Helferinnen und Helfer melden Zwischen- und Endstände ihres Feldes vom Handy. Sie brauchen den Link und diese PIN:</p>
        <p className="display num text-[2rem] leading-none tracking-[0.12em]" aria-label={`Helfer-PIN ${pin.split('').join(' ')}`}>
          {pin.slice(0, 3)} {pin.slice(3)}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44 }} onClick={() => onQr({ link: liveHelperLink(), title: 'Spielstände melden', sub: `Helfer-PIN: ${pin.slice(0, 3)} ${pin.slice(3)}`, hint: 'Scannen, PIN eingeben, Feld wählen.' })}>
            QR-Code
          </button>
          <CopyButton text={liveHelperLink()} label="Link kopieren" />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ minHeight: 44 }}
            onClick={() => {
              renewPin(state);
              notify('Neue Helfer-PIN vergeben. Die alte gilt nicht mehr.', false);
            }}
          >
            Neue PIN
          </button>
        </div>
      </section>

      <section className={tile} aria-labelledby="live-x-vote">
        <h4 id="live-x-vote" className="flex items-center gap-2 font-semibold">
          <Icon name="trophy" size={18} />
          Abstimmung
        </h4>
        <p className="text-sm text-ink-2">Wer den QR-Code scannt, stimmt für die beste Spielerin oder den besten Spieler und den besten Torwart: Mannschaft wählen, Rückennummer eintragen.</p>
        <p className="text-sm font-semibold" role="status">
          {votes === 0 ? 'Noch keine Stimme eingegangen.' : `${votes} ${votes === 1 ? 'Stimme' : 'Stimmen'} eingegangen. Die Auszählung steht weiter unten.`}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44 }} onClick={() => onQr({ link: liveVoteLink(), title: 'Abstimmung', sub: 'Beste Spielerin, bester Spieler, bester Torwart', hint: 'Scannen, Mannschaft und Rückennummer wählen.' })}>
            QR-Code
          </button>
          <CopyButton text={liveVoteLink()} label="Link kopieren" />
        </div>
      </section>
    </div>
  );
}

export function LivePanel() {
  const { state } = useStore();
  const live = useLive();
  const [sheet, setSheet] = useState<'qr' | 'preview' | null>(null);
  const [extraQr, setExtraQr] = useState<{ link: string; title: string; sub: string; hint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);
  const link = liveLink();
  const on = !!live.session;

  useEffect(() => {
    if (live.available === null) checkLive();
  }, [live.available]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      linkRef.current?.select();
    }
  };

  const start = async () => {
    setBusy(true);
    await startLive(state);
    setBusy(false);
    notify('Live geschaltet. Der QR-Code führt zum aktuellen Stand.', false);
  };
  const stop = async () => {
    setBusy(true);
    await endLive();
    setBusy(false);
    notify('Übertragung beendet. Alle QR-Codes dieser Übertragung führen jetzt ins Leere, auch gedruckte.', false);
  };

  // Aushang mit großem QR-Code: zum Ausdrucken und Aufhängen am Spielort
  const poster = async () => {
    try {
      const out = await saveFile(qrPosterFileName(state.venue), await buildQrPoster(state.venue, link));
      notify(out === 'saved' ? 'Aushang gespeichert.' : out === 'declined' ? 'Speichern abgebrochen.' : 'Diese Ansicht kann keine Dateien speichern.', false);
    } catch (e) {
      notify(`Der Aushang konnte nicht erzeugt werden: ${(e as Error).message}`, false);
    }
  };

  const previewButton = (
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSheet('preview')}>
      <Icon name="focus" size={16} />
      Handy-Ansicht ansehen
    </button>
  );
  // Das Vollbild auf diesem Rechner braucht keine Übertragung: Es liest den Stand direkt aus dem Browser.
  const screenButton = (
    <button type="button" className="btn btn-ghost btn-sm" onClick={openLocalScreen}>
      <Icon name="monitor" size={16} />
      Vollbild öffnen
    </button>
  );

  return (
    <Panel
      id="live"
      i={1}
      title={
        <span className="flex items-center gap-3">
          Live: Handy, Bildschirm, Helfer
          {on && (
            <span className="chip chip-check" role="status">
              läuft
            </span>
          )}
        </span>
      }
      action={
        on ? null : (
          <span className="flex flex-wrap gap-2">
            {screenButton}
            {previewButton}
          </span>
        )
      }
    >
      {live.available === null ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Live-Server wird gesucht …">
          <div className="skeleton h-5 w-2/3 rounded-[8px]" />
          <div className="skeleton h-11 w-48 rounded-[14px]" />
        </div>
      ) : !live.available ? (
        <div>
          <p className="max-w-[64ch] text-ink-2">
            Zuschauerinnen, Zuschauer und Mannschaften scannen einen QR-Code und sehen Ergebnisse, Tabellen und die nächsten Spiele auf dem eigenen Handy. Dafür muss der Planer über einen Live-Server laufen: online (zum Beispiel auf Vercel) oder mit dem mitgelieferten Server im WLAN vor Ort. In dieser Ansicht ist keiner erreichbar; die Vorschau zeigt, wie es aussehen wird.
          </p>
          <details className="inset mt-4 px-4 py-3">
            <summary className="flex min-h-11 items-center justify-between gap-3 font-semibold">
              So richtest du den Live-Modus ein
              <Icon name="down" size={18} className="chev shrink-0 text-ink-3" />
            </summary>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-ink-2">
              <li>
                Auf dem Laptop der Turnierleitung im Projektordner einmal <code className="kbd">npm run build</code> und dann <code className="kbd">npm run live</code> ausführen.
              </li>
              <li>Der Server nennt die Adresse im WLAN. Öffne sie am Laptop statt dieser Seite; dein Plan liegt im Browser und muss dort neu geladen oder eingegeben werden.</li>
              <li>Schalte hier „Live“ ein. Handys im selben WLAN oder Hotspot scannen den QR-Code.</li>
            </ol>
            <p className="mt-2 text-sm text-ink-3">Für den Betrieb über das Internet braucht der Server eine feste Adresse, zum Beispiel auf einem Server des Vereins oder der Schule.</p>
          </details>
        </div>
      ) : !on ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <p className="min-w-0 max-w-[58ch] flex-[1_1_18rem] text-ink-2">Zuschauerinnen, Zuschauer und Mannschaften scannen einen QR-Code und sehen Ergebnisse, Tabellen und die nächsten Spiele auf dem eigenen Handy. Jede Änderung hier ist dort nach wenigen Sekunden zu sehen.</p>
          <button type="button" className="btn btn-primary" disabled={busy || state.tournaments.length === 0} onClick={start}>
            <Icon name="spark" size={18} />
            {busy ? 'Wird gestartet …' : 'Live schalten'}
          </button>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <button type="button" className="justify-self-center rounded-[18px] p-1.5 sm:justify-self-start" style={{ background: '#ffffff', boxShadow: 'var(--e2)' }} onClick={() => setSheet('qr')} aria-label="QR-Code groß zeigen">
            <Qr value={link} size={176} label="QR-Code zum Live-Stand" />
          </button>
          <div className="min-w-0">
            <p className="text-ink-2">
              {state.venue.title || 'Turnier'}, {fmtDate(state.venue.date, false)}. Wer den Code scannt, sieht den Stand ohne Anmeldung.
            </p>
            <div className="mt-3 flex gap-2">
              <div className="ctl min-w-0 flex-1">
                <input ref={linkRef} id="live-link" name="live-link" className="input num" readOnly value={link} aria-label="Adresse der Handy-Ansicht" onFocus={(e) => e.target.select()} />
              </div>
              <button type="button" className="btn btn-ghost" onClick={copy}>
                <Icon name={copied ? 'check' : 'file'} size={18} />
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
            </div>
            {live.urls.length > 1 && (
              <Select id="live-base" label="Adresse im WLAN" className="mt-3" value={live.publicBase} options={live.urls.map((u) => ({ value: u, label: u.replace(/^https?:\/\//, '').replace(/\/$/, '') }))} onChange={setPublicBase} hint="Der Laptop ist in mehreren Netzen. Wähle das Netz, in dem auch die Handys sind." />
            )}
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" role="status" style={{ color: live.phase === 'error' ? 'var(--bad)' : 'var(--ink-2)' }}>
              <Icon name={live.phase === 'error' ? 'error' : live.phase === 'sending' ? 'clock' : 'check'} size={16} />
              {live.phase === 'error' ? `${live.error ?? 'Der Stand konnte nicht übertragen werden.'} Die App versucht es gleich noch einmal.` : live.lastPush ? `Zuletzt übertragen um ${stamp(live.lastPush)} Uhr. Übertragen werden Titel, Spielort, Mannschaften, Spielplan, Ergebnisse und Hinweise.` : 'Stand wird übertragen …'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn btn-strong btn-sm" onClick={() => setSheet('qr')}>
                QR-Code groß zeigen
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={poster}>
                <Icon name="print" size={16} />
                Aushang als PDF
              </button>
              {previewButton}
              {live.phase === 'error' && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => sendLive(state)}>
                  <Icon name="reset" size={16} />
                  Erneut senden
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={stop}>
                Live beenden
              </button>
            </div>
          </div>
        </div>
      )}

      {on && <LiveExtras onQr={setExtraQr} />}
      {on && (
        <p className="mt-3 text-sm text-ink-3">Die QR-Codes auf Aushang und Schiedsrichterkarten gelten, bis du „Live beenden“ wählst. Spielstände von Helfern und Stimmen kommen an, solange diese Seite geöffnet und online ist.</p>
      )}

      {extraQr && on && <QrSheet link={extraQr.link} title={extraQr.title} sub={extraQr.sub} hint={extraQr.hint} onClose={() => setExtraQr(null)} />}
      {sheet === 'qr' && on && <QrSheet link={link} title={state.venue.title || 'Turnier live'} sub={`${fmtDate(state.venue.date)}${state.venue.hall ? `, ${state.venue.hall}` : ''}`} onClose={() => setSheet(null)} />}
      {sheet === 'preview' && <PreviewSheet onClose={() => setSheet(null)} />}
    </Panel>
  );
}

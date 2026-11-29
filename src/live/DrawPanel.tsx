/**
 * Auslosung per Handy, Seite der Turnierleitung (Schritt 2): öffnen, QR-Code zeigen, zuschauen, wie
 * sich die Staffeln füllen, Rest zulosen, Ziehung zurücknehmen, beenden. Der Zufall wird hier gezogen
 * und als fertiger Stand in den Speicher gegeben; so bleibt alles mit „Rückgängig“ umkehrbar.
 */
import { useEffect, useState } from 'react';
import type { DrawState, TournamentPlan } from '../engine/types';
import { cryptoRandom, deviceLabel, drawGroupLetter, drawGroupName, drawRest, freeSlots, groupCapacity, groupMembers, isComplete, newDraw, undoLastPick, undrawn, withDraw } from '../engine/draw';
import { useStore } from '../state/store';
import { Icon, Panel } from '../ui/kit';
import { notify } from '../ui/uiState';
import { Qr } from './Qr';
import { CopyButton, QrSheet, openLocalScreen } from './LivePanel';
import { checkLive, liveDrawLink, startLive, useLive } from './liveStore';
import { groupTone } from './DrawView';
import './draw.css';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Zwei Klicks für Folgenreiches: erst fragen, dann tun (mit Rückgängig danach). */
function ConfirmButton({ label, question, onConfirm }: { label: string; question: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 6000);
    return () => window.clearTimeout(id);
  }, [armed]);
  if (!armed) {
    return (
      <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={() => setArmed(true)}>
        <Icon name="reset" size={16} />
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2" role="group" aria-label={question}>
      <span className="text-sm font-semibold">{question}</span>
      <button
        type="button"
        className="btn btn-sm"
        style={{ minHeight: 44, background: 'var(--bad)', color: '#fff' }}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        autoFocus
      >
        Ja, {label.toLowerCase()}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={() => setArmed(false)}>
        Abbrechen
      </button>
    </span>
  );
}

/** Eine Staffel mit allen Plätzen; die letzte Ziehung ist hervorgehoben. */
function GroupColumn({ d, g }: { d: DrawState; g: number }) {
  const members = groupMembers(d)[g];
  const cap = groupCapacity(d.teams.length, d.groups)[g];
  const last = d.picks[d.picks.length - 1];
  return (
    <section className="dr-group" style={groupTone(g)} aria-labelledby={`drp-${g}`}>
      <h4 id={`drp-${g}`} className="dr-group-h">
        <span className="dr-chip display" aria-hidden="true">
          {drawGroupLetter(g)}
        </span>
        <span className="display">{drawGroupName(g)}</span>
        <span className="ml-auto text-sm font-normal text-ink-2">
          {members.length} von {cap}
        </span>
      </h4>
      <ol className="mt-2 flex flex-col gap-1.5">
        {Array.from({ length: cap }, (_, k) => {
          const team = members[k];
          if (team === undefined) {
            return (
              <li key={`f${k}`} className="dr-slot dr-slot-free">
                Platz frei
              </li>
            );
          }
          const p = d.picks.find((x) => x.team === team);
          return (
            <li key={`t${team}`} className="dr-slot" data-fresh={(last && last.team === team) || undefined}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold" style={{ overflowWrap: 'anywhere' }}>
                  {d.teams[team]}
                </span>
                {p && (
                  <span className="block text-xs text-ink-3">
                    {deviceLabel(p)}, {clock(p.at)} Uhr
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function DrawPanel({ tp }: { tp: TournamentPlan }) {
  const { state, dispatch } = useStore();
  const live = useLive();
  const [busy, setBusy] = useState(false);
  const [bigQr, setBigQr] = useState(false);
  const t = tp.cfg;
  const d = state.draw?.[t.id] ?? null;
  const twoGroups = tp.structure.groups.length > 1;

  useEffect(() => {
    if (live.available === null) checkLive();
  }, [live.available]);

  if (!twoGroups && !d) return null;

  const set = (next: DrawState | null, label: string, note?: string) => {
    dispatch({ type: 'draw', tId: t.id, next, label });
    if (note) notify(note);
  };
  const hasResults = Object.keys(state.results).some((k) => k.startsWith(`${t.id}:`) && state.results[k].some((v) => v !== null && v !== undefined));
  const link = liveDrawLink();

  const open = async () => {
    if (busy) return;
    const next = newDraw(t.teams, Date.now(), Math.max(2, tp.structure.groups.length));
    if (!live.session) {
      setBusy(true);
      // Live-Modus mit der Auslosung im Stand starten: Die Handys sehen sie sofort
      await startLive(withDraw(state, t.id, next));
      setBusy(false);
    }
    set(next, 'Auslosung geöffnet', 'Auslosung geöffnet. Die Mannschaften können jetzt am Handy ziehen.');
  };

  /* ---------------------------------------------------------------- noch keine Auslosung */
  if (!d) {
    const noServer = live.available === false && !live.session;
    return (
      <Panel i={3} title="Auslosung per Handy">
        <p className="text-ink-2">
          Die Mannschaften losen ihre Staffel selbst aus. Eine Staffel ist eine Gruppe der Vorrunde. Die Verantwortlichen scannen einen QR-Code, wählen ihre Mannschaft und drücken einmal auf „Los ziehen“. Das Los verteilt gleichmäßig auf {listGroups(tp.structure.groups.length)}. Das Vollbild am Spielort zeigt die Auslosung live.
        </p>
        {hasResults ? (
          <p className="inset mt-4 flex gap-2.5 px-3.5 py-3 text-sm font-medium">
            <span className="mt-px shrink-0" style={{ color: 'var(--warn)' }}>
              <Icon name="alert" size={18} />
            </span>
            Für dieses Turnier sind schon Ergebnisse eingetragen. Eine Auslosung würde die Staffeln neu zusammenstellen; sie ist deshalb gesperrt.
          </p>
        ) : noServer ? (
          <p className="inset mt-4 flex gap-2.5 px-3.5 py-3 text-sm font-medium">
            <span className="mt-px shrink-0 text-ink-3">
              <Icon name="info" size={18} />
            </span>
            Die Auslosung per Handy braucht den Live-Modus. Hier ist aber kein Live-Server erreichbar. Öffne den Planer über seine Internetadresse, dann klappt es.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary" onClick={open} aria-disabled={busy || live.available === null || undefined}>
              <Icon name="shuffle" size={18} />
              {busy ? 'Live-Modus startet …' : live.session ? 'Auslosung öffnen' : 'Live schalten und Auslosung öffnen'}
            </button>
            {!live.session && <span className="text-sm text-ink-3">Startet die Übertragung für Handys und Vollbild.</span>}
          </div>
        )}
      </Panel>
    );
  }

  const complete = isComplete(d);
  const rest = undrawn(d);
  const free = freeSlots(d);
  const mismatch = d.teams.length !== t.teams.length;
  const isOpen = d.status === 'open';
  const progress = d.teams.length ? d.picks.length / d.teams.length : 0;

  return (
    <Panel
      i={3}
      title="Auslosung per Handy"
      action={
        <span className="dr-state" data-open={isOpen || undefined} role="status">
          <span className="dr-state-dot" aria-hidden="true" />
          {isOpen ? (complete ? 'Fertig gelost' : 'Offen für Handys') : 'Beendet'}
        </span>
      }
    >
      {isOpen && !complete && (
        <div className="dr-share">
          {link ? (
            <button type="button" className="dr-share-qr" onClick={() => setBigQr(true)} aria-label="QR-Code groß zeigen">
              <Qr value={link} size={132} label={`QR-Code zur Auslosung: ${link}`} />
            </button>
          ) : (
            <div className="dr-share-qr skeleton" style={{ width: 132, height: 132 }} aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Zum Ziehen: diesen Code scannen.</p>
            <p className="num mt-1 break-all text-sm text-ink-2">{link || 'Live-Modus startet …'}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {link && <CopyButton text={link} label="Link kopieren" />}
              {link && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={() => setBigQr(true)}>
                  <Icon name="grid" size={16} />
                  QR-Code groß
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={openLocalScreen}>
                <Icon name="monitor" size={16} />
                Auf dem Beamer zeigen
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={isOpen && !complete ? 'mt-5' : ''}>
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="font-semibold">
            {d.picks.length} von {d.teams.length} Mannschaften gezogen
          </span>
          {!complete && <span className="text-ink-3">{free.map((f, g) => `${drawGroupLetter(g)}: ${f} frei`).join(' · ')}</span>}
        </div>
        <div className="dr-progress mt-2" aria-hidden="true">
          <i style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>

      {mismatch && (
        <p className="inset mt-4 flex gap-2.5 px-3.5 py-3 text-sm font-medium">
          <span className="mt-px shrink-0" style={{ color: 'var(--warn)' }}>
            <Icon name="alert" size={18} />
          </span>
          Die Zahl der Mannschaften hat sich seit dem Öffnen geändert. Die Auslosung wirkt so nicht auf den Spielplan; setze sie zurück oder entferne sie und öffne sie neu.
        </p>
      )}

      {complete && !mismatch && (
        <p className="inset mt-4 flex gap-2.5 px-3.5 py-3 text-sm font-medium">
          <span className="mt-px shrink-0" style={{ color: 'var(--ok)' }}>
            <Icon name="check" size={18} strokeWidth={2.6} />
          </span>
          Alle haben gezogen. Die Mannschaftsliste steht jetzt in der gelosten Reihenfolge; Spielplan, Live-Stand und Dokumente verwenden diese Staffeln.
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: d.groups }, (_, g) => (
          <GroupColumn key={g} d={d} g={g} />
        ))}
      </div>

      {rest.length > 0 && (
        <div className="mt-4">
          <p className="field-label mb-2">Noch im Lostopf</p>
          <ul className="flex flex-wrap gap-1.5">
            {rest.map((i) => (
              <li key={i} className="dr-pot-chip">
                {d.teams[i]}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="hairline mt-5 flex flex-wrap items-center gap-2 pt-4">
        {isOpen ? (
          <>
            {complete ? (
              <button type="button" className="btn btn-primary btn-sm" style={{ minHeight: 44 }} onClick={() => set({ ...d, status: 'closed' }, 'Auslosung beendet', 'Auslosung beendet. Das Vollbild zeigt wieder den Spielbetrieb.')}>
                <Icon name="check" size={16} strokeWidth={2.6} />
                Auslosung beenden
              </button>
            ) : (
              <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44 }} onClick={() => set(drawRest(d, cryptoRandom, Date.now()), 'Rest zugelost', rest.length === 1 ? 'Die letzte Mannschaft ist zugelost.' : `${rest.length} Mannschaften zugelost.`)}>
                <Icon name="shuffle" size={16} />
                {rest.length === 1 ? 'Letzte Mannschaft zulosen' : `Rest zulosen (${rest.length})`}
              </button>
            )}
            {d.picks.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={() => set(undoLastPick(d), 'Ziehung zurückgenommen', `Los für ${d.teams[d.picks[d.picks.length - 1].team]} zurückgenommen. Die Mannschaft kann noch einmal ziehen.`)}>
                <Icon name="undo" size={16} />
                Letzte Ziehung zurücknehmen
              </button>
            )}
            {d.picks.length > 0 && <ConfirmButton label="Zurücksetzen" question="Alle Ziehungen löschen?" onConfirm={() => set({ ...d, picks: [] }, 'Auslosung zurückgesetzt', 'Alle Ziehungen gelöscht. Die Auslosung beginnt von vorn.')} />}
            {!complete && (
              <button type="button" className="btn btn-ghost btn-sm ml-auto" style={{ minHeight: 44 }} onClick={() => set({ ...d, status: 'closed' }, 'Auslosung beendet', 'Auslosung geschlossen. Handys können nicht mehr ziehen.')}>
                Schließen
              </button>
            )}
          </>
        ) : (
          <>
            {!complete && (
              <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44 }} onClick={() => set({ ...d, status: 'open' }, 'Auslosung wieder geöffnet', 'Auslosung wieder geöffnet.')}>
                Wieder öffnen
              </button>
            )}
            <ConfirmButton label="Entfernen" question={complete ? 'Auslosung entfernen? Die Staffeln bleiben.' : 'Auslosung entfernen?'} onConfirm={() => set(null, 'Auslosung entfernt', complete ? 'Auslosung entfernt. Die geloste Reihenfolge bleibt.' : 'Auslosung entfernt.')} />
          </>
        )}
      </div>

      {bigQr && link && <QrSheet link={link} title="Auslosung" sub={`${tp.label}: Staffeln per Handy ziehen`} hint="Scannen, Mannschaft wählen, Los ziehen." onClose={() => setBigQr(false)} />}
    </Panel>
  );
}

function listGroups(n: number): string {
  const names = Array.from({ length: Math.max(2, n) }, (_, g) => drawGroupLetter(g));
  return `Staffel ${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}

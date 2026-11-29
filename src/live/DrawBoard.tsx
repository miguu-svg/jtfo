/**
 * Auslosungstafel für das Vollbild: Solange eine Auslosung offen ist, füllen sich die Staffeln live.
 * Die zuletzt gezogene Mannschaft leuchtet kurz auf; unten steht, wer noch im Lostopf ist, daneben
 * der QR-Code zur Auslosung (wenn die Adresse für Handys erreichbar ist).
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { AppState } from '../engine/types';
import { activeDraw, drawGroupLetter, drawGroupName, groupCapacity, groupMembers, isComplete, undrawn } from '../engine/draw';
import { planTournaments } from '../engine/plan';
import { fmtDate } from '../engine/time';
import { BrandMark } from '../ui/kit';
import { Qr } from './Qr';
import { groupTone } from './DrawView';
import { drawUrl, loadSession } from './sync';
import './draw.css';

const pad = (n: number) => String(n).padStart(2, '0');
const isLocalHost = (base: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(base);

/** Adresse der Auslosung für den QR-Code: über den Live-Code (Fernbedienung) oder die Sitzung dieses Browsers. */
function linkFor(code: string | null): string {
  if (code) return drawUrl({ base: `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}`, code });
  const s = loadSession();
  if (!s || isLocalHost(s.base)) return '';
  return drawUrl(s);
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="tv-clock display num" aria-label={`Uhrzeit ${pad(now.getHours())}:${pad(now.getMinutes())}`}>
      {pad(now.getHours())}
      <span className="tv-colon">:</span>
      {pad(now.getMinutes())}
    </span>
  );
}

/** Offene Auslosung? Dann zeigt das Vollbild die Tafel statt des Spielbetriebs. */
export const showsDraw = (state: AppState): boolean => activeDraw(state) !== null;

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

/** F oder Doppelklick: Vollbild an und aus (wie auf der Anzeige des Spielbetriebs). */
function toggleFs() {
  try {
    const doc = document as FsDoc;
    if (document.fullscreenElement ?? doc.webkitFullscreenElement) {
      if (document.exitFullscreen) void document.exitFullscreen();
      else doc.webkitExitFullscreen?.();
    } else {
      const el = document.documentElement as FsEl;
      if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
      else el.webkitRequestFullscreen?.();
    }
  } catch {
    /* Vollbild nicht erlaubt: die Tafel läuft auch im Fenster */
  }
}

export function DrawBoard({ state, code }: { state: AppState; code: string | null }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) toggleFs();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const active = activeDraw(state);
  const tp = useMemo(() => (active ? (planTournaments(state).find((p) => p.cfg.id === active.tId) ?? null) : null), [state, active]);
  const link = useMemo(() => linkFor(code), [code]);
  if (!active || !tp) return null;
  const d = active.draw;
  const members = groupMembers(d);
  const cap = groupCapacity(d.teams.length, d.groups);
  const last = d.picks[d.picks.length - 1] ?? null;
  const rest = undrawn(d);
  const complete = isComplete(d);
  const sub = [tp.label, fmtDate(state.venue.date), state.venue.hall].filter(Boolean).join(' · ');

  return (
    <div className="tv dr-tv" role="main" aria-label="Auslosung der Staffeln" onDoubleClick={toggleFs}>
      <div className="tv-bg" aria-hidden="true" />
      <header className="tv-head">
        <span className="tv-lanes" aria-hidden="true">
          <BrandMark size={64} className="tv-mark" />
        </span>
        <div className="tv-title">
          <h1 className="display">Auslosung der Staffeln</h1>
          <p>{sub}</p>
        </div>
        <span className="tv-badge">
          <span className="display num">
            {d.picks.length} / {d.teams.length}
          </span>
          gezogen
        </span>
        <Clock />
      </header>

      <div className="dr-tv-body">
        <div className="dr-tv-groups" style={{ '--cols': d.groups } as CSSProperties}>
          {Array.from({ length: d.groups }, (_, g) => (
            <section key={g} className="dr-tv-group" style={groupTone(g)} aria-label={drawGroupName(g)}>
              <h2 className="dr-tv-group-h">
                <span className="dr-tv-letter display">{drawGroupLetter(g)}</span>
                <span className="display">{drawGroupName(g)}</span>
              </h2>
              <ol className="dr-tv-slots" style={{ '--rows': Math.max(...cap) } as CSSProperties}>
                {Array.from({ length: cap[g] }, (_, k) => {
                  const team = members[g][k];
                  if (team === undefined) return <li key={`f${k}`} className="dr-tv-slot dr-tv-free" />;
                  const fresh = last !== null && last.team === team;
                  return (
                    <li key={`t${team}`} className="dr-tv-slot" data-fresh={fresh || undefined}>
                      <span className="dr-tv-name">{d.teams[team]}</span>
                      {fresh && <span className="dr-tv-new">gerade gezogen</span>}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>

        <footer className="dr-tv-foot">
          <div className="min-w-0 flex-1">
            {complete ? (
              <p className="dr-tv-done display">Alle Mannschaften sind gezogen. Die Staffeln stehen fest.</p>
            ) : (
              <>
                <p className="dr-tv-pot-h">Noch im Lostopf</p>
                <ul className="dr-tv-pot">
                  {rest.map((t) => (
                    <li key={t}>{d.teams[t]}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
          {link && !complete && (
            <div className="dr-tv-qr">
              <Qr value={link} size="100%" label={`QR-Code zur Auslosung: ${link}`} />
              <p>Scannen, Mannschaft wählen, Los ziehen</p>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

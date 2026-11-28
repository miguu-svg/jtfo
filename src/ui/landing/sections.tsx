/** Die Abschnitte der Scroll-Erzählung. Jeder blendet beim Hineinscrollen ein und oben wieder aus. */
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BROCHURE, SPORTS, SPORT_ORDER, playTimeLabel, pointsLabel, resolveRules } from '../../engine/rules';
import { fmtDur, fmtTime } from '../../engine/time';
import { shortTeam } from '../../engine/view';
import { resultText, teamName } from '../../engine/plan';
import { Bib, Icon } from '../kit';
import { Court, CourtGlyph } from '../Courts';
import { Qr } from '../../live/Qr';
import { KineticTitle, reducedMotion, useScrollProgress } from './motion';
import { MiniTimeline, PaperFan, Phone, RankTable } from './parts';
import { basket, basketSteps, conflict, volley } from './sample';

const at = (a: number, d?: number): CSSProperties => ({ '--a': a, ...(d ? { '--d': d } : {}) }) as CSSProperties;

function Copy({ kicker, title, id, children }: { kicker: string; title: string; id: string; children: ReactNode }) {
  return (
    <div className="lp-copy">
      <p className="lp-kicker">{kicker}</p>
      <KineticTitle id={id} text={title} className="lp-title" />
      <div className="lp-lede">{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- Halle und Tag (angeheftet) */

export function HallSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pin' });
  const v = volley();
  const venue = v.state.venue;
  return (
    <section ref={ref} className="lp-pin lp-hall" aria-labelledby="lp-hall-title">
      <div className="lp-stick">
        <div className="lp-wrap lp-grid">
          <Copy kicker="Schritt 1" id="lp-hall-title" title={'Eine Halle.\nBis zu vier Turniere.'}>
            <p>
              Lege Felder, Hallenzeit und Puffer fest und stelle bis zu vier Turniere dazu. <span className="lp-more">Die Spielfelder der sechs Sportarten sind maßstäblich hinterlegt.</span>
            </p>
          </Copy>
          <div className="panel lp-card lp-hall-card">
            <div className="lp-hall-floor" aria-hidden="true">
              {Array.from({ length: venue.courts }, (_, c) => (
                <div key={c}>
                  <Court sport="volleyball" classId="U16" stroke={1.2} />
                  <span>{venue.courtNames[c]}</span>
                </div>
              ))}
            </div>
            <ul className="lp-hall-list">
              {v.plans.map((tp, i) => {
                const w = v.schedule.windows[tp.cfg.id];
                return (
                  <li key={tp.cfg.id} className="lpk lp-slot" style={at(0.08 + i * 0.17, 0.1)}>
                    <Bib index={tp.index} size={30} label={`Turnier ${i + 1}`} />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate">{tp.label}</b>
                      <span className="block truncate text-sm text-ink-2">
                        {tp.cfg.teams.length} Mannschaften, {tp.structure.matches.length} Spiele
                        {w && (
                          <span className="num sm:hidden">
                            , {fmtTime(w.start)} bis {fmtTime(w.end)}
                          </span>
                        )}
                      </span>
                    </span>
                    {w && (
                      <span className="num hidden shrink-0 text-sm font-semibold text-ink-2 sm:block">
                        {fmtTime(w.start)} bis {fmtTime(w.end)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="lp-hall-day lpk" style={at(0.76, 0.1)}>
              <Icon name="clock" size={18} />
              <span>
                Halle von {venue.start} bis {venue.end} Uhr, erstes Spiel {fmtTime(v.schedule.firstStart)}, letzter Abpfiff {fmtTime(v.schedule.endOfPlay)}.
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Regeln */

export function RulesSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pass' });
  const sports = useMemo(
    () =>
      SPORT_ORDER.map((id) => {
        const mod = SPORTS[id];
        const rules = resolveRules(id, mod.classes[0]?.id ?? '');
        const open = Object.values(mod.meta).filter((m) => m && m.source === 'pruefbar').length;
        return { id, mod, time: playTimeLabel(rules), points: pointsLabel(rules), open };
      }),
    [],
  );
  return (
    <section ref={ref} className="lp-section lp-fade" aria-labelledby="lp-rules-title">
      <div className="lp-wrap">
        <Copy kicker="Schritt 2" id="lp-rules-title" title={'Die Regeln stehen\nschon drin.'}>
          <p>
            Spielzeiten, Punkte und die Reihenfolge bei Gleichstand kommen aus der {BROCHURE.short}. Was die Broschüre offen lässt, ist als <span className="chip chip-check align-middle">vor Ort prüfen</span> markiert und lässt sich je Turnier anpassen.
          </p>
        </Copy>
        <ul className="lp-sports">
          {sports.map((s, i) => (
            <li key={s.id} className="panel lp-sport lpk lpk-drop" style={at(0.16 + i * 0.03, 0.1)}>
              <span className="lp-sport-icon" aria-hidden="true">
                <CourtGlyph sport={s.id} size={30} />
              </span>
              <h3 className="panel-h">{s.mod.name}</h3>
              <dl>
                <div>
                  <dt>Spielzeit</dt>
                  <dd>{s.time}</dd>
                </div>
                <div>
                  <dt>Punkte</dt>
                  <dd>{s.points}</dd>
                </div>
              </dl>
              <p className="lp-sport-foot">
                <span className="chip chip-src">Broschüre {s.mod.section}</span>
                {s.open > 0 && <span className="chip chip-check">{s.open === 1 ? '1 Wert' : `${s.open} Werte`} vor Ort prüfen</span>}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Smart-Check (angeheftet) */

export function CheckSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pin' });
  const c = conflict();
  const to = c.before.schedule.endOfPlay;
  const wait = (s: typeof c.before) => s.schedule.teamStats.reduce((m, t) => Math.max(m, t.maxWait), 0);
  return (
    <section ref={ref} className="lp-pin lp-check" aria-labelledby="lp-check-title">
      <div className="lp-stick">
        <div className="lp-wrap lp-grid">
          <Copy kicker="Schritt 3" id="lp-check-title" title={'Passt der Tag?\nDer Smart-Check rechnet.'}>
            <p>
              Wird der Tag zu lang, rechnet der Planer Auswege durch und zeigt, was jeder bringt. <span className="lp-more">Er legt alle Spiele auf die Felder, hält Mindestpausen ein und verhindert Doppelbelegungen.</span>
            </p>
          </Copy>
          <div className="panel lp-card lp-check-card">
            <div className="lps-swap lps-verdicts">
              <div className="lpk lpk-out" style={at(0.56, 0.06)}>
                <div className="lps-verdict is-bad lpk lpk-pop" style={at(0.04, 0.06)}>
                  <Icon name="alert" size={20} />
                  {c.before.schedule.overrun} min zu lang
                </div>
              </div>
              <div className="lps-verdict is-ok lpk lpk-pop" style={at(0.59, 0.06)}>
                <Icon name="check" size={20} strokeWidth={3} />
                Der Plan passt
              </div>
            </div>
            <div className="lps-swap lp-check-facts">
              <p className="lpk lpk-out" style={at(0.56, 0.06)}>
                {c.before.rows.length} Spiele auf {c.before.state.venue.courts === 1 ? 'einem Feld' : `${c.before.state.venue.courts} Feldern`}: letzter Abpfiff <b className="num">{fmtTime(c.before.schedule.endOfPlay)}</b>, erlaubt ist <b className="num">{fmtTime(c.before.schedule.latestEnd)}</b>.
              </p>
              <p className="lpk" style={at(0.59, 0.06)}>
                {c.after.rows.length} Spiele, letzter Abpfiff <b className="num">{fmtTime(c.after.schedule.endOfPlay)}</b>. Die Siegerehrung beginnt pünktlich.
              </p>
            </div>
            <div className="lps-swap lp-check-plan">
              <div className="lpk lpk-out" style={at(0.56, 0.08)}>
                <MiniTimeline sample={c.before} to={to} label={`Zeitplan mit Konflikt: letzter Abpfiff ${fmtTime(c.before.schedule.endOfPlay)}, zulässig ist ${fmtTime(c.before.schedule.latestEnd)}.`} />
              </div>
              <div className="lpk lpk-fade" style={at(0.57, 0.08)}>
                <MiniTimeline sample={c.after} to={to} label={`Zeitplan nach dem Vorschlag: letzter Abpfiff ${fmtTime(c.after.schedule.endOfPlay)}.`} />
              </div>
            </div>
            {c.suggestion && (
              <div className="lp-tip lpk lpk-drop" style={at(0.26, 0.1)}>
                <span className="lp-tip-icon" aria-hidden="true">
                  <Icon name="spark" size={20} />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">Vorschlag: {c.suggestion.title}</p>
                  <p className="mt-0.5 text-sm text-ink-2">{c.suggestion.detail}</p>
                  <p className="num mt-1.5 text-sm font-semibold">{c.suggestion.effect}</p>
                </div>
              </div>
            )}
            <p className="lp-check-foot lpk" style={at(0.72, 0.08)}>
              Längste Wartezeit einer Mannschaft: {fmtDur(wait(c.after))}. Jeder Vorschlag lässt sich mit einem Klick übernehmen und wieder zurücknehmen.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Ergebnisse (angeheftet) */

export function ResultsSection() {
  const ref = useRef<HTMLElement>(null);
  const steps = basketSteps();
  const last = steps.length - 1;
  const [k, setK] = useState(() => (reducedMotion() ? last : 0));
  const kRef = useRef(k);
  useScrollProgress(ref, {
    mode: 'pin',
    onProgress: (p) => {
      const next = Math.max(0, Math.min(last, Math.round(((p - 0.06) / 0.8) * last)));
      if (next !== kRef.current) {
        kRef.current = next;
        setK(next);
      }
    },
  });
  const s = steps[k];
  const tp = s.plans[0];
  const recent = s.rows.slice(Math.max(0, k - 2), k).reverse();
  const places = s.resolved[0].places.filter((p) => p.t >= 0 && p.p <= 3);
  const done = k === last;
  return (
    <section ref={ref} className="lp-pin lp-results" aria-labelledby="lp-results-title">
      <div className="lp-stick">
        <div className="lp-wrap lp-grid">
          <Copy kicker="Schritt 4" id="lp-results-title" title={'Ergebnis rein.\nTabelle steht.'}>
            <p>
              Mit jedem Ergebnis rechnen Tabellen, Finalpaarungen und Endplatzierung neu, nach den Wertungskriterien der Broschüre in ihrer Reihenfolge. <span className="lp-more">Derselbe Rechenkern steckt im ausfüllbaren PDF.</span>
            </p>
          </Copy>
          <div className="panel lp-card lp-results-card">
            <div className="lp-results-bar" aria-hidden="true">
              <span style={{ transform: `scaleX(${k / last})` }} />
            </div>
            <p className="num text-sm font-semibold text-ink-2" aria-live="off">
              {k} von {last} Spielen gewertet
            </p>
            <div className="lp-results-tables">
              {tp.structure.groups.map((_, g) => (
                <RankTable key={g} sample={s} tIndex={0} group={g} title={tp.structure.groups.length > 1 ? `${tp.short}, ${tp.structure.groupNames[g]}` : tp.label} />
              ))}
            </div>
            <div className="lp-results-foot">
              {done && places.length >= 3 ? (
                <p className="lp-podium" key="podium">
                  <Icon name="trophy" size={20} />
                  <span>
                    {places
                      .sort((a, b) => a.p - b.p)
                      .map((p) => `${p.p}. ${shortTeam(teamName(tp, p.t))}`)
                      .join('  ·  ')}
                  </span>
                </p>
              ) : recent.length ? (
                <ul className="lp-recent">
                  {recent.map((r, i) => (
                    <li key={r.m.id} className={i === 0 ? 'is-new' : ''}>
                      <span className="num text-ink-2">{fmtTime(r.item.start)}</span>
                      <span className="min-w-0 truncate">
                        {shortTeam(r.pair.a)} – {shortTeam(r.pair.b)}
                      </span>
                      <b className="display num">{resultText(r.tp, r.m, s.state.results[r.m.id]).split(' (')[0]}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-2">Noch kein Spiel gewertet. Scrolle weiter, dann laufen die Ergebnisse ein.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Live für alle */

export function LiveSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pass' });
  const steps = basketSteps();
  const s = steps[Math.min(5, steps.length - 1)];
  const run = s.rows[5] ?? s.rows[0];
  return (
    <section ref={ref} className="lp-section lp-fade" aria-labelledby="lp-live-title">
      <div className="lp-wrap">
        <Copy kicker="Am Turniertag" id="lp-live-title" title={'Live für alle\nin der Halle.'}>
          <p>Schalte in Schritt 4 den Live-Modus ein. Ein Code verbindet Handys, den großen Bildschirm und die Helferinnen und Helfer an den Feldern mit deinem Plan.</p>
        </Copy>
        <ul className="lp-live">
          <li className="panel lp-live-card lpk lpk-drop" style={at(0.14, 0.1)}>
            <div className="lp-live-art lp-live-qr" aria-hidden="true">
              <Qr value="https://example.org/?live=BE1SP1" size={112} label="" />
              <Phone sample={s} count={3} />
            </div>
            <h3 className="panel-h">QR-Code fürs Handy</h3>
            <p>Zuschauer und Mannschaften scannen den Aushang und sehen laufende Spiele, Ergebnisse und Tabellen. Ohne Anmeldung, ohne App.</p>
          </li>
          <li className="panel lp-live-card lpk lpk-drop" style={at(0.18, 0.1)}>
            <div className="lp-live-art lp-live-screen" aria-hidden="true">
              <span className="lp-screen-top">
                <i />
                {run.courtLabel} · läuft
              </span>
              <span className="lp-screen-row">
                <span>{shortTeam(run.pair.a)}</span>
                <b className="display num">18</b>
              </span>
              <span className="lp-screen-row">
                <span>{shortTeam(run.pair.b)}</span>
                <b className="display num">15</b>
              </span>
            </div>
            <h3 className="panel-h">Vollbild für Beamer und Fernseher</h3>
            <p>Spielstände, Spieltag und Tabellen groß und aus der Entfernung lesbar. Auf dem zweiten Bildschirm am Laptop oder auf einem eigenen Gerät.</p>
          </li>
          <li className="panel lp-live-card lpk lpk-drop" style={at(0.22, 0.1)}>
            <div className="lp-live-art lp-live-helper" aria-hidden="true">
              <span className="lp-pin-dots">
                <i />
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="lp-helper-score">
                <b>–</b>
                <span className="display num">18</span>
                <b>+</b>
              </span>
            </div>
            <h3 className="panel-h">Spielstände direkt vom Feld</h3>
            <p>Helferinnen und Helfer öffnen einen Link, geben die PIN ein und melden Zwischenstand und Endstand ihres Feldes. Das Ergebnis landet in deinem Plan.</p>
          </li>
          <li className="panel lp-live-card lpk lpk-drop" style={at(0.26, 0.1)}>
            <div className="lp-live-art lp-live-vote" aria-hidden="true">
              <span className="lp-vote-row">
                <Icon name="trophy" size={18} />
                Beste Spielerin, bester Spieler
              </span>
              <span className="lp-vote-pick">
                <span>{shortTeam(run.pair.a)}</span>
                <b className="display num">Nr. 7</b>
              </span>
            </div>
            <h3 className="panel-h">Abstimmung per QR-Code</h3>
            <p>Auf jeder Schiedsrichterkarte steht ein Code: Schule und Rückennummer wählen, fertig. Bei Handball und Fußball zusätzlich für das Tor.</p>
          </li>
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Druck */

const DOCS: [string, string][] = [
  ['Spielplan auf einer A4-Seite', 'Alle Spiele des Tages auf einem Blatt, hoch oder quer.'],
  ['Schiedsrichterkarten', 'Je Spiel eine Karte mit Paarung, Ergebnisfeldern und Abstimm-Code.'],
  ['Kabinenschilder mit Schullogo', 'Ein Schild je Mannschaft; Logos lädst du einmal hoch.'],
  ['Abschlussprotokoll', 'Endplatzierung, Tabellen, alle Ergebnisse und Unterschriften.'],
  ['Ausfüllbares PDF', 'Ergebnisse im PDF eintragen, Tabellen und Finalrunde rechnen dort mit.'],
];

export function PrintSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pass' });
  return (
    <section ref={ref} className="lp-section lp-fade lp-print" aria-labelledby="lp-print-title">
      <div className="lp-wrap lp-grid">
        <div>
          <Copy kicker="Für das Klemmbrett" id="lp-print-title" title={'Alles, was auf\nPapier muss.'}>
            <p>Die PDFs entstehen auf deinem Gerät, in Schwarzweiß gut lesbar und auf A4 eingepasst.</p>
          </Copy>
          <ul className="lp-docs">
            {DOCS.map(([t, d], i) => (
              <li key={t} className="lpk lpk-drop" style={at(0.2 + i * 0.03, 0.08)}>
                <Icon name="file" size={20} />
                <span>
                  <b>{t}</b>
                  {d}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="lp-print-art lpk lpk-fan" style={at(0.18, 0.22)}>
          <PaperFan sample={basket()} />
        </div>
      </div>
    </section>
  );
}

/** Die Abschnitte der Scroll-Erzählung. Jeder blendet beim Hineinscrollen ein und oben wieder aus. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SPORT_ORDER, playTimeLabel, pointsLabel, resolveRules, sportsOf } from '../../engine/rules';
import { fmtDur, fmtTime } from '../../engine/time';
import { shortTeam } from '../../engine/view';
import { resultText, teamName } from '../../engine/plan';
import { Icon } from '../kit';
import { Court, CourtGlyph } from '../Courts';
import { Qr } from '../../live/Qr';
import { FlipScore } from '../../live/ticker';
import { KineticTitle, reducedMotion, useScrollProgress } from './motion';
import { MiniTimeline, PaperFan, Phone, RankTable, Shirt } from './parts';
import { basket, basketSteps, conflict, volley } from './sample';

const at = (a: number, d?: number): CSSProperties => ({ '--a': a, ...(d ? { '--d': d } : {}) }) as CSSProperties;

function Copy({ kicker, title, id, children }: { kicker?: string; title: string; id: string; children: ReactNode }) {
  return (
    <div className="lp-copy">
      {kicker && <p className="lp-kicker">{kicker}</p>}
      <KineticTitle id={id} text={title} className="lp-title" />
      <div className="lp-lede">{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- Spielort und Tag (angeheftet) */

export function HallSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pin' });
  const v = volley();
  const venue = v.state.venue;
  return (
    <section ref={ref} className="lp-pin lp-hall" aria-labelledby="lp-hall-title">
      <div className="lp-stick">
        <div className="lp-wrap lp-grid">
          <Copy kicker="Schritt 1" id="lp-hall-title" title={'Ein Spielort.\nBis zu vier Turniere.'}>
            <p>
              Trag ein, wann gespielt wird und wie viele Felder du hast, in der Halle oder draußen. Dann stellst du bis zu vier Turniere dazu. <span className="lp-more">Die Spielfelder aller sechs Sportarten sind maßstäblich gezeichnet.</span>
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
                    <Shirt index={tp.index} size={30} label={`Turnier ${i + 1}`} />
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
                Spielort frei von {venue.start} bis {venue.end} Uhr. Erstes Spiel {fmtTime(v.schedule.firstStart)}, letzter Abpfiff {fmtTime(v.schedule.endOfPlay)}.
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
        const mod = sportsOf()[id];
        const rules = resolveRules(id, mod.classes[0]?.id ?? '');
        return { id, mod, time: playTimeLabel(rules), points: pointsLabel(rules), crit: rules.params.tiebreakers.length };
      }),
    [],
  );
  return (
    <section ref={ref} className="lp-section lp-fade" aria-labelledby="lp-rules-title">
      <div className="lp-wrap">
        <Copy kicker="Schritt 2" id="lp-rules-title" title={'Deine Regeln.\nFür jede Sportart.'}>
          <p>Spielzeit, Punkte und was bei Gleichstand zählt, stellst du je Turnier ein. Dazu wählst du den Modus: jeder gegen jeden oder Gruppen mit Finalrunde. Vorlagen bringen fertige Werte mit, zum Beispiel für „Jugend trainiert für Olympia (Brandenburg 2026/27)“.</p>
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
                <div>
                  <dt>Gleichstand</dt>
                  <dd>{s.crit} Kriterien nacheinander</dd>
                </div>
              </dl>
              <p className="lp-sport-foot">
                <span className="chip chip-src">
                  <Icon name="reset" size={12} />
                  alles einstellbar
                </span>
              </p>
            </li>
          ))}
        </ul>
        <p className="lp-note">Gezeigt sind die Werte der allgemeinen Vorlage.</p>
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
          <Copy kicker="Schritt 3" id="lp-check-title" title={'Passt der Tag?\nDer Smart-Check prüft.'}>
            <p>
              Spielstand legt alle Spiele auf die Felder. Wird der Tag zu lang, schlägt der Smart-Check Lösungen vor und zeigt, was jede bringt. <span className="lp-more">Keine Mannschaft spielt doppelt, und jede bekommt ihre Pause.</span>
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
              Längste Wartezeit einer Mannschaft: {fmtDur(wait(c.after))}. Jeden Vorschlag übernimmst du mit einem Klick und nimmst ihn genauso schnell zurück.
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
          <Copy kicker="Schritt 5" id="lp-results-title" title={'Ergebnis rein.\nTabelle steht.'}>
            <p>
              Mit jedem Ergebnis rechnen Tabellen, Finalpaarungen und Platzierungen neu. Du trägst selbst ein, oder die Ergebnisse kommen direkt vom Feld. <span className="lp-more">Das ausfüllbare PDF rechnet genauso.</span>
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

/** Kleiner Live-Ticker: Solange er zu sehen ist, fällt alle paar Sekunden ein Korb. */
function TickerDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const { after, row, ti, g, base } = useMemo(() => {
    const steps = basketSteps();
    // ein Gruppenspiel, dessen Ergebnis die Tabelle umstellt
    for (let k = 1; k < steps.length; k++) {
      const r = steps[k].rows[k - 1];
      const t = r.tp.index;
      for (let gi = 0; gi < steps[k].resolved[t].tables.length; gi++) {
        const now = steps[k].resolved[t].tables[gi].map((x) => x.t).join();
        const was = steps[k - 1].resolved[t].tables[gi].map((x) => x.t).join();
        if (now !== was && steps[k - 1].resolved[t].tables[gi].some((x) => x.sp > 0) && r.m.phase !== 'ko') return { after: steps[k], row: r, ti: t, g: gi, base: steps[k - 1] };
      }
    }
    const k = 1;
    return { after: steps[k], row: steps[k].rows[0], ti: steps[k].rows[0].tp.index, g: 0, base: steps[0] };
  }, []);
  const raw = after.state.results[row.m.id] ?? [];
  const aWins = Number(raw[0] ?? 0) > Number(raw[1] ?? 0);
  const lo = Math.min(Number(raw[0] ?? 0), Number(raw[1] ?? 0));
  // Ablauf: gleichauf, Korb, Ausgleich, Korb – die Tabelle steht immer zum Stand passend
  const frames = useMemo(
    () => [
      { a: lo - 2, b: lo - 2, lead: false },
      { a: aWins ? lo : lo - 2, b: aWins ? lo - 2 : lo, lead: true },
      { a: lo, b: lo, lead: false },
      { a: aWins ? lo + 2 : lo, b: aWins ? lo : lo + 2, lead: true },
    ],
    [aWins, lo],
  );
  const [i, setI] = useState(() => (reducedMotion() ? frames.length - 1 : 0));
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      window.clearInterval(timer);
      if (e.isIntersecting) timer = window.setInterval(() => setI((x) => (x + 1) % frames.length), 2400);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [frames.length]);
  const f = frames[i];
  const tp = after.plans[ti];
  const table = (f.lead ? after : base).resolved[ti].tables[g];
  const order = new Map(table.map((r, pos) => [r.t, pos]));
  const teams = [...table].sort((x, y) => x.t - y.t);
  const scored = i > 0 && (frames[i].a !== frames[i - 1].a || frames[i].b !== frames[i - 1].b);
  return (
    <div ref={ref} className="lp-ticker" aria-hidden="true">
      <div className={`lps-tick ${scored ? 'is-hit' : ''}`} key={scored ? `h${i}` : 'h'}>
        <div className="lps-tick-head">
          <span className="lps-tick-dot" />
          Läuft · {row.courtLabel}
          {scored && <span className="lps-tick-badge">Korb</span>}
        </div>
        <div className="lps-tick-pair">
          <span>{shortTeam(row.pair.a)}</span>
          <b className="display num">
            <FlipScore text={`${Math.max(0, f.a)}:${Math.max(0, f.b)}`} />
          </b>
          <span>{shortTeam(row.pair.b)}</span>
        </div>
      </div>
      <div className="lps-ltab" style={{ '--rows': teams.length } as CSSProperties}>
        <div className="lps-ltab-head">
          <b>Live-Tabelle</b>
          <span>{tp.structure.groups.length > 1 ? tp.structure.groupNames[g] : tp.short}</span>
        </div>
        <div className="lps-ltab-rows">
          {teams.map((r) => (
            <div key={r.t} className="lps-ltab-row" style={{ '--pos': order.get(r.t) ?? 0 } as CSSProperties}>
              <span className="display">{(order.get(r.t) ?? 0) + 1}</span>
              <span className="lps-ltab-name">{shortTeam(teamName(tp, r.t))}</span>
              <b className="display num">{r.pts}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LiveSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pass' });
  const steps = basketSteps();
  const s = steps[Math.min(5, steps.length - 1)];
  const run = s.rows[5] ?? s.rows[0];
  return (
    <section ref={ref} className="lp-section lp-fade" aria-labelledby="lp-live-title">
      <div className="lp-wrap">
        <Copy id="lp-live-title" title={'Live für alle\nam Spielfeldrand.'}>
          <p>Schalte am Turniertag den Live-Modus ein. Ein QR-Code verbindet Handys, den großen Bildschirm und die Helfer an den Feldern mit deinem Plan.</p>
        </Copy>
        <ul className="lp-live">
          <li className="panel lp-live-card lp-live-wide lpk lpk-drop" style={at(0.12, 0.1)}>
            <div className="lp-live-art lp-live-ticker">
              <TickerDemo />
            </div>
            <div>
              <h3 className="panel-h">Live-Ticker</h3>
              <p>Fällt ein Tor oder Korb, springt die Ziffer um und das Spiel leuchtet kurz auf. Die Tabelle zählt laufende Spiele mit und sortiert sich neu, auf dem Handy wie auf dem großen Bildschirm.</p>
            </div>
          </li>
          <li className="panel lp-live-card lpk lpk-drop" style={at(0.14, 0.1)}>
            <div className="lp-live-art lp-live-qr" aria-hidden="true">
              <Qr value="https://example.org/?live=BE1SP1" size={112} label="" />
              <Phone sample={s} count={3} />
            </div>
            <h3 className="panel-h">QR-Code fürs Handy</h3>
            <p>Zuschauer und Mannschaften scannen den Aushang und sehen laufende Spiele, Ergebnisse und Tabellen. Ohne Anmeldung und ohne App. „Meine Mannschaft“ zeigt nur die eigenen Spiele.</p>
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
            <p>Links je Feld das laufende Spiel mit großem Stand, rechts im Wechsel Tabellen, Finalrunde, Spieltag und letzte Ergebnisse. Läuft als zweiter Bildschirm am Laptop, auch ohne Internet, oder auf einem eigenen Gerät.</p>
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
            <p>Helfer öffnen einen Link, geben die PIN ein und melden Zwischen- und Endstände ihres Feldes. Sie sehen sofort, ob die Meldung angekommen ist. Das Ergebnis landet in deinem Plan.</p>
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
            <h3 className="panel-h">Spielbericht per QR-Code</h3>
            <p>Nach dem Spiel scannt die Schiedsrichterin den Code auf ihrer Karte. Sie meldet Ergebnis, Fairness und die Besten, in Sportarten mit Tor auch Torhüterin oder Torwart. Alles landet in deinem Plan.</p>
          </li>
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Druck */

const DOCS: [string, string][] = [
  ['Spielplan', 'Alle Spiele auf einer A4-Seite, mit Kästchen für die Ergebnisse.'],
  ['Klemmbrett', 'Spielplan, Kreuztabelle zum Ausrechnen, Logo des Veranstalters und QR-Code zur Live-Ansicht auf einem Blatt.'],
  ['Schiedsrichterkarten', 'Vier Karten je Blatt: Ergebnis, Fairness, die Besten und der QR-Code für den Spielbericht.'],
  ['Feldkarten und Kabinenschilder', 'Große Schilder „Feld 1“, „Feld 2“ für die Felder und je Mannschaft ein Kabinenschild, auf Wunsch mit Logo.'],
  ['Turnierverlauf und Urkunden', 'Ergebnisse, Tabellen, Auszeichnungen und Fair-Play-Wertung im Protokoll, dazu Urkunden für jede Platzierung.'],
];

export function PrintSection() {
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref, { mode: 'pass' });
  return (
    <section ref={ref} className="lp-section lp-fade lp-print" aria-labelledby="lp-print-title">
      <div className="lp-wrap lp-grid">
        <div>
          <Copy kicker="Schritt 4" id="lp-print-title" title={'Alles, was auf\nPapier muss.'}>
            <p>Alle Unterlagen entstehen als PDF auf deinem Gerät. Sie passen auf A4 und sind auch in Schwarzweiß gut lesbar.</p>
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

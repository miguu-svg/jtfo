/**
 * Der Erklärfilm: sechs kurze Szenen, in Code gebaut statt als Videodatei.
 * Eine rAF-Schleife schreibt den Fortschritt der laufenden Szene als --s (0 bis 1) ins DOM;
 * alles Weitere rechnet CSS daraus (nur transform und opacity). React erfährt nur den Kapitelwechsel.
 * Bei „Bewegung reduzieren" läuft nichts von selbst: Jedes Kapitel steht als fertiges Standbild da.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { fmtTime } from '../../engine/time';
import { shortTeam } from '../../engine/view';
import { teamName } from '../../engine/plan';
import { Icon } from '../kit';
import { Court } from '../Courts';
import { Qr } from '../../live/Qr';
import { clamp01, easeOut, reducedMotion } from './motion';
import { MiniTimeline, PaperFan, Shirt } from './parts';
import { FlipScore, hitWord } from '../../live/ticker';
import { basket, basketSteps, conflict } from './sample';

interface SceneDef {
  id: string;
  title: string;
  caption: string;
  dur: number;
}

const SCENES: SceneDef[] = [
  { id: 'halle', title: 'Halle und Tag', caption: 'Halle, Felder und Zeitrahmen anlegen, dann die Turniere dazustellen.', dur: 4.8 },
  { id: 'plan', title: 'Zeitplan', caption: 'Der Planer verteilt alle Spiele auf die Felder und achtet auf Pausen.', dur: 5 },
  { id: 'check', title: 'Smart-Check', caption: 'Passt der Tag nicht, rechnet er Auswege samt Wirkung vor.', dur: 5.8 },
  { id: 'tabelle', title: 'Ergebnisse', caption: 'Ergebnis eintragen, Tabelle und Finalrunde rechnen sofort mit.', dur: 5.2 },
  { id: 'live', title: 'Live-Ticker', caption: 'Korb gefallen: Die Ziffer klappt um, die Tabelle sortiert sich neu – auf jedem Handy, das den QR-Code gescannt hat.', dur: 6 },
  { id: 'druck', title: 'Druck', caption: 'Spielplan auf einer A4-Seite, Schiedsrichterkarten mit Abstimm-Code, Kabinenschilder mit Logo, Abschlussprotokoll.', dur: 4.8 },
];
const STARTS = SCENES.map((_, i) => SCENES.slice(0, i).reduce((s, x) => s + x.dur, 0));
const TOTAL = STARTS[STARTS.length - 1] + SCENES[SCENES.length - 1].dur;

/** Startmarke eines Elements innerhalb der Szene: ab --a blendet es über die Dauer --d ein. */
const at = (a: number, d?: number): CSSProperties => ({ '--a': a, ...(d ? { '--d': d } : {}) }) as CSSProperties;

type Painter = (s: number) => void;

/* ------------------------------------------------------------------ */
/* Szenen                                                              */
/* ------------------------------------------------------------------ */

function SceneHall() {
  const b = basket();
  const v = b.state.venue;
  return (
    <div className="lps lps-hall">
      <div className="lps-floor">
        {[0, 1].map((c) => (
          <div key={c} className="lpk lpk-pop lps-court" style={at(0.04 + c * 0.14, 0.16)}>
            <Court sport="basketball" classId="U14" stroke={1.2} />
            <span>{v.courtNames[c]}</span>
          </div>
        ))}
      </div>
      <ul className="lps-teams">
        {b.plans.map((tp, i) => (
          <li key={tp.cfg.id} className="lpk lpk-drop" style={at(0.4 + i * 0.14, 0.14)}>
            <Shirt index={tp.index} size={26} label={tp.label} />
            <span>
              <b>{tp.label}</b>
              <i>{tp.cfg.teams.length} Mannschaften</i>
            </span>
          </li>
        ))}
      </ul>
      <div className="lps-day lpk" style={at(0.72, 0.14)}>
        <span>
          <b>{v.start}</b> Aufbau
        </span>
        <span className="lps-day-play lpk" style={at(0.8, 0.12)}>
          <b>{fmtTime(b.schedule.firstStart)}</b> erstes Spiel
        </span>
        <span>
          <b>{v.end}</b> Hallenende
        </span>
      </div>
    </div>
  );
}

function ScenePlan() {
  const b = basket();
  return (
    <div className="lps lps-plan">
      <p className="lps-kicker lpk" style={at(0.02)}>
        {b.rows.length} Spiele, {b.state.venue.courts} Felder
      </p>
      <MiniTimeline sample={b} stagger={[0.08, 0.66]} label="Zeitplan: Die Spiele beider Turniere wechseln sich auf zwei Feldern ab." />
      <div className="lps-verdict is-ok lpk lpk-pop" style={at(0.8, 0.12)}>
        <Icon name="check" size={18} strokeWidth={3} />
        Letzter Abpfiff {fmtTime(b.schedule.endOfPlay)}
      </div>
    </div>
  );
}

function SceneCheck() {
  const c = conflict();
  const to = c.before.schedule.endOfPlay;
  return (
    <div className="lps lps-check">
      <div className="lps-swap">
        <div className="lpk lpk-out" style={at(0.52, 0.12)}>
          <MiniTimeline sample={c.before} to={to} label="Zeitplan mit Konflikt: Die letzten Spiele liegen hinter dem zulässigen Ende." />
        </div>
        <div className="lpk lpk-fade" style={at(0.56, 0.14)}>
          <MiniTimeline sample={c.after} to={to} label="Zeitplan nach dem Vorschlag: Alle Spiele liegen im Zeitfenster." />
        </div>
      </div>
      <div className="lps-swap lps-verdicts">
        <div className="lpk lpk-out" style={at(0.5, 0.1)}>
          <div className="lps-verdict is-bad lpk lpk-pop" style={at(0.1, 0.1)}>
            <Icon name="alert" size={18} />
            {c.before.schedule.overrun} min zu lang
          </div>
        </div>
        <div className="lps-verdict is-ok lpk lpk-pop" style={at(0.66, 0.1)}>
          <Icon name="check" size={18} strokeWidth={3} />
          Der Plan passt
        </div>
      </div>
      {c.suggestion && (
        <div className="lps-tip lpk lpk-drop" style={at(0.26, 0.14)}>
          <Icon name="spark" size={18} />
          <span>
            <b>Vorschlag</b>
            {c.suggestion.effect}
          </span>
        </div>
      )}
    </div>
  );
}

/** Der n-te Schritt (ab 0), bei dem ein Ergebnis die Reihenfolge einer Staffel ändert. */
function useTurningPoint(nth = 0) {
  return useMemo(() => {
    const steps = basketSteps();
    let seen = 0;
    for (let k = 1; k < steps.length; k++) {
      const row = steps[k].rows[k - 1];
      const ti = row.tp.index;
      const tables = steps[k].resolved[ti].tables;
      for (let g = 0; g < tables.length; g++) {
        const now = tables[g].map((r) => r.t);
        const was = steps[k - 1].resolved[ti].tables[g].map((r) => r.t);
        if (now.join() !== was.join() && steps[k - 1].resolved[ti].tables[g].some((r) => r.sp > 0)) {
          if (seen === nth) return { before: steps[k - 1], after: steps[k], row, ti, g, k };
          seen++;
        }
      }
    }
    const k = Math.min(1, steps.length - 1);
    return { before: steps[0], after: steps[k], row: steps[k].rows[0], ti: steps[k].rows[0].tp.index, g: 0, k };
  }, [nth]);
}

function SceneTable({ register }: { register: (p: Painter) => void }) {
  const { before, after, row, ti, g } = useTurningPoint();
  const a = useRef<HTMLSpanElement>(null);
  const b = useRef<HTMLSpanElement>(null);
  const raw = after.state.results[row.m.id] ?? [];
  const fa = Number(raw[0] ?? 0);
  const fb = Number(raw[1] ?? 0);
  useEffect(() => {
    register((s) => {
      const k = easeOut(clamp01((s - 0.12) / 0.34));
      if (a.current) a.current.textContent = String(Math.round(fa * k));
      if (b.current) b.current.textContent = String(Math.round(fb * k));
    });
  }, [register, fa, fb]);
  const tp = after.plans[ti];
  const was = before.resolved[ti].tables[g];
  const now = after.resolved[ti].tables[g];
  return (
    <div className="lps lps-table">
      <div className="lps-match lpk lpk-pop" style={at(0.02, 0.1)}>
        <span className="lps-match-meta">
          Spiel {row.nr}, {fmtTime(row.item.start)}, {row.courtLabel}
        </span>
        <span className="lps-match-team">{shortTeam(row.pair.a)}</span>
        <span className="lps-score display num">
          <span ref={a}>{fa}</span>
          <i>:</i>
          <span ref={b}>{fb}</span>
        </span>
        <span className="lps-match-team">{shortTeam(row.pair.b)}</span>
      </div>
      <div className="lps-rank">
        <div className="lps-rank-head">
          <b>{tp.structure.groups.length > 1 ? tp.structure.groupNames[g] : 'Tabelle'}</b>
          <span>Punkte</span>
        </div>
        <div className="lps-rank-rows lpk" style={{ ...at(0.58, 0.2), '--rows': now.length } as CSSProperties}>
          {now.map((_, pos) => (
            <span key={`n${pos}`} className="lps-rank-num display" style={{ '--y1': pos } as CSSProperties}>
              {pos + 1}
            </span>
          ))}
          {now.map((r, pos) => {
            const old = was.findIndex((x) => x.t === r.t);
            const prev = was[old];
            return (
              <div key={r.t} className="lps-rank-row" style={{ '--y0': old, '--y1': pos } as CSSProperties}>
                <span className="lps-rank-name">{shortTeam(teamName(tp, r.t))}</span>
                <span className="lps-rank-pts display num">
                  <i className="was">{prev ? prev.pts : 0}</i>
                  <i className="now">{r.pts}</i>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Live-Ticker: Ein Korb fällt, die Ziffer klappt um (FlipScore aus dem echten Ticker),
 * das Spiel leuchtet auf und die Live-Tabelle sortiert sich neu.
 */
function SceneLive({ register }: { register: (p: Painter) => void }) {
  const { before, after, row, ti, g } = useTurningPoint(1);
  const [hit, setHit] = useState(false);
  const hitRef = useRef(false);
  useEffect(() => {
    register((s) => {
      const on = s >= 0.42;
      if (on !== hitRef.current) {
        hitRef.current = on;
        setHit(on);
      }
    });
  }, [register]);
  const raw = after.state.results[row.m.id] ?? [];
  const fa = Number(raw[0] ?? 0);
  const fb = Number(raw[1] ?? 0);
  const aWins = fa > fb;
  const lo = Math.min(fa, fb);
  const pts = row.tp.cfg.sport === 'basketball' ? 2 : 1;
  // vor dem Treffer gleichauf, danach führt die spätere Siegerin knapp
  const text = hit ? (aWins ? `${lo + pts}:${lo}` : `${lo}:${lo + pts}`) : `${lo}:${lo}`;
  const tp = after.plans[ti];
  const table = (hit ? after : before).resolved[ti].tables[g];
  const order = new Map(table.map((r, pos) => [r.t, pos]));
  const teams = [...table].sort((x, y) => x.t - y.t);
  return (
    <div className="lps lps-live">
      <div className="lps-qr lpk lpk-pop" style={at(0.02, 0.12)}>
        <Qr value="https://example.org/?live=BE1SP1" size="100%" label="Beispiel für einen QR-Code" />
        <span>Scannen, fertig</span>
      </div>
      <div className={`lps-tick lpk lpk-slide ${hit ? 'is-hit' : ''}`} style={at(0.1, 0.14)}>
        <div className="lps-tick-head">
          <span className="lps-tick-dot" />
          Läuft · {row.courtLabel}
          {hit && <span className="lps-tick-badge">{hitWord(row.tp.cfg.sport)}</span>}
        </div>
        <div className="lps-tick-pair">
          <span>{shortTeam(row.pair.a)}</span>
          <b className="display num">
            <FlipScore text={text} />
          </b>
          <span>{shortTeam(row.pair.b)}</span>
        </div>
      </div>
      <div className="lps-ltab lpk lpk-drop" style={{ ...at(0.18, 0.14), '--rows': teams.length } as CSSProperties}>
        <div className="lps-ltab-head">
          <b>Live-Tabelle</b>
          <span>{tp.structure.groups.length > 1 ? tp.structure.groupNames[g] : tp.short}</span>
        </div>
        <div className="lps-ltab-rows">
          {teams.map((r) => {
            const pos = order.get(r.t) ?? 0;
            return (
              <div key={r.t} className="lps-ltab-row" style={{ '--pos': pos } as CSSProperties}>
                <span className="display">{pos + 1}</span>
                <span className="lps-ltab-name">{shortTeam(teamName(tp, r.t))}</span>
                <b className="display num">{r.pts}</b>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ScenePrint() {
  return (
    <div className="lps lps-print">
      <div className="lpk lpk-fan" style={at(0.06, 0.6)}>
        <PaperFan sample={basket()} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bühne und Steuerung                                                 */
/* ------------------------------------------------------------------ */

export interface FilmHandle {
  replay: () => void;
}

export const Film = forwardRef<FilmHandle>(function Film(_props, handle) {
  const [chapter, setChapter] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [still, setStill] = useState(() => reducedMotion());
  const t = useRef(0);
  const painted = useRef(-1);
  const stage = useRef<HTMLDivElement>(null);
  const scenes = useRef<(HTMLDivElement | null)[]>([]);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const painters = useRef<Record<number, Painter>>({});
  /** Vom Menschen angehalten: dann startet das Hineinscrollen den Film nicht wieder. */
  const held = useRef(false);

  const paint = useCallback(
    (freeze = false) => {
      const time = Math.min(t.current, TOTAL - 0.0001);
      let i = SCENES.length - 1;
      while (i > 0 && time < STARTS[i]) i--;
      const s = freeze ? 1 : clamp01((time - STARTS[i]) / SCENES[i].dur);
      if (painted.current !== i) {
        painted.current = i;
        scenes.current.forEach((el, j) => {
          if (el && j !== i) el.style.setProperty('--s', j < i ? '1' : '0');
        });
        setChapter(i);
      }
      scenes.current[i]?.style.setProperty('--s', s.toFixed(4));
      painters.current[i]?.(s);
      bars.current.forEach((el, j) => el?.style.setProperty('--f', j < i ? '1' : j > i ? '0' : s.toFixed(4)));
    },
    [],
  );

  // „Bewegung reduzieren" kann sich während des Besuchs ändern
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setStill(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (still) {
      setPlaying(false);
      paint(true);
    } else paint();
  }, [still, paint]);

  // Abspielen
  useEffect(() => {
    if (!playing || still) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      t.current += Math.min(0.1, (now - prev) / 1000);
      prev = now;
      if (t.current >= TOTAL) {
        t.current = TOTAL;
        paint();
        setPlaying(false);
        setEnded(true);
        return;
      }
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, still, paint]);

  // Von selbst starten, sobald die Bühne zu sehen ist; anhalten, wenn sie aus dem Bild läuft
  useEffect(() => {
    const el = stage.current;
    if (!el || still || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.45) {
          if (!held.current && t.current < TOTAL) setPlaying(true);
        } else setPlaying(false);
      },
      { threshold: [0, 0.45, 0.9] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [still]);

  const seek = useCallback(
    (i: number) => {
      const n = Math.max(0, Math.min(SCENES.length - 1, i));
      t.current = STARTS[n];
      setEnded(false);
      paint(still);
      if (!still && !held.current) setPlaying(true);
    },
    [paint, still],
  );

  const replay = useCallback(() => {
    held.current = false;
    t.current = 0;
    setEnded(false);
    paint(still);
    if (!still) setPlaying(true);
  }, [paint, still]);
  useImperativeHandle(handle, () => ({ replay }), [replay]);

  const toggle = () => {
    if (ended) return replay();
    held.current = playing;
    setPlaying(!playing);
  };

  const register = useCallback((i: number) => (p: Painter) => {
    painters.current[i] = p;
    p(painted.current > i || reducedMotion() ? 1 : 0);
  }, []);
  const registerTable = useMemo(() => register(3), [register]);
  const registerLive = useMemo(() => register(4), [register]);

  const body: ReactNode[] = [<SceneHall key="h" />, <ScenePlan key="p" />, <SceneCheck key="c" />, <SceneTable key="t" register={registerTable} />, <SceneLive key="l" register={registerLive} />, <ScenePrint key="d" />];
  const scene = SCENES[chapter];

  return (
    <div className="lp-film" role="group" aria-roledescription="Erklärfilm" aria-label="Erklärfilm: Spielstand in sechs Szenen">
      <div className="lp-film-frame">
        <div ref={stage} className="lp-film-stage">
          {body.map((node, i) => (
            <div
              key={SCENES[i].id}
              ref={(el) => {
                scenes.current[i] = el;
              }}
              className={`lp-scene ${i === chapter ? 'is-on' : ''}`}
              aria-hidden={i !== chapter}
            >
              {node}
            </div>
          ))}
        </div>
      </div>

      <div className="lp-film-caption">
        <p className="lp-film-count num" aria-hidden="true">
          {chapter + 1}/{SCENES.length}
        </p>
        <p className="min-w-0">
          <b className="display lp-film-title">{scene.title}</b>
          <span className="lp-film-text">{scene.caption}</span>
        </p>
      </div>

      <div className="lp-film-ctl">
        {still ? (
          <>
            <button type="button" className="icon-btn lp-film-btn" onClick={() => seek(chapter - 1)} aria-disabled={chapter === 0} aria-label="Vorheriges Kapitel">
              <Icon name="left" size={20} />
            </button>
            <button type="button" className="icon-btn lp-film-btn" onClick={() => seek(chapter + 1)} aria-disabled={chapter === SCENES.length - 1} aria-label="Nächstes Kapitel">
              <Icon name="right" size={20} />
            </button>
          </>
        ) : (
          <button type="button" className="icon-btn lp-film-btn" onClick={toggle} aria-label={ended ? 'Film noch einmal abspielen' : playing ? 'Film anhalten' : 'Film abspielen'}>
            <Icon name={ended ? 'reset' : playing ? 'pause' : 'play'} size={20} />
          </button>
        )}
        <ol className="lp-film-bars" aria-label="Kapitel">
          {SCENES.map((s, i) => (
            <li key={s.id} style={{ flexGrow: s.dur }}>
              <button type="button" onClick={() => seek(i)} aria-current={i === chapter ? 'step' : undefined} aria-label={`Kapitel ${i + 1}: ${s.title}`}>
                <span className="lp-film-bar">
                  <span
                    ref={(el) => {
                      bars.current[i] = el;
                    }}
                  />
                </span>
                <span className="lp-film-bar-label" aria-hidden="true">
                  {s.title}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {ended && !still && (
          <button type="button" className="btn btn-ghost btn-sm lp-film-again" onClick={replay}>
            Noch einmal
          </button>
        )}
      </div>
      <p className="sr-only" role="status">
        {still || !playing ? `Kapitel ${chapter + 1} von ${SCENES.length}: ${scene.title}. ${scene.caption}` : ''}
      </p>
    </div>
  );
});

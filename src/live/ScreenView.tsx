/**
 * Vollbild für Beamer oder Fernseher: links je Feld das laufende oder nächste Spiel mit großem Stand,
 * rechts im Wechsel Tabellen, Finalrunde, Spieltag und die letzten Ergebnisse.
 *
 * ScreenBoard zeigt einen Stand an; ScreenApp besorgt ihn: direkt aus dem Browser (zweiter Bildschirm
 * am Rechner der Turnierleitung, auch ohne Netz) oder über den Live-Server (anderes Gerät).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AppState, RawResult, TourNote } from '../engine/types';
import { planTournaments, resolvePlan, teamName, type Resolved } from '../engine/plan';
import { scheduleWithEdits } from '../engine/schedEdits';
import { planRows, shortTeam, type PlanRow } from '../engine/view';
import { jtNorm, jtSigned } from '../engine/core/standings-core.js';
import { coreScoring } from '../engine/rules';
import { DEFAULT_PDF, DEFAULT_PLAN } from '../engine/presets';
import { fmtDate, fmtTime } from '../engine/time';
import type { TournamentPlan } from '../engine/types';
import { BrandMark, Icon, tColor } from '../ui/kit';
import { fromLiveState, isLiveState } from './snapshot';
import { appBase, pullLive, type LiveEnvelope } from './sync';
import { DrawBoard, showsDraw } from './DrawBoard';
import './screen.css';

export type ScreenMode = 'live' | 'stale' | 'local';

const STATE_KEY = 'jtfo-turnierplaner:v1';
const ROTATE_MS = 12_000;
const IDLE_MS = 3000;
const POLL_MS = 5000;
const LOCAL_MS = 2000;

const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const clockMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ */
/* Stand eines Spiels                                                  */
/* ------------------------------------------------------------------ */

interface Score {
  a: string;
  b: string;
  /** Zusatz unter dem Stand, z. B. Sätze oder "Satz 2" */
  detail: string;
  /** 1 = erstgenannt gewinnt, -1 = zweitgenannt, 0 = unentschieden, null = noch offen */
  out: number | null;
  /** Zwischenstand eines laufenden Spiels */
  live: boolean;
}

const filled = (raw: RawResult | undefined) => !!raw && raw.some((v) => v !== null && v !== undefined);

/** Endstand, Zwischenstand oder null (noch nichts eingetragen). */
function scoreOf(row: PlanRow, state: AppState): Score | null {
  const sc = coreScoring(row.tp.rules);
  const ko = row.m.phase === 'ko';
  const raw = state.results[row.m.id];
  const n = jtNorm(sc, raw, ko);
  if (n && raw) {
    if (sc.type === 'sets') {
      const sets: string[] = [];
      for (let i = 0; i + 1 < raw.length; i += 2) if (raw[i] != null && raw[i + 1] != null) sets.push(`${raw[i]}:${raw[i + 1]}`);
      return { a: String(n.lv[0][0]), b: String(n.lv[0][1]), detail: sets.join('  '), out: n.out, live: false };
    }
    if (sc.type === 'agg') return { a: String(n.lv[0][0]), b: String(n.lv[0][1]), detail: n.lv[1] ? `Sätze ${n.lv[1][0]}:${n.lv[1][1]}` : '', out: n.out, live: false };
    const pens = raw[0] === raw[1] && raw[2] != null && raw[3] != null;
    return { a: String(raw[0]), b: String(raw[1]), detail: pens ? `${raw[2]}:${raw[3]} n. E.` : '', out: n.out, live: false };
  }
  const run = state.running?.[row.m.id];
  if (!filled(run) || !run) return null;
  const v = (i: number) => String(run[i] ?? 0);
  if (sc.type === 'sets') {
    let cur = 0;
    for (let i = 0; i + 1 < run.length; i += 2) if (run[i] != null || run[i + 1] != null) cur = i / 2;
    const before: string[] = [];
    for (let s = 0; s < cur; s++) before.push(`${run[s * 2] ?? 0}:${run[s * 2 + 1] ?? 0}`);
    return { a: v(cur * 2), b: v(cur * 2 + 1), detail: [`Satz ${cur + 1}`, ...before].join('  '), out: null, live: true };
  }
  if (sc.type === 'agg') return { a: v(0), b: v(1), detail: run[2] != null || run[3] != null ? `Sätze ${v(2)}:${v(3)}` : '', out: null, live: true };
  return { a: v(0), b: v(1), detail: '', out: null, live: true };
}

interface View {
  plans: TournamentPlan[];
  resolved: Resolved[];
  rows: PlanRow[];
  scores: Map<string, Score | null>;
}

function buildView(state: AppState): View {
  const plans = planTournaments(state);
  const schedule = scheduleWithEdits(state.venue, plans, state);
  const resolved = plans.map((tp) => resolvePlan(tp, state.results, state.manual[tp.cfg.id]));
  const rows = planRows(state.venue, plans, schedule, resolved);
  const scores = new Map<string, Score | null>();
  rows.forEach((r) => scores.set(r.m.id, scoreOf(r, state)));
  return { plans, resolved, rows, scores };
}

const isDone = (v: View, r: PlanRow) => {
  const s = v.scores.get(r.m.id);
  return !!s && !s.live;
};
const isLive = (v: View, r: PlanRow) => !!v.scores.get(r.m.id)?.live;

/* ------------------------------------------------------------------ */
/* Bausteine                                                           */
/* ------------------------------------------------------------------ */

/** Bildmarke „Klappziffer“ als Kachel – dieselbe Marke wie im Planer; im dunklen Vollbild mit türkiser Karte. */
function Mark() {
  return (
    <span className="tv-lanes" aria-hidden="true">
      <BrandMark size={48} className="tv-mark" />
    </span>
  );
}

/** Leibchen in der Turnierfarbe; die Größe folgt der Schrift der Umgebung (em), damit es mit dem Bildschirm wächst. */
function Bib({ index, label }: { index: number; label?: string }) {
  return (
    <span className="tv-bib" role="img" aria-label={label ?? `Turnier ${index + 1}`}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <path d="M9 3h5c0 3 1.8 4.6 4 4.6S22 6 22 3h5v8.5c-1.6.6-2.5 2-2.5 3.8V33h-13V15.3c0-1.8-.9-3.2-2.5-3.8z" fill={tColor(index)} />
      </svg>
      <span className="display" style={{ color: 'var(--on-t)' }}>
        {index + 1}
      </span>
    </span>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <time className="tv-clock display num" dateTime={`${pad(now.getHours())}:${pad(now.getMinutes())}`} aria-label={`Es ist ${now.getHours()} Uhr ${now.getMinutes()}`}>
      {pad(now.getHours())}
      <span className="tv-colon" aria-hidden="true">
        :
      </span>
      {pad(now.getMinutes())}
    </time>
  );
}

function Badge({ mode, updatedAt }: { mode: ScreenMode; updatedAt?: number }) {
  const stale = mode === 'stale';
  return (
    <span className="tv-badge" data-tone={stale ? 'warn' : 'ok'} role="status">
      <span className="tv-dot" aria-hidden="true">
        {!stale && <i />}
      </span>
      {stale ? `Keine Verbindung${updatedAt ? `, Stand ${stamp(updatedAt)} Uhr` : ''}` : 'Live'}
    </span>
  );
}

/** Zwei Zeilen: Mannschaft und Stand; der Sieger steht hell, der Verlierer tritt zurück. */
function Duel({ row, score, big }: { row: PlanRow; score: Score | null; big?: boolean }) {
  const open = row.pair.ai < 0 || row.pair.bi < 0;
  const side = (name: string, value: string | null, won: boolean, lost: boolean) => (
    <div className="tv-side" data-won={won || undefined} data-lost={lost || undefined} data-open={open || undefined}>
      <span className="tv-name">{big ? name : shortTeam(name)}</span>
      <span className="tv-pts display num" data-live={score?.live || undefined}>
        {value ?? '–'}
      </span>
    </div>
  );
  return (
    <div className="tv-duel">
      {side(row.pair.a, score ? score.a : null, score?.out === 1, score?.out === -1)}
      {side(row.pair.b, score ? score.b : null, score?.out === -1, score?.out === 1)}
    </div>
  );
}

const roundOf = (r: PlanRow) => (r.m.phase === 'ko' ? r.m.label : r.tp.structure.groups.length > 1 ? r.m.label : '');

/* ------------------------------------------------------------------ */
/* Unten: Hinweise der Turnierleitung                                  */
/* ------------------------------------------------------------------ */

const NOTE_MS = 9000;

/** Laufband unter den Feldern: ein Hinweis zur Zeit, angeheftete zuerst; mehrere wechseln sich ab. */
function NotesBand({ notes, plans }: { notes: TourNote[]; plans: TournamentPlan[] }) {
  const [i, setI] = useState(0);
  const n = notes.length;
  useEffect(() => {
    if (n < 2) return;
    const id = window.setInterval(() => setI((k) => (k + 1) % n), NOTE_MS);
    return () => window.clearInterval(id);
  }, [n]);
  const note = notes[i % n];
  if (!note) return null;
  const tp = note.tId ? plans.find((t) => t.cfg.id === note.tId) : undefined;
  return (
    <section className="tv-notes" data-pinned={note.pinned || undefined} aria-label="Hinweise der Turnierleitung">
      <span className="tv-notes-tag">
        <Icon name={note.pinned ? 'pin' : 'note'} size={22} />
        Hinweis
      </span>
      <p key={note.id} className="tv-notes-text">
        {tp && <Bib index={tp.index} label={tp.label} />}
        <span>{note.text}</span>
      </p>
      {n > 1 && (
        <span className="tv-notes-count num" aria-hidden="true">
          {(i % n) + 1}/{n}
        </span>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Links: die Felder                                                   */
/* ------------------------------------------------------------------ */

function CourtCard({ view, state, court, now, today, roomy }: { view: View; state: AppState; court: number; now: number; today: boolean; roomy: boolean }) {
  const here = view.rows.filter((r) => r.item.court <= court && court < r.item.court + r.item.span);
  const open = here.filter((r) => !isDone(view, r));
  // Ein gemeldeter Zwischenstand schlägt die Uhr: Dieses Spiel läuft.
  const running = open.find((r) => isLive(view, r)) ?? (today ? open.find((r) => r.item.start <= now && now < r.item.end) : undefined);
  // Ist auf dem Feld alles gewertet, bleibt das letzte Ergebnis stehen.
  const closed = !open.length && here.length > 0;
  const current = running ?? open[0] ?? (closed ? here[here.length - 1] : undefined);
  const next = current && !closed ? open.find((r) => r !== current) : undefined;
  const name = state.venue.courtNames[court] ?? `Feld ${court + 1}`;
  const score = current ? (view.scores.get(current.m.id) ?? null) : null;
  const status = running ? 'läuft' : closed ? 'beendet' : !current ? 'frei' : 'als Nächstes';
  const tone = running ? 'run' : closed || !current ? 'done' : 'next';
  return (
    <section className="tv-court" data-state={tone} aria-label={`${name}: ${status}`}>
      <header className="tv-court-head">
        <h2 className="tv-court-name display">{name}</h2>
        {current && (
          <span className="tv-court-meta">
            <Bib index={current.tp.index} label={current.tp.label} />
            <span>
              {current.tp.short}
              {roundOf(current) ? ` · ${roundOf(current)}` : ''}
            </span>
          </span>
        )}
        <span className="tv-chip" data-tone={tone}>
          {running && <i aria-hidden="true" />}
          {tone === 'run' ? 'läuft' : tone === 'next' && current ? <span className="num">{fmtTime(current.item.start)} Uhr</span> : here.length ? 'beendet' : 'frei'}
        </span>
      </header>
      {current ? (
        <>
          <Duel row={current} score={score} big={roomy} />
          <p className="tv-court-foot">
            {score?.detail ? <span className="tv-detail num">{score.detail}</span> : null}
            {next ? (
              <span className="tv-next">
                Danach <b className="num">{fmtTime(next.item.start)}</b> {shortTeam(next.pair.a)} – {shortTeam(next.pair.b)}
              </span>
            ) : (
              <span className="tv-next">{closed ? 'Alle Spiele auf diesem Feld sind gewertet' : 'Letztes Spiel auf diesem Feld'}</span>
            )}
          </p>
        </>
      ) : (
        <p className="tv-court-empty">Auf diesem Feld ist heute kein Spiel angesetzt.</p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Rechts: Seiten im Wechsel                                           */
/* ------------------------------------------------------------------ */

interface Page {
  key: string;
  title: string;
  /** Turnier, zu dem die Seite gehört (für Leibchen und Farbe) */
  ti?: number;
  kicker: string;
  body: ReactNode;
}

/** Passt die Schrift an die Zeilenzahl an: viele Zeilen werden kleiner, wenige nie riesig. */
const fit = (rows: number): CSSProperties => ({ '--rows': Math.max(4, rows) }) as CSSProperties;

function TablePage({ tp, res, groups }: { tp: TournamentPlan; res: Resolved; groups: number[] }) {
  const lv = tp.rules.sport.levels[0];
  const ratio = tp.rules.sport.pointsAsRatio;
  const lines = groups.reduce((s, g) => s + res.tables[g].length + (tp.structure.groups.length > 1 ? 2.4 : 1.2), 0);
  return (
    <div className="tv-tables" style={fit(lines)}>
      {groups.map((g) => {
        const any = res.tables[g].some((r) => r.sp > 0);
        return (
          <div key={g} className="tv-tablewrap">
            {tp.structure.groups.length > 1 && (
              <h3 className="tv-group">
                {tp.structure.groupNames[g]}
                {res.done[g] && <span className="tv-tag">abgeschlossen</span>}
              </h3>
            )}
            <table className="tv-table">
              <thead>
                <tr>
                  <th className="l">Pl.</th>
                  <th className="l">Mannschaft</th>
                  <th>Sp</th>
                  <th>{lv.short}</th>
                  <th>Diff</th>
                  <th>Pkt</th>
                </tr>
              </thead>
              <tbody>
                {res.tables[g].map((r) => (
                  <tr key={r.t} data-top={any && r.rank === 1 ? true : undefined}>
                    <td className="l">
                      <span className="tv-rank display num" style={any && r.rank === 1 ? { background: tColor(tp.index), color: 'var(--on-t)' } : undefined}>
                        {any ? r.rank : '–'}
                      </span>
                    </td>
                    <td className="l tv-team">{shortTeam(teamName(tp, r.t))}</td>
                    <td className="num">{r.sp}</td>
                    <td className="num">
                      {r.f[0]}:{r.a[0]}
                    </td>
                    <td className="num">{jtSigned(r.f[0] - r.a[0])}</td>
                    <td className="tv-total display num">{ratio ? `${r.pts}:${r.pa}` : r.pts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/** Eine Zeile im Spieltag: Zeit, Turnier, Paarung, Feld, Stand. */
function GameRow({ row, view }: { row: PlanRow; view: View }) {
  const s = view.scores.get(row.m.id) ?? null;
  const open = row.pair.ai < 0 || row.pair.bi < 0;
  return (
    <li className="tv-game" data-live={s?.live || undefined}>
      <span className="tv-game-time display num">{fmtTime(row.item.start)}</span>
      <Bib index={row.tp.index} label={row.tp.label} />
      <span className="tv-game-pair" data-open={open || undefined}>
        <span data-won={s?.out === 1 || undefined} data-lost={s?.out === -1 || undefined}>
          {shortTeam(row.pair.a)}
        </span>
        <span data-won={s?.out === -1 || undefined} data-lost={s?.out === 1 || undefined}>
          {shortTeam(row.pair.b)}
        </span>
      </span>
      <span className="tv-game-where">
        <span>{row.courtLabel}</span>
        <span>{roundOf(row) || row.tp.short}</span>
      </span>
      <span className="tv-game-score display num" data-live={s?.live || undefined} data-empty={!s || undefined}>
        {s ? `${s.a}:${s.b}` : '–:–'}
        {s?.live && <small>läuft</small>}
      </span>
    </li>
  );
}

function GamesPage({ rows, view }: { rows: PlanRow[]; view: View }) {
  return (
    <ol className="tv-games" style={fit(rows.length)}>
      {rows.map((r) => (
        <GameRow key={r.m.id} row={r} view={view} />
      ))}
    </ol>
  );
}

function FinalsPage({ tp, res, kos, view }: { tp: TournamentPlan; res: Resolved; kos: PlanRow[]; view: View }) {
  // Die Platzierung erscheint erst, wenn der Sieger feststeht – nicht als halbe Liste während der Finalrunde.
  const decided = res.places.some((p) => p.p === 1 && p.t >= 0);
  const places = decided ? res.places.filter((p) => p.t >= 0) : [];
  const solo = kos.length === 0;
  const two = places.length > 6;
  const lines = solo ? (two ? Math.ceil(places.length / 2) : places.length) * 1.9 : kos.length * 2 + (places.length ? Math.ceil(places.length / 2) * 1.5 + 2 : 0);
  return (
    <div className="tv-finals" style={fit(lines)}>
      {kos.length > 0 && (
        <ol className="tv-ko">
          {kos.map((r) => {
            const s = view.scores.get(r.m.id) ?? null;
            const open = r.pair.ai < 0 || r.pair.bi < 0;
            return (
              <li key={r.m.id} className="tv-ko-row" data-final={r.m.isFinal || undefined}>
                <span className="tv-ko-label">
                  {r.m.label}
                  <small className="num">
                    {fmtTime(r.item.start)} · {r.courtLabel}
                  </small>
                </span>
                <span className="tv-game-pair" data-open={open || undefined}>
                  <span data-won={s?.out === 1 || undefined} data-lost={s?.out === -1 || undefined}>
                    {shortTeam(r.pair.a)}
                  </span>
                  <span data-won={s?.out === -1 || undefined} data-lost={s?.out === 1 || undefined}>
                    {shortTeam(r.pair.b)}
                  </span>
                </span>
                <span className="tv-game-score display num" data-live={s?.live || undefined} data-empty={!s || undefined}>
                  {s ? `${s.a}:${s.b}` : '–:–'}
                  {s?.live ? <small>läuft</small> : s?.detail && s.detail.includes('n. E.') ? <small>{s.detail}</small> : null}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {places.length > 0 && (
        <div className="tv-places-wrap">
          {kos.length > 0 && <h3 className="tv-group">Endplatzierung</h3>}
          <ol className="tv-places" data-solo={solo || undefined} data-two={(solo && two) || undefined}>
            {places.map((p, i) => (
              <li key={i} data-podium={p.p <= 3 || undefined}>
                <span className="tv-place display num" style={p.p === 1 ? { background: 'var(--accent)', color: 'var(--on-accent)' } : p.p <= 3 ? { background: tColor(tp.index), color: 'var(--on-t)' } : undefined}>
                  {p.p}
                </span>
                <span className="tv-team">{shortTeam(teamName(tp, p.t))}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function buildPages(view: View, state: AppState): Page[] {
  const pages: Page[] = [];
  const done = view.rows.filter((r) => isDone(view, r));
  const firstOpen = view.rows.findIndex((r) => !isDone(view, r));

  // Spieltag: ab dem ersten offenen Spiel; ist alles gewertet, die letzten Spiele
  if (view.rows.length) {
    const win = 8;
    const from = firstOpen >= 0 ? Math.min(firstOpen, Math.max(0, view.rows.length - win)) : Math.max(0, view.rows.length - win);
    const slice = view.rows.slice(from, from + win);
    const last = slice[slice.length - 1];
    // Nach Handänderungen am Zeitplan stehen die Nummern nicht mehr der Reihe nach: dann nach der Uhrzeit benennen.
    const inOrder = slice.every((r, k) => k === 0 || r.nr === slice[k - 1].nr + 1);
    pages.push({
      key: 'day',
      title: 'Spieltag',
      kicker: firstOpen < 0 ? `Alle ${view.rows.length} Spiele gewertet` : inOrder ? `Spiele ${slice[0].nr} bis ${last.nr} von ${view.rows.length}` : `Ab ${fmtTime(slice[0].item.start)} Uhr, ${view.rows.length} Spiele insgesamt`,
      body: <GamesPage rows={slice} view={view} />,
    });
  }

  view.plans.forEach((tp) => {
    const res = view.resolved[tp.index];
    const groups = tp.structure.groups.map((_, g) => g);
    const teams = tp.cfg.teams.length;
    // Zwei kleine Staffeln teilen sich eine Seite, große bekommen je eine eigene
    const sets = groups.length > 1 && teams > 8 ? groups.map((g) => [g]) : [groups];
    sets.forEach((gs, i) => {
      pages.push({
        key: `tab-${tp.cfg.id}-${i}`,
        title: tp.label,
        ti: tp.index,
        kicker: sets.length > 1 ? `Tabelle ${tp.structure.groupNames[gs[0]]}` : groups.length > 1 ? 'Tabellen der Staffeln' : 'Tabelle',
        body: <TablePage tp={tp} res={res} groups={gs} />,
      });
    });
    const kos = view.rows.filter((r) => r.tp.cfg.id === tp.cfg.id && r.m.phase === 'ko');
    const koKnown = kos.some((r) => r.pair.ai >= 0 || r.pair.bi >= 0);
    const anyPlace = res.places.some((p) => p.p === 1 && p.t >= 0);
    if ((kos.length && koKnown) || anyPlace) {
      pages.push({
        key: `fin-${tp.cfg.id}`,
        title: tp.label,
        ti: tp.index,
        kicker: kos.length ? (anyPlace ? 'Finalrunde und Endplatzierung' : 'Finalrunde') : 'Endplatzierung',
        body: <FinalsPage tp={tp} res={res} kos={koKnown ? kos : []} view={view} />,
      });
    }
  });

  // Zuletzt gewertet: nur solange noch gespielt wird (sonst zeigt der Spieltag dasselbe)
  if (done.length && firstOpen >= 0) {
    const recent = done.slice(-6).reverse();
    pages.push({ key: 'recent', title: 'Zuletzt gewertet', kicker: `${done.length} von ${view.rows.length} Spielen gewertet`, body: <GamesPage rows={recent} view={view} /> });
  }
  return pages;
}

/* ------------------------------------------------------------------ */
/* Die Anzeige                                                         */
/* ------------------------------------------------------------------ */

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const fsElement = () => document.fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

export function ScreenBoard({ state, mode, updatedAt }: { state: AppState; mode: ScreenMode; updatedAt?: number }) {
  const view = useMemo(() => buildView(state), [state]);
  const notes = useMemo(() => (state.notes ?? []).slice().sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at - a.at), [state.notes]);

  // Die Uhr entscheidet mit, welches Spiel "läuft": alle 15 Sekunden neu bewerten
  const [now, setNow] = useState(clockMin);
  useEffect(() => {
    const id = window.setInterval(() => setNow(clockMin()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const today = state.venue.date === todayIso();

  const pages = useMemo(() => buildPages(view, state), [view, state]);
  const [pageKey, setPageKey] = useState<string>('');
  const [paused, setPaused] = useState(false);
  const index = Math.max(0, pages.findIndex((p) => p.key === pageKey));
  const page = pages[index];
  const step = useCallback(
    (d: number) => {
      if (!pages.length) return;
      const i = Math.max(0, pages.findIndex((p) => p.key === pageKey));
      setPageKey(pages[(i + d + pages.length) % pages.length].key);
    },
    [pages, pageKey],
  );
  useEffect(() => {
    if (paused || pages.length < 2) return;
    const id = window.setTimeout(() => step(1), ROTATE_MS);
    return () => window.clearTimeout(id);
  }, [paused, pages.length, step, page?.key]);

  // Vollbild
  const root = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(false);
  const [fsOk] = useState(() => typeof document !== 'undefined' && (document.fullscreenEnabled || !!(document.documentElement as FsEl).webkitRequestFullscreen));
  const toggleFs = useCallback(() => {
    try {
      if (fsElement()) {
        if (document.exitFullscreen) void document.exitFullscreen();
        else (document as FsDoc).webkitExitFullscreen?.();
      } else {
        const el = document.documentElement as FsEl;
        if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
        else el.webkitRequestFullscreen?.();
      }
    } catch {
      /* Vollbild nicht erlaubt (z. B. eingebettet): die Anzeige läuft auch im Fenster */
    }
  }, []);
  useEffect(() => {
    const on = () => setFs(!!fsElement());
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);

  // Bedienleiste und Mauszeiger verschwinden nach drei Sekunden Ruhe
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        // Liegt der Tastaturfokus in der Leiste, bleibt sie stehen
        if (root.current?.querySelector('.tv-ctl')?.contains(document.activeElement)) return wake();
        setIdle(true);
      }, IDLE_MS);
    };
    wake();
    const events: (keyof WindowEventMap)[] = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'focusin'];
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, []);

  // Tasten: F Vollbild, Leertaste anhalten, Pfeile blättern
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const onButton = !!el && (el.tagName === 'BUTTON' || el.tagName === 'A');
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFs();
      } else if (e.key === ' ' && !onButton) {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, toggleFs]);

  const played = view.resolved.reduce((s, r) => s + r.played, 0);
  const total = view.resolved.reduce((s, r) => s + r.total, 0);
  const courts = Math.max(1, Math.min(8, state.venue.courts));
  // 1–3 Felder untereinander, 4 als breite Zeilen, ab 5 in zwei Spalten
  const density = courts === 1 ? 'xl' : courts === 2 ? 'l' : courts === 3 ? 'm' : courts === 4 ? 'w' : courts <= 6 ? 's' : 'xs';
  const twoCols = courts > 4;

  return (
    <div ref={root} className="tv" data-idle={idle || undefined} data-fs={fs || undefined} data-notes={notes.length > 0 || undefined}>
      <div className="tv-bg" aria-hidden="true" />

      <header className="tv-head">
        <Mark />
        <div className="tv-title">
          <h1 className="display">{state.venue.title || 'Turnier'}</h1>
          <p>
            {[fmtDate(state.venue.date), state.venue.hall].filter(Boolean).join(' · ')}
            {total > 0 && (
              <span className="num">
                {' '}
                · {played} von {total} Spielen gewertet
              </span>
            )}
          </p>
        </div>
        <Badge mode={mode} updatedAt={updatedAt} />
        <Clock />
      </header>

      <main className="tv-body">
        <section className="tv-courts" data-density={density} data-cols={twoCols ? 2 : 1} style={{ '--court-rows': twoCols ? Math.ceil(courts / 2) : courts } as CSSProperties} aria-label="Auf den Feldern">
          {Array.from({ length: courts }, (_, c) => (
            <CourtCard key={c} view={view} state={state} court={c} now={now} today={today} roomy={courts <= 3} />
          ))}
        </section>

        <section className="tv-stage" aria-label={page ? `${page.title}, ${page.kicker}` : 'Übersicht'} aria-live="off">
          {page ? (
            <>
              <header className="tv-stage-head">
                {page.ti !== undefined && <Bib index={page.ti} label={page.title} />}
                <div className="tv-stage-title">
                  <h2 className="display">{page.title}</h2>
                  <p>{page.kicker}</p>
                </div>
                {pages.length > 1 && (
                  <div className="tv-dots" aria-hidden="true">
                    {pages.map((p, i) => (
                      <i key={p.key} data-on={i === index || undefined} />
                    ))}
                  </div>
                )}
              </header>
              {pages.length > 1 && (
                <div className="tv-progress" aria-hidden="true">
                  <i key={`${page.key}-${paused}`} data-paused={paused || undefined} style={{ animationDuration: `${ROTATE_MS}ms` }} />
                </div>
              )}
              <div key={page.key} className="tv-page">
                {page.body}
              </div>
            </>
          ) : (
            <p className="tv-court-empty">Für diesen Tag sind noch keine Spiele geplant.</p>
          )}
        </section>
      </main>

      {notes.length > 0 && <NotesBand notes={notes} plans={view.plans} />}

      <div className="tv-ctl" role="toolbar" aria-label="Anzeige steuern">
        <button type="button" className="tv-btn" onClick={() => step(-1)} aria-label="Vorherige Seite" disabled={pages.length < 2}>
          <Icon name="left" size={20} />
        </button>
        <button type="button" className="tv-btn" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Wechsel fortsetzen' : 'Wechsel anhalten'} disabled={pages.length < 2}>
          <Icon name={paused ? 'play' : 'pause'} size={20} />
          <span>{paused ? 'Weiter' : 'Anhalten'}</span>
        </button>
        <button type="button" className="tv-btn" onClick={() => step(1)} aria-label="Nächste Seite" disabled={pages.length < 2}>
          <Icon name="right" size={20} />
        </button>
        {fsOk && !fs && (
          <button type="button" className="tv-btn tv-btn-main" onClick={toggleFs}>
            <Icon name="focus" size={20} />
            <span>Vollbild</span>
          </button>
        )}
        <span className="tv-keys" aria-hidden="true">
          <kbd>F</kbd> Vollbild <kbd>Leertaste</kbd> anhalten <kbd>←</kbd>
          <kbd>→</kbd> blättern
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stand besorgen                                                      */
/* ------------------------------------------------------------------ */

function Notice({ title, text, action }: { title: string; text: string; action?: { label: string; href: string } }) {
  return (
    <div className="tv tv-notice">
      <div className="tv-bg" aria-hidden="true" />
      <div className="tv-notice-box" role="status">
        <Mark />
        <h1 className="display">{title}</h1>
        <p>{text}</p>
        {action && (
          <a className="tv-btn tv-btn-main" href={action.href}>
            {action.label}
          </a>
        )}
      </div>
    </div>
  );
}

/** Liest den Stand des Planers aus dem Browser dieses Geräts. */
function readLocal(raw: string | null): AppState | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as AppState;
    if (!s || s.v !== 1 || !s.venue || !Array.isArray(s.tournaments) || !s.tournaments.length) return null;
    return { ...s, plan: { ...DEFAULT_PLAN, ...s.plan }, pdf: { ...DEFAULT_PDF, ...s.pdf }, results: s.results ?? {}, manual: s.manual ?? {}, running: s.running ?? {}, votes: [] };
  } catch {
    return null;
  }
}

function LocalScreen() {
  const read = () => {
    try {
      return window.localStorage.getItem(STATE_KEY);
    } catch {
      return null;
    }
  };
  const [raw, setRaw] = useState<string | null>(read);
  useEffect(() => {
    const check = () => setRaw(read());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === STATE_KEY) check();
    };
    window.addEventListener('storage', onStorage);
    const id = window.setInterval(check, LOCAL_MS);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.clearInterval(id);
    };
  }, []);
  // Nur der Turnierstand zählt: Ein Schrittwechsel im Planer baut die Anzeige nicht neu auf.
  const state = useMemo(() => {
    const s = readLocal(raw);
    return s ? { ...s, step: 0 } : null;
  }, [raw]);
  const stable = useStable(state);
  if (!stable) return <Notice title="Noch kein Turnier auf diesem Gerät" text="Diese Anzeige zeigt den Plan, der im Turnierplaner in diesem Browser angelegt ist. Lege dort ein Turnier an; die Anzeige füllt sich von selbst." action={{ label: 'Zum Turnierplaner', href: `${appBase()}#planer` }} />;
  return <Board state={stable} mode="local" code={null} />;
}

/** Während einer offenen Auslosung zeigt das Vollbild die Auslosungstafel, danach wieder den Spielbetrieb. */
function Board({ code, ...p }: { state: AppState; mode: ScreenMode; updatedAt?: number; code: string | null }) {
  return showsDraw(p.state) ? <DrawBoard state={p.state} code={code} /> : <ScreenBoard {...p} />;
}

/** Behält dasselbe Objekt, solange sich der Inhalt nicht ändert (spart das Neurechnen des Plans). */
function useStable<T>(value: T): T {
  const ref = useRef<{ json: string; value: T } | null>(null);
  const json = JSON.stringify(value);
  if (!ref.current || ref.current.json !== json) ref.current = { json, value };
  return ref.current.value;
}

function RemoteScreen({ code }: { code: string }) {
  const base = appBase();
  const [env, setEnv] = useState<LiveEnvelope | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ok' | 'missing' | 'offline'>('loading');
  const rev = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = async () => {
      window.clearTimeout(timer);
      const res = await pullLive(base, code, rev.current);
      if (!alive) return;
      if (res.status === 'ok' && isLiveState(res.env.state)) {
        rev.current = res.env.rev;
        setEnv(res.env);
        setPhase('ok');
      } else if (res.status === 'unchanged') setPhase('ok');
      else if (res.status === 'missing') {
        rev.current = undefined;
        setPhase('missing');
      } else setPhase('offline');
      timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [base, code]);

  const state = useMemo(() => (env ? fromLiveState(env.state) : null), [env]);
  if (phase === 'missing') return <Notice title="Dieser Live-Code ist nicht aktiv" text="Die Turnierleitung hat die Übertragung beendet oder noch nicht gestartet. Die Anzeige versucht es von selbst weiter." />;
  if (!state || !env) {
    return phase === 'offline' ? <Notice title="Keine Verbindung zum Live-Server" text="Prüfe das Netz dieses Geräts. Die Anzeige versucht es von selbst weiter." /> : <Notice title="Stand wird geladen …" text="Einen Moment, die Anzeige holt den aktuellen Turnierstand." />;
  }
  return <Board state={state} mode={phase === 'offline' ? 'stale' : 'live'} updatedAt={env.updatedAt} code={code} />;
}

/** ?screen=local (code = null): Stand aus diesem Browser. ?screen=CODE: Stand vom Live-Server. */
export function ScreenApp({ code }: { code: string | null }) {
  // Dunkles Hallenlicht erzwingen, Titel setzen, Bildschirm wach halten
  useEffect(() => {
    const el = document.documentElement;
    const before = el.dataset.theme;
    const title = document.title;
    el.dataset.theme = 'dark';
    document.title = 'Turnier live: Vollbild';

    type Sentinel = { release: () => Promise<void> };
    type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } };
    let lock: Sentinel | null = null;
    let gone = false;
    const hold = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        const l = await (navigator as WakeNav).wakeLock?.request('screen');
        if (!l) return;
        if (gone) void l.release().catch(() => undefined);
        else lock = l;
      } catch {
        /* nicht unterstützt oder vom Gerät abgelehnt */
      }
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => undefined);
      if (before) el.dataset.theme = before;
      else delete el.dataset.theme;
      document.title = title;
    };
  }, []);

  return code ? <RemoteScreen code={code} /> : <LocalScreen />;
}

/**
 * Spielbericht von der Schiedsrichterkarte: Der QR-Code auf der Karte führt hierher, mit Code,
 * Spielnummer und Kartenschlüssel. Die Schiedsrichterin oder der Schiedsrichter meldet für genau
 * dieses Spiel Ergebnis, Fairness je Mannschaft, die Besten und eine Bemerkung. Keine PIN:
 * Den Kartenschlüssel prüft die App der Turnierleitung, bevor sie etwas übernimmt.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { RawResult } from '../engine/types';
import { resultState, teamName } from '../engine/plan';
import { fmtTime } from '../engine/time';
import type { PlanRow } from '../engine/view';
import { Bib, Icon, Segmented } from '../ui/kit';
import { CheckDraw } from '../ui/fx';
import { ThemeSwitch } from '../ui/ThemeSwitch';
import { hasKeeper } from './inbox';
import { appBase, postReport, type CardReport, type PostResult } from './sync';
import { Banner, LoadingPage, Notice, PageHead, PageShell, Side, pairDefs, scoreLine, store, useLiveState, useRows, whyNotFinal } from './HelperView';
import './helper.css';
import './report.css';

type Cat = 'player' | 'keeper';
interface Best {
  team: number | null;
  /** Rückennummer als Text, damit das Feld leer sein darf */
  no: string;
  name: string;
}
interface Draft {
  raw: RawResult;
  fairness: (number | null)[];
  /** Fair-Play-Mannschaft des Spiels: 0 = erstgenannte, 1 = zweitgenannte */
  fairPick: 0 | 1 | null;
  best: Record<Cat, Best>;
  note: string;
  /** Was zuletzt erfolgreich gesendet wurde (JSON des Berichts), '' = noch nichts */
  sent: string;
  sentAt: number;
}

const NOTE_MAX = 400;
const CAT_TITLE: Record<Cat, string> = { player: 'Beste Spielerin / bester Spieler', keeper: 'Beste Torhüterin / bester Torwart' };
const EMPTY_BEST: Best = { team: null, no: '', name: '' };
/** Je Karte: Der Kartenschlüssel hängt am Spiel, ein neuer Plan mit derselben Spielnummer beginnt leer. */
const draftKey = (code: string, match: number, token: string) => `jtfo-turnierplaner:bericht:${code}:${match}:${token}`;

function emptyDraft(raw: RawResult): Draft {
  return { raw, fairness: [null, null], fairPick: null, best: { player: { ...EMPTY_BEST }, keeper: { ...EMPTY_BEST } }, note: '', sent: '', sentAt: 0 };
}

/** Gespeicherten Entwurf lesen; alles Unplausible fällt auf leer zurück. */
function loadDraft(code: string, match: number, token: string): Draft | null {
  try {
    const raw = store.get('local', draftKey(code, match, token));
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
    const best = (b: unknown): Best => {
      const o = (b ?? {}) as Partial<Best>;
      return { team: num(o.team, 11), no: typeof o.no === 'string' && /^\d{0,2}$/.test(o.no) ? o.no : '', name: typeof o.name === 'string' ? o.name.slice(0, 60) : '' };
    };
    return {
      raw: Array.isArray(d.raw) ? d.raw.slice(0, 12).map((v) => num(v, 999)) : [],
      fairness: [0, 1].map((i) => {
        const v = Array.isArray(d.fairness) ? d.fairness[i] : null;
        return typeof v === 'number' && v >= 1 && v <= 5 ? v : null;
      }),
      fairPick: d.fairPick === 0 || d.fairPick === 1 ? d.fairPick : null,
      best: { player: best(d.best?.player), keeper: best(d.best?.keeper) },
      note: typeof d.note === 'string' ? d.note.slice(0, NOTE_MAX) : '',
      sent: typeof d.sent === 'string' ? d.sent : '',
      sentAt: typeof d.sentAt === 'number' ? d.sentAt : 0,
    };
  } catch {
    return null;
  }
}

/** Nachgestellte leere Felder weg; ein leeres Ergebnis wird []. */
function trimRaw(raw: RawResult): RawResult {
  const out = raw.slice();
  while (out.length && (out[out.length - 1] === null || out[out.length - 1] === undefined)) out.pop();
  return out.map((v) => (typeof v === 'number' ? v : null));
}

const bestComplete = (b: Best) => b.team !== null && /^\d{1,2}$/.test(b.no);
const bestStarted = (b: Best) => b.team !== null || b.no !== '' || b.name.trim() !== '';

function failText(r: PostResult): string {
  if (r === 'missing') return 'Der Live-Modus ist gerade nicht aktiv. Gib die Karte bei der Turnierleitung ab; dein Bericht bleibt auf diesem Handy gespeichert.';
  if (r === 'slow') return 'Gerade kommen sehr viele Meldungen an. Versuch es in ein paar Sekunden noch einmal.';
  if (r === 'invalid') return 'Der Bericht passt nicht zu diesem Spiel. Lade die Seite neu oder gib die Karte bei der Turnierleitung ab.';
  return 'Keine Verbindung. Prüfe das Internet oder das WLAN deines Handys und sende noch einmal; deine Angaben bleiben stehen.';
}

/* ------------------------------------------------------------------ */
/* Bausteine                                                           */
/* ------------------------------------------------------------------ */

/** Fairness-Note 1 bis 5 für eine Mannschaft; erneutes Tippen löscht. */
function FairNotes({ id, team, value, onChange }: { id: string; team: string; value: number | null; onChange: (v: number | null) => void }) {
  const move = (e: KeyboardEvent<HTMLButtonElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = Math.max(1, Math.min(5, (value ?? 0) + d));
    onChange(next);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next - 1]?.focus();
  };
  return (
    <div>
      <p id={id} className="mb-1.5 font-semibold leading-snug" style={{ overflowWrap: 'anywhere' }}>
        {team}
      </p>
      <div className="rp-notes" role="radiogroup" aria-labelledby={id} aria-describedby="rp-fair-skala">
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <button key={n} type="button" role="radio" aria-checked={on} aria-label={`Note ${n}${n === 1 ? ', sehr fair' : n === 5 ? ', unfair' : ''}`} tabIndex={on || (value === null && n === 1) ? 0 : -1} className="fair-note num" data-on={on || undefined} onClick={() => onChange(on ? null : n)} onKeyDown={move}>
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Fair-Play-Mannschaft dieses Spiels: eine der beiden oder keine; erneutes Tippen hebt die Wahl auf. */
function FairPickChoice({ teams, value, onChange }: { teams: [string, string]; value: 0 | 1 | null; onChange: (v: 0 | 1 | null) => void }) {
  return (
    <fieldset className="hairline mt-4 pt-4">
      <legend className="sr-only">Fair-Play-Mannschaft dieses Spiels</legend>
      <p className="font-semibold leading-snug" aria-hidden="true">
        Fair-Play-Mannschaft dieses Spiels
      </p>
      <p id="rp-pick-hint" className="mt-1 text-sm text-ink-2">
        Freiwillig. Wer war die fairere Mannschaft? Zählt für die Fair-Play-Wertung.
      </p>
      <div className="rp-pick mt-3" role="radiogroup" aria-label="Fair-Play-Mannschaft dieses Spiels" aria-describedby="rp-pick-hint">
        {teams.map((t, i) => {
          const side = i as 0 | 1;
          const on = value === side;
          return (
            <button key={i} type="button" role="radio" aria-checked={on} className="rp-pick-btn" data-on={on || undefined} onClick={() => onChange(on ? null : side)}>
              <span className="rp-pick-mark" aria-hidden="true">
                {on && <Icon name="check" size={16} strokeWidth={3} />}
              </span>
              <span className="min-w-0 text-left" style={{ overflowWrap: 'anywhere' }}>
                {t}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Beste Spielerin / bester Spieler oder Torwart: eine der beiden Mannschaften, Rückennummer, Name. */
function BestPick({ cat, row, value, onChange, error }: { cat: Cat; row: PlanRow; value: Best; onChange: (b: Best) => void; error: string }) {
  const teams = [row.pair.ai, row.pair.bi];
  const at = teams.indexOf(value.team ?? -1);
  const move = (e: KeyboardEvent<HTMLButtonElement>, k: number) => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (k + d + 2) % 2;
    onChange({ ...value, team: teams[next] });
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };
  const p = `rp-${cat}`;
  return (
    <section className="panel p-4" aria-labelledby={`${p}-titel`}>
      <div className="flex items-start justify-between gap-3">
        <h2 id={`${p}-titel`} className="panel-h text-[1.4rem]">
          {CAT_TITLE[cat]}
        </h2>
        {bestStarted(value) && (
          <button type="button" className="btn btn-ghost btn-sm shrink-0" style={{ minHeight: 44 }} onClick={() => onChange({ ...EMPTY_BEST })} aria-label={`${CAT_TITLE[cat]}: Angaben löschen`}>
            Löschen
          </button>
        )}
      </div>
      <p id={`${p}-team`} className="field-label mb-2 mt-3">
        Mannschaft
      </p>
      <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby={`${p}-team`}>
        {teams.map((t, k) => (
          <button key={t} type="button" role="radio" aria-checked={value.team === t} tabIndex={at === k || (at < 0 && k === 0) ? 0 : -1} className="hp-tile" onClick={() => onChange({ ...value, team: t })} onKeyDown={(e) => move(e, k)}>
            <span className="hp-dot" aria-hidden="true">
              <Icon name="check" size={14} strokeWidth={3.4} />
            </span>
            <span style={{ overflowWrap: 'anywhere' }}>{teamName(row.tp, t)}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <label htmlFor={`${p}-nr`} className="field-label">
          Rückennummer
        </label>
        <label htmlFor={`${p}-name`} className="field-label">
          Name <span className="font-normal text-ink-3">(freiwillig)</span>
        </label>
        <input
          id={`${p}-nr`}
          name={`${p}-nr`}
          className="score hp-no"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={2}
          placeholder="–"
          value={value.no}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${p}-fehler` : undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange({ ...value, no: e.target.value.replace(/\D/g, '').slice(0, 2) })}
        />
        <span className="ctl block min-w-0 self-stretch">
          <input id={`${p}-name`} name={`${p}-name`} className="input h-full" type="text" autoComplete="off" maxLength={60} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
        </span>
      </div>
      <p id={`${p}-fehler`} className="mt-2 flex min-h-5 items-start gap-2 text-sm font-medium" role="status" style={{ color: 'var(--bad)' }}>
        {error && (
          <>
            <span className="mt-px shrink-0">
              <Icon name="alert" size={16} />
            </span>
            <span>{error}</span>
          </>
        )}
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Die Seite                                                           */
/* ------------------------------------------------------------------ */

export function ReportApp({ code, match, token }: { code: string; match: number; token: string }) {
  const [draft, setDraftState] = useState<Draft | null>(() => loadDraft(code, match, token));
  const [view, setView] = useState<'form' | 'done'>(() => (draft?.sent ? 'done' : 'form'));
  // Nach dem Senden regelmäßig nachsehen, ob die Turnierleitung den Bericht übernommen hat
  const { state, phase, refresh } = useLiveState(code, view === 'done' ? 5000 : null);
  const rows = useRows(state);
  const row = useMemo(() => rows.find((r) => r.nr === match) ?? null, [rows, match]);

  const setDraft = (d: Draft) => {
    setDraftState(d);
    store.set('local', draftKey(code, match, token), JSON.stringify(d));
  };

  // Erster Stand: Liegt schon ein Ergebnis vor, wird es vorbelegt
  const known = row && state ? state.results[row.m.id] : undefined;
  const knownValid = !!row && !!known && resultState(row.tp, row.m, known) === 'valid';
  useEffect(() => {
    if (!row || draft) return;
    setDraftState(emptyDraft(knownValid && known ? known.slice() : []));
  }, [row, draft, knownValid, known]);

  const [decider, setDecider] = useState(false);
  const [tab, setTab] = useState(0);
  const [problem, setProblem] = useState('');
  const [errors, setErrors] = useState<Record<Cat, string>>({ player: '', keeper: '' });
  const [sending, setSending] = useState(false);
  const [fail, setFail] = useState<PostResult | null>(null);
  const resultRef = useRef<HTMLElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  // Zurück im Netz: einen gescheiterten Versuch gleich wiederholen
  const retryRef = useRef<() => void>(() => {});
  useEffect(() => {
    const on = () => {
      if (fail === 'error') retryRef.current();
    };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [fail]);

  useEffect(() => {
    if (view === 'done') doneRef.current?.focus();
  }, [view]);

  if (phase === 'loading' && !state) return <LoadingPage label="Spiel wird geladen …" />;
  if (!state || !row) {
    if (phase === 'missing') return <Notice title="Dieser Code ist nicht aktiv." text="Die Turnierleitung hat den Live-Modus beendet oder noch nicht gestartet. Füll die Karte von Hand aus und gib sie bei der Turnierleitung ab." action={{ label: 'Noch einmal versuchen', run: refresh }} />;
    if (phase === 'offline' && !state) return <Notice tone="bad" title="Keine Verbindung." text="Prüfe das Internet oder das WLAN deines Handys. Die Seite versucht es erneut, sobald du auf den Knopf tippst." action={{ label: 'Noch einmal versuchen', run: refresh }} />;
    return <Notice title="Spiel nicht gefunden." text={`Spiel ${match} gibt es im aktuellen Plan nicht. Gib die Karte bei der Turnierleitung ab.`} action={{ label: 'Neu laden', run: refresh }} />;
  }

  const open = row.pair.ai < 0 || row.pair.bi < 0;
  const d = draft ?? emptyDraft([]);
  const raw = d.raw;
  const pairs = pairDefs(row, raw, decider);
  const active = pairs[Math.min(tab, pairs.length - 1)];
  const goals = row.tp.rules.sport.scoring === 'goals';
  const cats: Cat[] = hasKeeper(row.tp.cfg.sport) ? ['player', 'keeper'] : ['player'];
  const head = `Spiel ${row.nr}, ${row.pair.a} gegen ${row.pair.b}`;

  const setRaw = (index: number) => (value: number | null) => {
    const next = raw.slice();
    while (next.length <= Math.max(index, active.i + 1)) next.push(null);
    next[index] = value;
    const other = index === active.i ? active.i + 1 : active.i;
    if (value !== null && next[other] == null) next[other] = 0;
    if (goals && next[0] !== next[1]) next.length = 2;
    setProblem('');
    setFail(null);
    setDraft({ ...d, raw: next });
  };

  const buildReport = (): CardReport | null => {
    const why = whyNotFinal(row, raw);
    const err: Record<Cat, string> = { player: '', keeper: '' };
    cats.forEach((c) => {
      const b = d.best[c];
      if (bestStarted(b) && !bestComplete(b)) err[c] = b.team === null ? 'Wähle die Mannschaft oder lösche die Angaben.' : 'Trag die Rückennummer ein (0 bis 99) oder lösche die Angaben.';
    });
    setErrors(err);
    if (why) {
      setProblem(why === 'Trag zuerst einen Stand ein.' ? 'Trag zuerst das Ergebnis ein.' : why);
      if (goals && row.m.phase === 'ko' && raw[0] != null && raw[0] === raw[1]) {
        setDecider(true);
        setTab(1);
      }
      resultRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return null;
    }
    if (err.player || err.keeper) return null;
    const best: CardReport['best'] = {};
    cats.forEach((c) => {
      const b = d.best[c];
      if (bestComplete(b)) best[c] = { team: b.team as number, no: Number(b.no), name: b.name.trim().slice(0, 60) };
    });
    return { matchId: row.m.id, matchNr: row.nr, token, raw: trimRaw(raw), fairness: d.fairness.slice(0, 2), fairPick: d.fairPick, best, note: d.note.trim().slice(0, NOTE_MAX) };
  };

  const send = async () => {
    if (sending) return;
    const report = buildReport();
    if (!report) return;
    setSending(true);
    setFail(null);
    const r = await postReport(appBase(), code, report);
    setSending(false);
    if (r === 'ok') {
      setDraft({ ...d, sent: JSON.stringify(report), sentAt: Date.now() });
      setView('done');
    } else setFail(r);
  };
  retryRef.current = () => void send();

  /* ---------------- Bestätigung ---------------- */
  if (view === 'done') {
    let sent: CardReport | null = null;
    try {
      sent = d.sent ? (JSON.parse(d.sent) as CardReport) : null;
    } catch {
      sent = null;
    }
    const taken = !!sent?.raw && !!state.results[row.m.id] && JSON.stringify(trimRaw(state.results[row.m.id])) === JSON.stringify(sent.raw);
    const when = d.sentAt ? new Date(d.sentAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
    return (
      <PageShell label="Spielbericht">
        <PageHead eyebrow="Spielbericht" title={`Spiel ${row.nr}`} sub={`${row.pair.a} gegen ${row.pair.b}`} />
        <section className="panel p-5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--accent)', color: 'var(--on-accent)', boxShadow: 'inset 0 0 0 1px var(--accent-edge, transparent)' }}>
              <CheckDraw size={26} />
            </span>
            <h2 ref={doneRef} tabIndex={-1} className="panel-h text-[1.6rem] leading-tight outline-none">
              An die Turnierleitung übermittelt
            </h2>
          </div>
          <p className="mt-2 text-sm text-ink-2" role="status">
            {taken ? 'Von der Turnierleitung übernommen.' : `Gesendet${when ? ` um ${when} Uhr` : ''}. Die Turnierleitung übernimmt den Bericht, solange ihr Planer geöffnet ist.`}
          </p>
          {sent && (
            <dl className="rp-sum mt-4">
              <dt>Ergebnis</dt>
              <dd className="num">{scoreLine(row, sent.raw ?? []) || '–'}</dd>
              <dt>Fairness</dt>
              <dd>
                {row.pair.a}: {sent.fairness[0] ?? '–'} · {row.pair.b}: {sent.fairness[1] ?? '–'}
              </dd>
              <dt>Fair-Play</dt>
              <dd>{sent.fairPick === 0 ? row.pair.a : sent.fairPick === 1 ? row.pair.b : '–'}</dd>
              {cats.map((c) => {
                const b = sent?.best[c];
                return [
                  <dt key={`${c}-t`}>{c === 'player' ? 'Beste/r' : 'Torwart'}</dt>,
                  <dd key={`${c}-d`}>{b ? `Nr. ${b.no}, ${teamName(row.tp, b.team)}${b.name ? `, ${b.name}` : ''}` : '–'}</dd>,
                ];
              })}
              {sent.note && (
                <>
                  <dt>Bemerkung</dt>
                  <dd className="font-normal">{sent.note}</dd>
                </>
              )}
            </dl>
          )}
          <button type="button" className="btn btn-ghost mt-5 w-full" onClick={() => setView('form')}>
            <Icon name="reset" size={18} />
            Bericht ändern
          </button>
        </section>
        <p className="mt-4 text-sm text-ink-3">Ein geänderter Bericht ersetzt den alten. Die Turnierleitung kann alles korrigieren.</p>
        <div className="mt-8 flex justify-center">
          <ThemeSwitch labels />
        </div>
      </PageShell>
    );
  }

  /* ---------------- Formular ---------------- */
  return (
    <PageShell label="Spielbericht">
      <PageHead eyebrow="Spielbericht" title={`Spiel ${row.nr}`} />
      <section className="panel p-4" aria-label="Spiel">
        <div className="flex items-center gap-3">
          <span className="display num text-[1.8rem] leading-none">{fmtTime(row.item.start)}</span>
          <Bib index={row.tp.index} size={30} label={row.tp.label} />
          <span className="min-w-0 text-sm leading-snug text-ink-2">
            <span className="block font-semibold text-ink">{row.courtLabel}</span>
            <span className="block" style={{ overflowWrap: 'anywhere' }}>
              {row.tp.label}, {row.m.label}
            </span>
          </span>
        </div>
        <p className="mt-3 text-[1.0625rem] font-semibold leading-snug" style={{ overflowWrap: 'anywhere' }}>
          {row.pair.a} <span className="font-normal text-ink-3">gegen</span> {row.pair.b}
        </p>
      </section>

      {open ? (
        <div className="mt-4">
          <Banner tone="warn">Die Gegner stehen noch nicht fest. Sobald die Spiele davor gewertet sind, geht es hier weiter.</Banner>
          <button type="button" className="btn btn-ghost mt-3 w-full" onClick={refresh}>
            <Icon name="reset" size={18} />
            Neu laden
          </button>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {d.sent && <Banner tone="info">Du hast schon einen Bericht gesendet. Sendest du erneut, ersetzt er den alten.</Banner>}
          {knownValid && !d.sent && <Banner tone="info">Ein Ergebnis liegt der Turnierleitung schon vor; es ist hier eingetragen. Ändere es nur, wenn es nicht stimmt.</Banner>}

          <section ref={resultRef} className="panel p-4" aria-labelledby="rp-ergebnis">
            <h2 id="rp-ergebnis" className="panel-h text-[1.4rem]">
              Ergebnis
            </h2>
            {pairs.length > 1 && <Segmented className="mt-3 w-full" label="Welcher Teil des Ergebnisses" value={String(Math.min(tab, pairs.length - 1))} options={pairs.map((p, k) => ({ value: String(k), label: p.tab ?? p.what, title: p.what }))} onChange={(v) => setTab(Number(v))} />}
            {active.tab && <p className="mt-3 text-sm font-semibold text-ink-2">{active.what}</p>}
            <div className={`${active.tab ? 'mt-2' : 'mt-4'} flex flex-col gap-4`} role="group" aria-label={`${active.what}, ${head}`}>
              <Side id={`rp-${active.i}`} name={row.pair.a} what={active.what} value={raw[active.i]} onChange={setRaw(active.i)} locked={false} />
              <Side id={`rp-${active.i + 1}`} name={row.pair.b} what={active.what} value={raw[active.i + 1]} onChange={setRaw(active.i + 1)} locked={false} />
            </div>
            {pairs.length > 1 && scoreLine(row, raw) && (
              <p className="mt-3 text-sm text-ink-2">
                Gesamt: <span className="num font-semibold text-ink">{scoreLine(row, raw)}</span>
              </p>
            )}
            <p className={`flex items-start gap-2 text-sm font-medium ${problem ? 'mt-3' : ''}`} role="status" style={{ color: 'var(--bad)' }}>
              {problem && (
                <>
                  <span className="mt-px shrink-0">
                    <Icon name="alert" size={16} />
                  </span>
                  <span>{problem}</span>
                </>
              )}
            </p>
          </section>

          <section className="panel p-4" aria-labelledby="rp-fair">
            <h2 id="rp-fair" className="panel-h text-[1.4rem]">
              Fairness
            </h2>
            <p id="rp-fair-skala" className="mt-1 text-sm text-ink-2">
              Note je Mannschaft: 1 sehr fair, 5 unfair.
            </p>
            <div className="mt-3 flex flex-col gap-4">
              {[row.pair.a, row.pair.b].map((team, side) => (
                <FairNotes
                  key={side}
                  id={`rp-fair-${side}`}
                  team={team}
                  value={d.fairness[side] ?? null}
                  onChange={(v) => {
                    const fairness = d.fairness.slice(0, 2);
                    fairness[side] = v;
                    setDraft({ ...d, fairness });
                  }}
                />
              ))}
            </div>
            <FairPickChoice teams={[row.pair.a, row.pair.b]} value={d.fairPick} onChange={(fairPick) => setDraft({ ...d, fairPick })} />
          </section>

          {cats.map((c) => (
            <BestPick
              key={c}
              cat={c}
              row={row}
              value={d.best[c]}
              error={errors[c]}
              onChange={(b) => {
                setErrors((e) => ({ ...e, [c]: '' }));
                setDraft({ ...d, best: { ...d.best, [c]: b } });
              }}
            />
          ))}

          <section className="panel p-4" aria-labelledby="rp-bem">
            <h2 id="rp-bem" className="panel-h text-[1.4rem]">
              <label htmlFor="rp-note">Bemerkung</label>
            </h2>
            <p id="rp-note-hint" className="mt-1 text-sm text-ink-2">
              Freiwillig: Verwarnungen, Verletzungen, Proteste.
            </p>
            <textarea id="rp-note" name="rp-note" className="rp-note mt-3" maxLength={NOTE_MAX} aria-describedby="rp-note-hint rp-note-count" value={d.note} onChange={(e) => setDraft({ ...d, note: e.target.value.slice(0, NOTE_MAX) })} />
            <p id="rp-note-count" className="mt-1 text-right text-xs text-ink-3">
              {d.note.length} von {NOTE_MAX} Zeichen
            </p>
          </section>

          <div>
            <p className="mb-3 flex min-h-5 items-start gap-2 text-sm font-medium" role="status" style={{ color: 'var(--bad)' }}>
              {fail && (
                <>
                  <span className="mt-px shrink-0">
                    <Icon name="alert" size={16} />
                  </span>
                  <span>{failText(fail)}</span>
                </>
              )}
            </p>
            <button type="button" className="btn btn-primary w-full" aria-busy={sending || undefined} aria-disabled={sending || undefined} onClick={() => void send()}>
              <Icon name="check" size={18} strokeWidth={2.6} />
              {sending ? 'Wird gesendet …' : fail ? 'Noch einmal senden' : d.sent ? 'Geänderten Bericht senden' : 'Bericht senden'}
            </button>
            {d.sent && (
              <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setView('done')}>
                Zurück zur Bestätigung
              </button>
            )}
          </div>
        </div>
      )}

      <p className="mt-6 text-sm text-ink-3">Die Turnierleitung übernimmt den Bericht, solange ihr Planer geöffnet ist. Sie kann alles korrigieren.</p>
      <div className="mt-8 flex justify-center">
        <ThemeSwitch labels />
      </div>
    </PageShell>
  );
}

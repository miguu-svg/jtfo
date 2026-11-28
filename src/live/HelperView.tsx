/**
 * Helfer-Eingabe am Feld: Wer die PIN der Turnierleitung kennt, meldet von hier aus Zwischenstände
 * und Endstände der Spiele eines Feldes. Die Wahrheit liegt bei der Turnierleitung: Diese Seite
 * sendet ihre Eingaben, holt den Stand alle fünf Sekunden und zeigt, ob sie angekommen sind.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import type { AppState, RawResult } from '../engine/types';
import { planTournaments, resolvePlan, resultSlots, resultState, resultText } from '../engine/plan';
import { buildSchedule } from '../engine/scheduler';
import { planRows, type PlanRow } from '../engine/view';
import { fmtDate, fmtTime } from '../engine/time';
import { Bib, Icon, Segmented, Select } from '../ui/kit';
import { fromLiveState } from './snapshot';
import { appBase, helperHello, postScore, pullLive, type PostResult } from './sync';
import './helper.css';

/* ------------------------------------------------------------------ */
/* Gemeinsames für die Handy-Seiten (auch Abstimmung)                  */
/* ------------------------------------------------------------------ */

/** Speicher, der auch fehlen darf (privates Fenster, gesperrte Seitendaten). */
export const store = {
  get(area: 'local' | 'session', key: string): string | null {
    try {
      return (area === 'local' ? window.localStorage : window.sessionStorage).getItem(key);
    } catch {
      return null;
    }
  },
  set(area: 'local' | 'session', key: string, value: string | null): void {
    try {
      const s = area === 'local' ? window.localStorage : window.sessionStorage;
      if (value === null) s.removeItem(key);
      else s.setItem(key, value);
    } catch {
      /* ohne Speicher weiter */
    }
  },
};

/** Seitenrahmen der Handy-Seiten: Hallenlicht-Hintergrund, schmale Spalte. */
export function PageShell({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="relative min-h-[100dvh]">
      <div className="backdrop" aria-hidden="true" />
      <main className="relative z-10 mx-auto w-full max-w-[560px] px-4 pb-16 pt-5" aria-label={label} style={{ paddingBottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}>
        {children}
      </main>
    </div>
  );
}

/** Kopf der Handy-Seiten: farbige Marke, kleine Zeile, großer Titel. */
export function PageHead({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <header className="mb-5">
      <span className="flex items-center gap-2.5 text-sm font-semibold text-ink-2">
        <span className="flex gap-[3px]" aria-hidden="true">
          {['#0081c8', '#fcb131', 'var(--ink)', '#00a651', '#ee334e'].map((c) => (
            <span key={c} className="h-4 w-[5px] -skew-x-12 rounded-[2px]" style={{ background: c }} />
          ))}
        </span>
        {eyebrow}
      </span>
      <h1 className="display mt-2 text-[2.3rem] leading-[0.98]" style={{ overflowWrap: 'anywhere' }}>
        {title}
      </h1>
      {sub && <p className="mt-1.5 text-ink-2">{sub}</p>}
    </header>
  );
}

export function Notice({ title, text, action, tone = 'info' }: { title: string; text: string; action?: { label: string; run: () => void }; tone?: 'info' | 'bad' }) {
  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <div className="backdrop" aria-hidden="true" />
      <div className="panel relative z-10 w-full max-w-md p-7" role="status">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-3" style={{ color: tone === 'bad' ? 'var(--bad)' : 'var(--ink-2)' }}>
          <Icon name={tone === 'bad' ? 'alert' : 'info'} size={24} />
        </span>
        <h1 className="display mt-4 text-[2.1rem] leading-none">{title}</h1>
        <p className="mt-2 text-ink-2">{text}</p>
        {action && (
          <button type="button" className="btn btn-primary mt-5" onClick={action.run}>
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}

export function LoadingPage({ label }: { label: string }) {
  return (
    <div className="relative min-h-[100dvh]">
      <div className="backdrop" aria-hidden="true" />
      <div className="relative z-10 mx-auto w-full max-w-[560px] px-4 pt-6" aria-busy="true" aria-label={label}>
        <div className="skeleton h-5 w-40 rounded-full" />
        <div className="skeleton mt-4 h-11 w-3/4 rounded-[12px]" />
        <div className="skeleton mt-2 h-5 w-1/2 rounded-[8px]" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton mt-4 h-28 rounded-[20px]" style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}

/** Hinweisstreifen innerhalb einer Seite. */
export function Banner({ tone, children }: { tone: 'warn' | 'bad' | 'info'; children: ReactNode }) {
  const color = tone === 'bad' ? 'var(--bad)' : tone === 'warn' ? 'var(--warn)' : 'var(--ink-2)';
  return (
    <p className="inset flex items-start gap-2.5 px-3.5 py-3 text-sm font-medium" style={{ color, borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}>
      <span className="mt-px shrink-0">
        <Icon name={tone === 'info' ? 'info' : 'alert'} size={18} />
      </span>
      <span className="text-ink">{children}</span>
    </p>
  );
}

export type LivePhase = 'loading' | 'ok' | 'missing' | 'offline';

/**
 * Holt den Stand der Turnierleitung. Mit everyMs regelmäßig, sonst einmal (refresh holt erneut).
 * Der letzte gute Stand bleibt stehen, wenn die Verbindung abreißt.
 */
export function useLiveState(code: string, everyMs: number | null): { state: AppState | null; phase: LivePhase; refresh: () => void } {
  const base = appBase();
  const [state, setState] = useState<AppState | null>(null);
  const [phase, setPhase] = useState<LivePhase>('loading');
  const rev = useRef<number | undefined>(undefined);
  const tickRef = useRef<() => void>(() => {});

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let busy = false;
    const tick = async () => {
      window.clearTimeout(timer);
      if (!busy && document.visibilityState === 'visible') {
        busy = true;
        const res = await pullLive(base, code, rev.current);
        busy = false;
        if (!alive) return;
        if (res.status === 'ok') {
          rev.current = res.env.rev;
          setState(fromLiveState(res.env.state));
          setPhase('ok');
        } else if (res.status === 'unchanged') setPhase('ok');
        else if (res.status === 'missing') {
          rev.current = undefined;
          setPhase('missing');
        } else setPhase('offline');
      }
      if (everyMs) timer = window.setTimeout(tick, everyMs);
    };
    tickRef.current = () => void tick();
    const wake = () => {
      if (document.visibilityState === 'visible') void tick();
    };
    void tick();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [base, code, everyMs]);

  const refresh = useCallback(() => tickRef.current(), []);
  return { state, phase, refresh };
}

/** Zeitplan und Paarungen aus einem Stand – dieselbe Rechnung wie in der App der Turnierleitung. */
export function useRows(state: AppState | null): PlanRow[] {
  return useMemo(() => {
    if (!state) return [];
    const plans = planTournaments(state);
    const schedule = buildSchedule(state.venue, plans, state.plan);
    const resolved = plans.map((tp) => resolvePlan(tp, state.results, state.manual[tp.cfg.id]));
    return planRows(state.venue, plans, schedule, resolved);
  }, [state]);
}

/* ------------------------------------------------------------------ */
/* Eingaben, die noch unterwegs sind                                   */
/* ------------------------------------------------------------------ */

interface Edit {
  raw: RawResult;
  final: boolean;
  /** Zeitpunkt der letzten Änderung; 0 = sofort senden */
  changedAt: number;
  sentAt: number;
  /** Wann dieser Stand zum ersten Mal beim Server ankam; 0 = noch nie */
  firstSentAt: number;
  tries: number;
  state: 'wait' | 'sending' | 'sent' | 'failed';
}
type Edits = Record<string, Edit>;

const DEBOUNCE_MS = 800;
const RETRY_MS = 5000;
/** Nach so vielen Millisekunden ohne Bestätigung geht die Eingabe erneut raus. */
const RESEND_MS = 15_000;
/** Ab hier sagt die Seite, dass die Turnierleitung den Stand noch nicht übernommen hat. */
const LATE_MS = 25_000;

/** Ergebnis ohne Lücken am Ende, damit sich zwei Stände vergleichen lassen. */
function trim(raw: RawResult | undefined): RawResult {
  const out = (raw ?? []).map((v) => (typeof v === 'number' ? v : null));
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}
const same = (a: RawResult | undefined, b: RawResult | undefined) => {
  const x = trim(a);
  const y = trim(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

const pinKey = (code: string) => `jtfo-turnierplaner:helfer-pin:${code}`;
const courtKey = (code: string) => `jtfo-turnierplaner:helfer-feld:${code}`;
const editsKey = (code: string) => `jtfo-turnierplaner:helfer-offen:${code}`;

function loadEdits(code: string): Edits {
  try {
    const raw = store.get('session', editsKey(code));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, { raw?: unknown; final?: unknown }>;
    const out: Edits = {};
    Object.keys(parsed ?? {}).forEach((id) => {
      const e = parsed[id];
      if (!e || !Array.isArray(e.raw) || e.raw.length > 12) return;
      out[id] = { raw: e.raw.map((v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 999 ? v : null)), final: e.final === true, changedAt: 0, sentAt: 0, firstSentAt: 0, tries: 0, state: 'wait' };
    });
    return out;
  } catch {
    return {};
  }
}

/* ------------------------------------------------------------------ */
/* Anmeldung                                                           */
/* ------------------------------------------------------------------ */

const PIN_OK = /^[0-9A-Za-z]{4,12}$/;

function pinMessage(r: PostResult): string {
  if (r === 'bad_pin') return 'Diese PIN stimmt nicht. Frag die Turnierleitung nach der aktuellen Helfer-PIN.';
  if (r === 'slow') return 'Zu viele Versuche. Warte eine Minute und versuch es dann noch einmal.';
  if (r === 'missing') return 'Dieser Code ist gerade nicht aktiv. Die Turnierleitung muss „Live“ eingeschaltet haben.';
  return 'Keine Verbindung zum Live-Server. Prüfe das Internet oder das WLAN dieses Geräts.';
}

function Login({ code, title, sub, note, onDone }: { code: string; title: string; sub: string; note: string; onDone: (pin: string) => void }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(note);
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);

  const submit = async (value: string) => {
    if (sending.current) return;
    if (!PIN_OK.test(value)) {
      setError('Die PIN hat sechs Ziffern.');
      input.current?.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    setError('');
    const res = await helperHello(appBase(), code, value);
    sending.current = false;
    setBusy(false);
    if (res === 'ok') onDone(value);
    else {
      setError(pinMessage(res));
      if (res === 'bad_pin') setPin('');
      input.current?.focus();
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(pin);
  };

  return (
    <PageShell label="Anmeldung für Helferinnen und Helfer">
      <PageHead eyebrow="Spielstände eintragen" title={title} sub={sub} />
      <form className="panel p-5" onSubmit={onSubmit} noValidate>
        <label htmlFor="helfer-pin" className="panel-h block text-[1.45rem]">
          Helfer-PIN
        </label>
        <p id="helfer-pin-hilfe" className="mt-1 text-sm text-ink-2">
          Sechs Ziffern. Du bekommst sie von der Turnierleitung.
        </p>
        <div className="ctl mt-4">
          <input
            ref={input}
            id="helfer-pin"
            name="pin"
            className="score hp-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            enterKeyHint="go"
            maxLength={12}
            autoFocus
            value={pin}
            aria-describedby={`helfer-pin-hilfe${error ? ' helfer-pin-fehler' : ''}`}
            aria-invalid={error && !busy ? true : undefined}
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 12);
              setPin(v);
              // sechs Ziffern getippt: gleich prüfen
              if (/^\d{6}$/.test(v) && v !== pin) void submit(v);
            }}
          />
        </div>
        <p id="helfer-pin-fehler" className="mt-3 flex min-h-6 items-start gap-2 text-sm font-medium" role="status" style={{ color: 'var(--bad)' }}>
          {error && !busy && (
            <>
              <span className="mt-px shrink-0">
                <Icon name="alert" size={16} />
              </span>
              <span>{error}</span>
            </>
          )}
          {busy && (
            <span className="hp-status text-ink-2">
              <span className="hp-spin" aria-hidden="true" />
              PIN wird geprüft …
            </span>
          )}
        </p>
        <button type="submit" className="btn btn-primary mt-2 w-full" aria-disabled={busy || undefined}>
          Anmelden
          <Icon name="right" size={18} />
        </button>
      </form>
      <p className="mt-5 text-sm text-ink-3">Mit der Anmeldung trägst du Zwischen- und Endstände für die Spiele eines Feldes ein. Tabellen und Platzierungen rechnet die Turnierleitung.</p>
    </PageShell>
  );
}

/* ------------------------------------------------------------------ */
/* Ein Spiel eintragen                                                 */
/* ------------------------------------------------------------------ */

interface PairDef {
  /** Index des ersten Werts im Rohergebnis */
  i: number;
  /** Wort für die Beschriftung, z. B. "Körbe", "1. Satz", "Siebenmeterwerfen" */
  what: string;
  /** Kurzes Wort für den Reiter, falls das lange nicht passt */
  tab?: string;
}

/** Welche Zahlenpaare dieses Spiel hat: Tore/Körbe, Sätze, Badminton-Summen, im KO der Entscheid. */
function pairDefs(row: PlanRow, raw: RawResult, decider: boolean): PairDef[] {
  const tp = row.tp;
  const type = tp.rules.sport.scoring;
  const ko = row.m.phase === 'ko';
  if (type === 'sets') return Array.from({ length: resultSlots(tp, ko) / 2 }, (_, s) => ({ i: s * 2, what: `${s + 1}. Satz` }));
  // lange Wörter ("Spielpunkte") passen nicht in drei Reiter: dort steht die Kurzform, das Wort darunter
  if (type === 'agg') return tp.rules.sport.levels.map((lv, k) => ({ i: k * 2, what: lv.name, ...(lv.name.length > 8 ? { tab: lv.short } : {}) }));
  const out: PairDef[] = [{ i: 0, what: tp.rules.sport.levels[0]?.name ?? 'Stand' }];
  // Der Entscheid kommt erst dazu, wenn ein Gleichstand als Endstand gemeldet werden soll (nicht schon bei 0:0)
  if (ko && raw[0] != null && raw[0] === raw[1] && (decider || raw[2] != null || raw[3] != null)) out.push({ i: 2, what: tp.rules.sport.manualLabel, tab: 'Entscheid' });
  return out;
}

/** Kurzer Text eines Stands, auch wenn er noch nicht gültig ist: "12:9", "25:20, 11:8". */
function scoreLine(row: PlanRow, raw: RawResult): string {
  const valid = resultText(row.tp, row.m, raw);
  if (valid) return valid;
  const parts: string[] = [];
  for (let i = 0; i + 1 < Math.max(raw.length, 2); i += 2) {
    if (raw[i] == null && raw[i + 1] == null) continue;
    parts.push(`${raw[i] ?? 0}:${raw[i + 1] ?? 0}`);
  }
  return parts.join(', ');
}

function whyNotFinal(row: PlanRow, raw: RawResult): string {
  const st = resultState(row.tp, row.m, raw);
  if (st === 'valid') return '';
  if (st === 'empty') return 'Trag zuerst einen Stand ein.';
  if (st === 'invalid') return row.m.phase === 'ko' ? `Unentschieden: In der Finalrunde braucht es einen Sieger. Trag das Ergebnis aus „${row.tp.rules.sport.manualLabel}“ ein.` : 'Ein Unentschieden ist nach den Regeln dieses Turniers nicht möglich. Prüf den Stand.';
  if (row.tp.rules.sport.scoring === 'sets') return `Noch nicht vollständig: Es braucht ${row.tp.rules.params.setsToWin} Gewinnsätze.`;
  return 'Noch nicht vollständig: Es fehlen Angaben.';
}

type SendState = 'none' | 'sending' | 'late' | 'failed' | 'arrived';

function Status({ s }: { s: SendState }) {
  const map: Record<SendState, { text: string; color: string; icon: ReactNode }> = {
    none: { text: '', color: 'var(--ink-3)', icon: null },
    sending: { text: 'wird gesendet …', color: 'var(--ink-2)', icon: <span className="hp-spin" aria-hidden="true" /> },
    late: { text: 'noch nicht bei der Turnierleitung – neuer Versuch', color: 'var(--warn)', icon: <Icon name="clock" size={16} /> },
    failed: { text: 'nicht gesendet – neuer Versuch', color: 'var(--bad)', icon: <Icon name="alert" size={16} /> },
    arrived: { text: 'bei der Turnierleitung angekommen', color: 'color-mix(in srgb, var(--ok) 72%, var(--ink))', icon: <Icon name="check" size={16} strokeWidth={3} /> },
  };
  const m = map[s];
  return (
    <span className="hp-status" role="status" style={{ color: m.color }}>
      {m.icon}
      {m.text}
    </span>
  );
}

function Side({ id, name, what, value, onChange, locked }: { id: string; name: string; what: string; value: number | null | undefined; onChange: (v: number | null) => void; locked: boolean }) {
  const v = typeof value === 'number' ? value : null;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold leading-snug" style={{ overflowWrap: 'anywhere' }}>
        {name}
      </label>
      <div className="flex items-center gap-2.5">
        <button type="button" className="hp-step" aria-label={`${what} ${name}: eins weniger`} aria-disabled={locked || !v || undefined} onClick={() => !locked && v && onChange(v - 1)}>
          <Icon name="minus" size={26} strokeWidth={2.6} />
        </button>
        <input
          id={id}
          name={id}
          className="score hp-num"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={3}
          disabled={locked}
          aria-label={`${what} ${name}`}
          value={v ?? ''}
          placeholder="–"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
            onChange(digits === '' ? null : Number(digits));
          }}
        />
        <button type="button" className="hp-step hp-step-plus" aria-label={`${what} ${name}: eins mehr`} aria-disabled={locked || (v ?? 0) >= 999 || undefined} onClick={() => !locked && (v ?? 0) < 999 && onChange((v ?? 0) + 1)}>
          <Icon name="plus" size={26} strokeWidth={2.6} />
        </button>
      </div>
    </div>
  );
}

function MatchCard({
  row,
  raw,
  final,
  send,
  running,
  onChange,
  onFinal,
  onReopen,
  onNext,
}: {
  row: PlanRow;
  raw: RawResult;
  final: boolean;
  send: SendState;
  running: boolean;
  onChange: (raw: RawResult) => void;
  onFinal: () => void;
  onReopen: () => void;
  onNext: (() => void) | null;
}) {
  const [decider, setDecider] = useState(false);
  const pairs = pairDefs(row, raw, decider);
  const [tab, setTab] = useState(0);
  const [problem, setProblem] = useState('');
  const active = pairs[Math.min(tab, pairs.length - 1)];
  const open = row.pair.ai < 0 || row.pair.bi < 0;
  const goals = row.tp.rules.sport.scoring === 'goals';
  const head = `Spiel ${row.nr}, ${row.pair.a} gegen ${row.pair.b}`;

  // Der Hinweis gilt dem Stand, zu dem er entstand
  useEffect(() => setProblem(''), [raw.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (index: number) => (value: number | null) => {
    const next = raw.slice();
    while (next.length <= Math.max(index, active.i + 1)) next.push(null);
    next[index] = value;
    // Wer eine Seite einträgt, meint beim Gegner 0 – kein halber Stand
    const other = index === active.i ? active.i + 1 : active.i;
    if (value !== null && next[other] == null) next[other] = 0;
    // Kein Gleichstand mehr: Ein früher eingetragener Entscheid gilt nicht weiter
    if (goals && next[0] !== next[1]) next.length = 2;
    onChange(next);
  };

  const confirm = () => {
    const why = whyNotFinal(row, raw);
    if (why) {
      setProblem(why);
      // Gleichstand in der Finalrunde: gleich zum Entscheid wechseln
      if (goals && row.m.phase === 'ko' && raw[0] != null && raw[0] === raw[1]) {
        setDecider(true);
        setTab(1);
      }
      return;
    }
    setProblem('');
    onFinal();
  };

  return (
    <section className="panel p-4" aria-label={head}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="display num text-[1.7rem] leading-none">{fmtTime(row.item.start)}</span>
          <Bib index={row.tp.index} size={30} label={row.tp.label} />
          <span className="min-w-0 text-sm leading-snug text-ink-2">
            <span className="block truncate font-semibold text-ink">Spiel {row.nr}</span>
            <span className="block">
              {row.tp.short}, {row.m.label}
            </span>
          </span>
        </div>
        <span className={`chip shrink-0 ${final ? 'chip-ok' : running ? 'chip-check' : 'chip-src'}`}>{final ? 'Endstand' : running ? 'läuft' : 'offen'}</span>
      </div>

      {open ? (
        <p className="mt-4 text-ink-2">
          {row.pair.a} gegen {row.pair.b}. Die Gegner stehen fest, sobald die Spiele davor gewertet sind.
        </p>
      ) : (
        <>
          {pairs.length > 1 && <Segmented className="mt-4 w-full" label="Welcher Teil des Ergebnisses" value={String(Math.min(tab, pairs.length - 1))} options={pairs.map((p, k) => ({ value: String(k), label: p.tab ?? p.what, title: p.what }))} onChange={(v) => setTab(Number(v))} />}
          {active.tab && <p className="mt-3 text-sm font-semibold text-ink-2">{active.what}</p>}
          <div className={`${active.tab ? 'mt-2' : 'mt-4'} flex flex-col gap-4`} role="group" aria-label={`${active.what}, ${head}`}>
            <Side id={`hp-${row.m.id}-${active.i}`} name={row.pair.a} what={active.what} value={raw[active.i]} onChange={set(active.i)} locked={final} />
            <Side id={`hp-${row.m.id}-${active.i + 1}`} name={row.pair.b} what={active.what} value={raw[active.i + 1]} onChange={set(active.i + 1)} locked={final} />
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

          <div className="mt-3 flex min-h-6 items-center">
            <Status s={send} />
          </div>

          <div className="mt-3 flex flex-col gap-2">
            {final ? (
              <>
                {onNext && (
                  <button type="button" className="btn btn-strong w-full" onClick={onNext}>
                    Nächstes Spiel
                    <Icon name="right" size={18} />
                  </button>
                )}
                <button type="button" className="btn btn-ghost w-full" onClick={onReopen}>
                  <Icon name="reset" size={18} />
                  Wieder öffnen
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary w-full" onClick={confirm}>
                <Icon name="check" size={18} strokeWidth={2.6} />
                Endstand bestätigen
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function MatchRowButton({ row, raw, final, send, onOpen }: { row: PlanRow; raw: RawResult; final: boolean; send: SendState; onOpen: () => void }) {
  const text = scoreLine(row, raw);
  return (
    <button type="button" className="hp-row" onClick={onOpen} aria-label={`Spiel ${row.nr}, ${fmtTime(row.item.start)} Uhr, ${row.pair.a} gegen ${row.pair.b}${text ? `, ${final ? 'Endstand' : 'Zwischenstand'} ${text}` : ''}. Öffnen`}>
      <span className="display num w-[3.3rem] text-[1.3rem]">{fmtTime(row.item.start)}</span>
      <span className="min-w-0 leading-snug">
        <span className="block font-medium" style={{ overflowWrap: 'anywhere' }}>
          {row.pair.a} <span className="text-ink-3">gegen</span> {row.pair.b}
        </span>
        <span className="block truncate text-[0.8125rem] text-ink-3">
          Spiel {row.nr}, {row.tp.short}
          {send === 'failed' || send === 'late' ? ' · noch nicht übernommen' : send === 'sending' ? ' · wird gesendet' : ''}
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="display num text-[1.3rem]" style={{ color: text ? 'var(--ink)' : 'var(--ink-3)' }}>
          {text ? text.split(' (')[0] : '–:–'}
        </span>
        <Icon name="right" size={18} className="text-ink-3" />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Die Seite                                                           */
/* ------------------------------------------------------------------ */

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function HelperApp({ code }: { code: string }) {
  const base = appBase();
  const { state, phase, refresh } = useLiveState(code, 5000);
  const rows = useRows(state);
  const [pin, setPin] = useState<string | null>(() => store.get('session', pinKey(code)));
  const [loginNote, setLoginNote] = useState('');
  const [court, setCourt] = useState<string>(() => store.get('local', courtKey(code)) ?? '0');
  const [edits, setEditsState] = useState<Edits>(() => loadEdits(code));
  const editsRef = useRef(edits);
  const [arrived, setArrived] = useState<Record<string, number>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [, setClock] = useState(0);
  const pinRef = useRef(pin);
  pinRef.current = pin;

  const setEdits = useCallback(
    (fn: (e: Edits) => Edits) => {
      const next = fn(editsRef.current);
      editsRef.current = next;
      setEditsState(next);
      const slim: Record<string, { raw: RawResult; final: boolean }> = {};
      Object.keys(next).forEach((id) => (slim[id] = { raw: next[id].raw, final: next[id].final }));
      store.set('session', editsKey(code), Object.keys(slim).length ? JSON.stringify(slim) : null);
    },
    [code],
  );

  useEffect(() => {
    if (state) document.title = `Spielstände eintragen – ${state.venue.title || 'Turnier'}`;
  }, [state]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const logout = useCallback(
    (note: string) => {
      store.set('session', pinKey(code), null);
      setLoginNote(note);
      setPin(null);
    },
    [code],
  );

  // Angekommen? Was der geholte Stand genauso zeigt, ist bei der Turnierleitung.
  useEffect(() => {
    if (!state) return;
    const done: string[] = [];
    Object.keys(editsRef.current).forEach((id) => {
      const e = editsRef.current[id];
      if (e.state !== 'sent') return;
      const ok = e.final ? same(state.results[id], e.raw) : !(id in state.results) && same((state.running ?? {})[id], e.raw);
      if (ok) done.push(id);
    });
    if (!done.length) return;
    setEdits((all) => {
      const next = { ...all };
      done.forEach((id) => delete next[id]);
      return next;
    });
    setArrived((a) => {
      const next = { ...a };
      done.forEach((id) => (next[id] = Date.now()));
      return next;
    });
  }, [state, setEdits]);

  // Senden: Zwischenstände nach kurzer Ruhe, Endstände sofort; Wiederholung, bis die Turnierleitung sie hat.
  useEffect(() => {
    if (!pin) return;
    let alive = true;
    const sendOne = async (id: string) => {
      const before = editsRef.current[id];
      const p = pinRef.current;
      if (!before || !p) return;
      setEdits((all) => (all[id] ? { ...all, [id]: { ...all[id], state: 'sending' } } : all));
      const res = await postScore(base, code, p, { matchId: id, raw: before.raw, final: before.final });
      if (!alive) return;
      if (res === 'bad_pin') {
        setEdits((all) => (all[id] ? { ...all, [id]: { ...all[id], state: 'wait', changedAt: 0 } } : all));
        logout('Die Helfer-PIN gilt nicht mehr. Frag die Turnierleitung nach der neuen PIN; deine Eingaben bleiben erhalten.');
        return;
      }
      setEdits((all) => {
        const now = all[id];
        if (!now) return all;
        // inzwischen weitergetippt: Das Neue geht als Nächstes raus
        const changed = now.changedAt !== before.changedAt || now.final !== before.final || !same(now.raw, before.raw);
        if (changed) return { ...all, [id]: { ...now, state: 'wait' } };
        if (res === 'ok') return { ...all, [id]: { ...now, state: 'sent', sentAt: Date.now(), firstSentAt: now.firstSentAt || Date.now(), tries: now.tries + 1 } };
        return { ...all, [id]: { ...now, state: 'failed', sentAt: Date.now() } };
      });
      if (res === 'ok') {
        window.setTimeout(refresh, 2500);
        window.setTimeout(refresh, 7000);
      } else if (res === 'missing') refresh();
    };
    const pump = () => {
      const t = Date.now();
      Object.keys(editsRef.current).forEach((id) => {
        const e = editsRef.current[id];
        if (e.state === 'sending') return;
        if (e.state === 'wait' && t - e.changedAt >= DEBOUNCE_MS) void sendOne(id);
        else if (e.state === 'failed' && t - e.sentAt >= RETRY_MS) void sendOne(id);
        // nach den ersten Versuchen seltener, damit der Eingangskorb nicht vollläuft
        else if (e.state === 'sent' && t - e.sentAt >= (e.tries > 8 ? 60_000 : RESEND_MS)) void sendOne(id);
      });
      setClock((c) => (c + 1) % 1_000_000);
    };
    const id = window.setInterval(pump, 400);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pin, base, code, refresh, logout, setEdits]);

  /* ---------------------------------------------------------------- Zustände ohne Eingabe */
  if (phase === 'missing') return <Notice title="Dieser Code ist nicht aktiv." text="Die Turnierleitung hat die Übertragung beendet oder noch nicht gestartet. Frag nach dem aktuellen Helfer-Link." action={{ label: 'Noch einmal versuchen', run: () => window.location.reload() }} />;
  if (!state) {
    if (phase === 'offline') return <Notice tone="bad" title="Keine Verbindung zum Live-Server." text="Prüfe das Internet oder das WLAN dieses Geräts. Die Seite versucht es von selbst weiter." action={{ label: 'Jetzt neu laden', run: () => window.location.reload() }} />;
    return <LoadingPage label="Turnier wird geladen …" />;
  }

  const sub = [fmtDate(state.venue.date), state.venue.hall].filter(Boolean).join(', ');
  if (!pin) {
    return (
      <Login
        code={code}
        title={state.venue.title || 'Turnier'}
        sub={sub}
        note={loginNote}
        onDone={(p) => {
          store.set('session', pinKey(code), p);
          setLoginNote('');
          setPin(p);
        }}
      />
    );
  }

  /* ---------------------------------------------------------------- Spiele des Feldes */
  const courts = state.venue.courts;
  const courtNames = Array.from({ length: courts }, (_, c) => state.venue.courtNames[c] ?? `Feld ${c + 1}`);
  const courtValue = court === 'all' || (Number(court) >= 0 && Number(court) < courts) ? court : '0';
  const mine = courtValue === 'all' ? rows : rows.filter((r) => r.item.court <= Number(courtValue) && Number(courtValue) < r.item.court + r.item.span);

  const view = (r: PlanRow) => {
    const e = edits[r.m.id];
    const serverFinal = r.m.id in state.results && resultState(r.tp, r.m, state.results[r.m.id]) === 'valid';
    const raw = trim(e ? e.raw : (state.results[r.m.id] ?? (state.running ?? {})[r.m.id]));
    const final = e ? e.final : serverFinal;
    let send: SendState = 'none';
    if (e) {
      if (e.state === 'failed') send = 'failed';
      else if (e.firstSentAt && Date.now() - e.firstSentAt > LATE_MS) send = 'late';
      else send = 'sending';
    } else if (arrived[r.m.id]) send = 'arrived';
    return { raw, final, send, started: raw.length > 0 };
  };

  const undone = mine.filter((r) => !view(r).final);
  const known = undone.find((r) => r.pair.ai >= 0 && r.pair.bi >= 0) ?? undone[0];
  const current = (openId && mine.find((r) => r.m.id === openId)) || known || null;
  const upcoming = undone.filter((r) => r !== current);
  const finished = mine.filter((r) => view(r).final && r !== current);
  const pending = Object.keys(edits).length;
  const today = state.venue.date === todayIso();
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  const change = (r: PlanRow) => (raw: RawResult) => {
    setArrived((a) => {
      if (!(r.m.id in a)) return a;
      const next = { ...a };
      delete next[r.m.id];
      return next;
    });
    setEdits((all) => ({ ...all, [r.m.id]: { raw, final: false, changedAt: Date.now(), sentAt: 0, firstSentAt: 0, tries: 0, state: 'wait' } }));
  };
  const push = (r: PlanRow, final: boolean) => {
    const raw = view(r).raw;
    setArrived((a) => {
      const next = { ...a };
      delete next[r.m.id];
      return next;
    });
    setOpenId(r.m.id);
    setEdits((all) => ({ ...all, [r.m.id]: { raw, final, changedAt: 0, sentAt: 0, firstSentAt: 0, tries: 0, state: 'wait' } }));
  };

  const pickCourt = (v: string) => {
    setCourt(v);
    setOpenId(null);
    store.set('local', courtKey(code), v);
  };
  const courtOptions = [...courtNames.map((n, c) => ({ value: String(c), label: n })), ...(courts > 1 ? [{ value: 'all', label: 'Alle Felder' }] : [])];
  const courtLabel = courtValue === 'all' ? 'allen Feldern' : courtNames[Number(courtValue)];

  return (
    <PageShell label="Spielstände eintragen">
      <PageHead eyebrow="Spielstände eintragen" title={state.venue.title || 'Turnier'} sub={sub} />

      {courts > 1 &&
        (courtOptions.length <= 3 ? (
          <Segmented className="mb-4 w-full" label="Feld wählen" value={courtValue} options={courtOptions} onChange={pickCourt} />
        ) : (
          <Select id="helfer-feld" label="Dein Feld" className="mb-4" value={courtValue} options={courtOptions} onChange={pickCourt} />
        ))}

      <div className="mb-4 flex flex-col gap-2">
        {(!online || phase === 'offline') && <Banner tone="bad">Keine Verbindung. Deine Eingaben bleiben auf diesem Gerät und gehen raus, sobald die Verbindung zurück ist.</Banner>}
        {online && phase !== 'offline' && pending > 0 && Object.values(edits).some((e) => e.firstSentAt && Date.now() - e.firstSentAt > LATE_MS) && <Banner tone="warn">Die Turnierleitung hat {pending === 1 ? 'einen Stand' : `${pending} Stände`} noch nicht übernommen. Ist ihr Gerät online und der Planer geöffnet? Die Seite sendet weiter.</Banner>}
      </div>

      {mine.length === 0 ? (
        <p className="panel p-5 text-ink-2">Auf {courtLabel} ist kein Spiel angesetzt.</p>
      ) : (
        <div className="flex flex-col gap-6">
          {current && (
            <div>
              <h2 className="panel-h mb-2.5 text-[1.45rem]">{view(current).final ? 'Gemeldet' : `Jetzt auf ${courtValue === 'all' ? current.courtLabel : courtLabel}`}</h2>
              <MatchCard
                key={current.m.id}
                row={current}
                raw={view(current).raw}
                final={view(current).final}
                send={view(current).send}
                running={view(current).started || (today && current.item.start <= nowMin && nowMin < current.item.end)}
                onChange={change(current)}
                onFinal={() => push(current, true)}
                onReopen={() => push(current, false)}
                onNext={known && known !== current ? () => setOpenId(null) : null}
              />
            </div>
          )}

          {upcoming.length > 0 && (
            <section aria-labelledby="hp-danach">
              <h2 id="hp-danach" className="panel-h mb-2.5 text-[1.3rem]">
                Danach
              </h2>
              <ul className="flex flex-col gap-2">
                {upcoming.map((r) => (
                  <li key={r.m.id}>
                    <MatchRowButton row={r} raw={view(r).raw} final={false} send={view(r).send} onOpen={() => setOpenId(r.m.id)} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {finished.length > 0 && (
            <details>
              <summary className="panel flex min-h-12 items-center justify-between gap-3 px-4 font-semibold">
                <span>
                  Erledigt <span className="num text-ink-3">({finished.length})</span>
                </span>
                <Icon name="down" size={18} className="chev shrink-0 text-ink-3" />
              </summary>
              <ul className="flex flex-col gap-2 pt-2">
                {finished.map((r) => (
                  <li key={r.m.id}>
                    <MatchRowButton row={r} raw={view(r).raw} final send={view(r).send} onOpen={() => setOpenId(r.m.id)} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <p className="mt-6 text-sm text-ink-3">Dein Stand wird übernommen, solange das Gerät der Turnierleitung online ist und der Planer dort geöffnet bleibt. Maßgeblich ist, was die Turnierleitung wertet.</p>
      <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => logout('')}>
        Abmelden
      </button>
    </PageShell>
  );
}

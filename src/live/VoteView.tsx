/**
 * Abstimmung per QR-Code: beste Spielerin / bester Spieler und – wo es einen Torwart gibt –
 * beste Torhüterin / bester Torwart, jeweils mit Schule und Rückennummer.
 * Der Code auf der Schiedsrichterkarte bringt die Spielnummer mit; ohne sie wählt man zuerst das Turnier.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { TournamentPlan, Vote } from '../engine/types';
import { planTournaments, teamName } from '../engine/plan';
import { fmtDate, fmtTime } from '../engine/time';
import { Bib, Icon } from '../ui/kit';
import { CheckDraw } from '../ui/fx';
import { hasKeeper } from './inbox';
import { appBase, postVote, type PostResult } from './sync';
import { Banner, LoadingPage, Notice, PageHead, PageShell, store, useLiveState, useRows } from './HelperView';
import './helper.css';

type Cat = Vote['cat'];
interface Pick {
  team: number | null;
  /** Rückennummer als Text, damit das Feld leer sein darf */
  no: string;
}
type Picks = Record<Cat, Pick>;

const EMPTY: Picks = { player: { team: null, no: '' }, keeper: { team: null, no: '' } };
// geschütztes Leerzeichen vor dem Schrägstrich: Er bleibt beim Umbruch in der ersten Zeile
const CAT_TITLE: Record<Cat, string> = { player: 'Beste Spielerin\u00a0/ bester Spieler', keeper: 'Beste Torhüterin\u00a0/ bester Torwart' };
const DEVICE_KEY = 'jtfo-turnierplaner:geraet';

/** Zehn Zeichen, die dieses Gerät wiedererkennbar machen – nur damit eine neue Stimme die alte ersetzt. */
export function deviceId(): string {
  const known = store.get('local', DEVICE_KEY);
  if (known && /^[A-Za-z0-9]{10}$/.test(known)) return known;
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  const id = Array.from(bytes, (b) => abc[b % abc.length]).join('');
  store.set('local', DEVICE_KEY, id);
  return id;
}

const memoKey = (code: string, scope: string) => `jtfo-turnierplaner:stimme:${code}:${scope}`;

function loadPicks(code: string, scope: string, teams: number): { picks: Picks; voted: boolean } {
  try {
    const raw = store.get('local', memoKey(code, scope));
    if (!raw) return { picks: EMPTY, voted: false };
    const p = JSON.parse(raw) as Partial<Record<Cat, { team?: unknown; no?: unknown }>>;
    const one = (c: Cat): Pick => {
      const v = p?.[c];
      const team = typeof v?.team === 'number' && Number.isInteger(v.team) && v.team >= 0 && v.team < teams ? v.team : null;
      const no = typeof v?.no === 'string' && /^\d{1,2}$/.test(v.no) ? v.no : '';
      return team === null || no === '' ? { team: null, no: '' } : { team, no };
    };
    const picks = { player: one('player'), keeper: one('keeper') };
    return { picks, voted: picks.player.team !== null || picks.keeper.team !== null };
  } catch {
    return { picks: EMPTY, voted: false };
  }
}

const complete = (p: Pick) => p.team !== null && /^\d{1,2}$/.test(p.no);
const started = (p: Pick) => p.team !== null || p.no !== '';

function failText(r: PostResult): string {
  if (r === 'missing') return 'Die Abstimmung ist gerade nicht aktiv. Die Turnierleitung hat die Übertragung beendet oder noch nicht gestartet.';
  if (r === 'slow') return 'Gerade stimmen sehr viele ab. Versuch es in ein paar Sekunden noch einmal; deine Angaben bleiben stehen.';
  if (r === 'invalid') return 'Diese Angaben passen nicht mehr zum Turnier. Lade die Seite neu und wähle noch einmal.';
  return 'Keine Verbindung. Prüfe das Internet oder das WLAN deines Handys; deine Angaben bleiben stehen.';
}

/* ------------------------------------------------------------------ */
/* Eine Kategorie                                                      */
/* ------------------------------------------------------------------ */

function TeamTiles({ cat, tp, teams, value, onChange }: { cat: Cat; tp: TournamentPlan; teams: number[]; value: number | null; onChange: (team: number) => void }) {
  const move = (e: KeyboardEvent<HTMLButtonElement>, k: number) => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (k + d + teams.length) % teams.length;
    onChange(teams[next]);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };
  const at = teams.indexOf(value ?? -1);
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby={`vt-${cat}-schule`}>
      {teams.map((t, k) => (
        <button key={t} type="button" role="radio" aria-checked={value === t} tabIndex={at === k || (at < 0 && k === 0) ? 0 : -1} className="hp-tile" onClick={() => onChange(t)} onKeyDown={(e) => move(e, k)}>
          <span className="hp-dot" aria-hidden="true">
            <Icon name="check" size={14} strokeWidth={3.4} />
          </span>
          <span style={{ overflowWrap: 'anywhere' }}>{teamName(tp, t)}</span>
        </button>
      ))}
    </div>
  );
}

function Category({ cat, tp, matchTeams, pick, onChange, error }: { cat: Cat; tp: TournamentPlan; matchTeams: number[] | null; pick: Pick; onChange: (p: Pick) => void; error: string }) {
  const all = tp.cfg.teams.map((_, i) => i);
  // Stimmt jemand für eine Mannschaft außerhalb dieses Spiels, steht gleich die ganze Liste da
  const outside = matchTeams !== null && pick.team !== null && !matchTeams.includes(pick.team);
  const [others, setOthers] = useState(outside);
  const showAll = matchTeams === null || others || outside;
  const teams = showAll ? (matchTeams ? [...matchTeams, ...all.filter((t) => !matchTeams.includes(t))] : all) : matchTeams;
  const noId = `vt-${cat}-nr`;

  return (
    <section className="panel p-4" aria-labelledby={`vt-${cat}-titel`}>
      <div className="flex items-start justify-between gap-3">
        <h2 id={`vt-${cat}-titel`} className="panel-h text-[1.45rem]">
          {CAT_TITLE[cat]}
        </h2>
        {started(pick) && (
          <button type="button" className="btn btn-ghost btn-sm shrink-0" style={{ minHeight: 44 }} onClick={() => onChange({ team: null, no: '' })} aria-label={`${CAT_TITLE[cat]}: Auswahl löschen`}>
            Löschen
          </button>
        )}
      </div>

      <p id={`vt-${cat}-schule`} className="field-label mb-2 mt-3">
        Mannschaft
      </p>
      <TeamTiles cat={cat} tp={tp} teams={teams} value={pick.team} onChange={(team) => onChange({ ...pick, team })} />
      {matchTeams !== null && !showAll && tp.cfg.teams.length > matchTeams.length && (
        <button type="button" className="btn btn-ghost btn-sm mt-2" style={{ minHeight: 44 }} onClick={() => setOthers(true)}>
          <Icon name="plus" size={16} />
          Andere Mannschaft
        </button>
      )}

      <label htmlFor={noId} className="field-label mb-2 mt-4 block">
        Rückennummer
      </label>
      <div className="flex items-center gap-3">
        <input
          id={noId}
          name={noId}
          className="score hp-no"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={2}
          placeholder="–"
          value={pick.no}
          aria-describedby={error ? `vt-${cat}-fehler` : undefined}
          aria-invalid={error ? true : undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange({ ...pick, no: e.target.value.replace(/\D/g, '').slice(0, 2) })}
        />
        <span className="text-sm text-ink-3">0 bis 99, wie auf dem Trikot</span>
      </div>
      <p id={`vt-${cat}-fehler`} className="mt-2 flex min-h-5 items-start gap-2 text-sm font-medium" role="status" style={{ color: 'var(--bad)' }}>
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

export function VoteApp({ code, match }: { code: string; match?: number }) {
  const { state, phase, refresh } = useLiveState(code, null);
  const rows = useRows(state);
  const row = useMemo(() => (match ? (rows.find((r) => r.nr === match) ?? null) : null), [rows, match]);
  const plans = useMemo(() => (state ? planTournaments(state).filter((p) => p.cfg.teams.length > 0) : []), [state]);

  const [chosen, setChosen] = useState<string | null>(null);
  const tp = row ? row.tp : plans.length === 1 ? plans[0] : (plans.find((p) => p.cfg.id === chosen) ?? null);
  const scope = row ? `m${row.nr}` : tp ? `t${tp.index}` : '';
  const tId = tp?.cfg.id ?? '';
  const teamCount = tp?.cfg.teams.length ?? 0;

  const [picks, setPicks] = useState<Picks>(EMPTY);
  const [view, setView] = useState<'form' | 'thanks'>('form');
  const [errors, setErrors] = useState<Record<Cat | 'form', string>>({ player: '', keeper: '', form: '' });
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const top = useRef<HTMLDivElement>(null);

  // Frühere Stimme dieses Geräts für dieses Spiel bzw. Turnier vorbelegen
  useEffect(() => {
    if (!scope) return;
    const memo = loadPicks(code, scope, teamCount);
    setPicks(memo.picks);
    setView(memo.voted ? 'thanks' : 'form');
    setErrors({ player: '', keeper: '', form: '' });
  }, [code, scope, teamCount]);

  useEffect(() => {
    if (state) document.title = `Abstimmung – ${state.venue.title || 'Turnier'}`;
  }, [state]);

  if (phase === 'missing') return <Notice title="Die Abstimmung ist nicht aktiv." text="Die Turnierleitung hat die Übertragung beendet oder noch nicht gestartet. Scanne den Code später noch einmal." action={{ label: 'Noch einmal versuchen', run: () => window.location.reload() }} />;
  if (!state) {
    if (phase === 'offline') return <Notice tone="bad" title="Keine Verbindung." text="Prüfe das Internet oder das WLAN deines Handys und versuch es dann noch einmal." action={{ label: 'Noch einmal versuchen', run: refresh }} />;
    return <LoadingPage label="Abstimmung wird geladen …" />;
  }
  if (plans.length === 0) return <Notice title="Hier gibt es noch nichts zu wählen." text="Für dieses Turnier sind noch keine Mannschaften angelegt." />;

  const sub = [fmtDate(state.venue.date), state.venue.hall].filter(Boolean).join(', ');
  const cats: Cat[] = tp ? (hasKeeper(tp.cfg.sport) ? ['player', 'keeper'] : ['player']) : [];
  const matchTeams = row && row.pair.ai >= 0 && row.pair.bi >= 0 ? [row.pair.ai, row.pair.bi] : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!tp || sending.current) return;
    const next: Record<Cat | 'form', string> = { player: '', keeper: '', form: '' };
    cats.forEach((c) => {
      const p = picks[c];
      if (!started(p) || complete(p)) return;
      next[c] = p.team === null ? 'Wähle noch die Mannschaft.' : 'Trag noch die Rückennummer ein.';
    });
    const ready = cats.filter((c) => complete(picks[c]));
    if (!next.player && !next.keeper && ready.length === 0) next.form = cats.length > 1 ? 'Wähle in mindestens einer Kategorie Mannschaft und Rückennummer.' : 'Wähle Mannschaft und Rückennummer.';
    setErrors(next);
    if (next.player || next.keeper || next.form) {
      const bad = cats.find((c) => next[c]);
      if (bad) document.getElementById(picks[bad].team === null ? `vt-${bad}-titel` : `vt-${bad}-nr`)?.scrollIntoView({ block: 'center' });
      if (bad && picks[bad].team !== null) document.getElementById(`vt-${bad}-nr`)?.focus({ preventScroll: true });
      return;
    }

    sending.current = true;
    setBusy(true);
    const device = deviceId();
    let fail: PostResult | null = null;
    for (const c of ready) {
      const p = picks[c];
      const res = await postVote(appBase(), code, { id: `${device}-${scope}-${c}`, tId, cat: c, team: p.team as number, no: Number(p.no), ...(row ? { matchNr: row.nr } : {}) });
      if (res !== 'ok') {
        fail = res;
        break;
      }
    }
    sending.current = false;
    setBusy(false);
    if (fail) {
      setErrors({ player: '', keeper: '', form: failText(fail) });
      return;
    }
    const memo: Partial<Record<Cat, { team: number; no: string }>> = {};
    ready.forEach((c) => (memo[c] = { team: picks[c].team as number, no: picks[c].no }));
    store.set('local', memoKey(code, scope), JSON.stringify(memo));
    // Halb Ausgefülltes gibt es hier nicht mehr; Leeres bleibt leer
    setPicks({ player: complete(picks.player) && cats.includes('player') ? picks.player : EMPTY.player, keeper: complete(picks.keeper) && cats.includes('keeper') ? picks.keeper : EMPTY.keeper });
    setView('thanks');
    window.scrollTo({ top: 0 });
    window.requestAnimationFrame(() => top.current?.focus({ preventScroll: true }));
  };

  const eyebrow = 'Abstimmung';
  const title = state.venue.title || 'Turnier';

  /* ---------------------------------------------------------------- Turnier wählen */
  if (!tp) {
    return (
      <PageShell label="Abstimmung">
        <PageHead eyebrow={eyebrow} title={title} sub={sub} />
        <section className="panel p-4" aria-labelledby="vt-turnier">
          <h2 id="vt-turnier" className="panel-h text-[1.45rem]">
            Für welches Turnier stimmst du ab?
          </h2>
          <div className="mt-3 flex flex-col gap-2">
            {plans.map((p) => (
              <button key={p.cfg.id} type="button" className="hp-tile" onClick={() => setChosen(p.cfg.id)}>
                <Bib index={p.index} size={32} label={`Turnier ${p.index + 1}`} />
                <span className="min-w-0 flex-1">
                  <span className="block" style={{ overflowWrap: 'anywhere' }}>
                    {p.label}
                  </span>
                  <span className="block text-sm font-normal text-ink-3">{p.cfg.teams.length} Mannschaften</span>
                </span>
                <Icon name="right" size={18} className="shrink-0 text-ink-3" />
              </button>
            ))}
          </div>
        </section>
      </PageShell>
    );
  }

  const context = row ? `Spiel ${row.nr}, ${fmtTime(row.item.start)} Uhr: ${row.pair.a} gegen ${row.pair.b}` : tp.label;

  /* ---------------------------------------------------------------- Danke */
  if (view === 'thanks') {
    const given = cats.filter((c) => complete(picks[c]));
    return (
      <PageShell label="Abstimmung">
        <PageHead eyebrow={eyebrow} title={title} sub={sub} />
        <div ref={top} tabIndex={-1} className="panel p-5 outline-none" role="status">
          <span className="pop flex h-14 w-14 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--ok) 16%, transparent)', color: 'var(--ok)' }}>
            <CheckDraw size={30} />
          </span>
          <h2 className="display mt-4 text-[2.1rem] leading-none">Danke, deine Stimme zählt.</h2>
          <p className="mt-2 text-ink-2">{context}</p>
          <dl className="mt-4 flex flex-col gap-3">
            {given.map((c) => (
              <div key={c} className="inset px-3.5 py-3">
                <dt className="text-sm text-ink-2">{CAT_TITLE[c]}</dt>
                <dd className="mt-0.5 flex items-baseline justify-between gap-3 font-semibold">
                  <span style={{ overflowWrap: 'anywhere' }}>{teamName(tp, picks[c].team as number)}</span>
                  <span className="display num shrink-0 text-[1.5rem]">Nr. {Number(picks[c].no)}</span>
                </dd>
              </div>
            ))}
          </dl>
          <button type="button" className="btn btn-ghost mt-5 w-full" onClick={() => setView('form')}>
            <Icon name="reset" size={18} />
            Stimme ändern
          </button>
        </div>
        <p className="mt-5 text-sm text-ink-3">Von diesem Handy zählt je Kategorie eine Stimme. Änderst du sie, ersetzt die neue die alte.</p>
        {!row && plans.length > 1 && (
          <button type="button" className="btn btn-ghost btn-sm mt-3" style={{ minHeight: 44 }} onClick={() => setChosen(null)}>
            Anderes Turnier wählen
          </button>
        )}
      </PageShell>
    );
  }

  /* ---------------------------------------------------------------- Formular */
  return (
    <PageShell label="Abstimmung">
      <PageHead eyebrow={eyebrow} title={title} sub={sub} />
      <div className="mb-4 flex items-center gap-3">
        <Bib index={tp.index} size={34} label={tp.label} />
        <p className="min-w-0 leading-snug">
          <span className="block font-semibold" style={{ overflowWrap: 'anywhere' }}>
            {row ? `${row.pair.a} gegen ${row.pair.b}` : tp.label}
          </span>
          <span className="block text-sm text-ink-2">{row ? `Spiel ${row.nr}, ${fmtTime(row.item.start)} Uhr, ${tp.short}` : `${tp.cfg.teams.length} Mannschaften`}</span>
        </p>
        {!row && plans.length > 1 && (
          <button type="button" className="btn btn-ghost btn-sm ml-auto shrink-0" style={{ minHeight: 44 }} onClick={() => setChosen(null)}>
            Wechseln
          </button>
        )}
      </div>
      {match && !row && (
        <div className="mb-4">
          <Banner tone="info">Das Spiel {match} gibt es im aktuellen Plan nicht. Du stimmst für das ganze Turnier ab.</Banner>
        </div>
      )}

      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <p className="text-ink-2">{cats.length > 1 ? 'Wähle je Kategorie die Mannschaft und trag die Rückennummer ein. Eine Kategorie darfst du auslassen.' : 'Wähle die Mannschaft und trag die Rückennummer ein.'}</p>
        {cats.map((c) => (
          <Category
            key={`${scope}-${c}`}
            cat={c}
            tp={tp}
            matchTeams={matchTeams}
            pick={picks[c]}
            error={errors[c]}
            onChange={(p) => {
              setPicks((all) => ({ ...all, [c]: p }));
              setErrors((er) => (er[c] || er.form ? { ...er, [c]: '', form: '' } : er));
            }}
          />
        ))}

        <div>
          <p className="mb-2 flex items-start gap-2 text-sm font-medium empty:hidden" role="status" style={{ color: 'var(--bad)' }}>
            {errors.form && (
              <span className="panel flex items-start gap-2 px-3.5 py-2.5">
                <span className="mt-px shrink-0">
                  <Icon name="alert" size={16} />
                </span>
                <span>{errors.form}</span>
              </span>
            )}
          </p>
          <button type="submit" className="btn btn-primary w-full" style={{ minHeight: 54 }} aria-disabled={busy || undefined}>
            {busy ? (
              <>
                <span className="hp-spin" aria-hidden="true" />
                Wird gesendet …
              </>
            ) : (
              <>
                <Icon name="check" size={18} strokeWidth={2.6} />
                Stimme abgeben
              </>
            )}
          </button>
        </div>
      </form>
      <p className="mt-5 text-sm text-ink-3">Gespeichert werden nur Mannschaft, Rückennummer und eine zufällige Kennung dieses Handys, damit jede Stimme nur einmal zählt. Kein Name, keine Anmeldung.</p>
    </PageShell>
  );
}

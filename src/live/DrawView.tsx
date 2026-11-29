/**
 * Auslosung per Handy: Die Verantwortlichen einer Mannschaft scannen den Code, wählen ihre Mannschaft
 * und drücken einmal auf „Los ziehen“. Gelost wird auf dem Gerät der Turnierleitung; diese Seite
 * schickt nur die Bitte und wartet, bis die gezogene Staffel im Live-Stand steht.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { AppState, DrawState } from '../engine/types';
import { drawGroupLetter, drawGroupName, freeSlots, groupCapacity, groupMembers, isComplete, pickOf, undrawn } from '../engine/draw';
import { planTournaments } from '../engine/plan';
import { fmtDate } from '../engine/time';
import { Bib, Icon } from '../ui/kit';
import { appBase, postDraw, viewerUrl, type PostResult } from './sync';
import { Banner, LoadingPage, Notice, PageHead, PageShell, store, useLiveState } from './HelperView';
import { deviceId } from './VoteView';
import './helper.css';
import './draw.css';

/** Wie lange die Trommel mindestens läuft, auch wenn das Los schon da ist: Spannung gehört dazu. */
const MIN_SPIN_MS = 1800;
/** Ab hier sagt die Seite, dass die Turnierleitung das Los noch nicht übernommen hat. */
const SLOW_MS = 25_000;

const memoKey = (code: string, tId: string) => `jtfo-turnierplaner:los:${code}:${tId}`;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Farbe einer Staffel: A in Türkis, B in Orange, weitere in den Turnierfarben. */
export const groupTone = (g: number): CSSProperties => {
  const tones = [
    { bg: 'var(--accent)', on: 'var(--on-accent)', ink: 'var(--accent-ink)' },
    { bg: 'var(--hot)', on: 'var(--on-hot)', ink: 'var(--hot-ink)' },
  ];
  const t = tones[g] ?? { bg: `var(--t${(g % 4) + 1})`, on: 'var(--on-t)', ink: `var(--t${(g % 4) + 1})` };
  return { '--g': t.bg, '--on-g': t.on, '--g-ink': t.ink } as CSSProperties;
};

function failText(r: PostResult): string {
  if (r === 'missing') return 'Die Auslosung ist gerade nicht erreichbar. Die Turnierleitung hat die Übertragung beendet.';
  if (r === 'slow') return 'Gerade ziehen viele gleichzeitig. Drück in ein paar Sekunden noch einmal.';
  if (r === 'invalid') return 'Für diese Mannschaft geht das nicht mehr: Sie hat schon gezogen oder die Auslosung ist geschlossen.';
  return 'Keine Verbindung. Prüfe das Internet oder das WLAN deines Handys und drück noch einmal.';
}

/* ------------------------------------------------------------------ */
/* Bausteine                                                           */
/* ------------------------------------------------------------------ */

/** Die Lostrommel: Buchstaben laufen durch, bis das Los da ist; dann landet die Staffel. */
function Reel({ groups, result }: { groups: number; result: number | null }) {
  const letters = Array.from({ length: groups }, (_, g) => drawGroupLetter(g));
  // Genug Wiederholungen für eine nahtlose Schleife
  const strip = [...letters, ...letters, ...letters, ...letters];
  return (
    <div className="dr-reel" data-landed={result !== null || undefined} style={result !== null ? groupTone(result) : undefined} aria-hidden="true">
      <span className="dr-flood" />
      {result === null ? (
        <span className="dr-track" style={{ '--n': letters.length } as CSSProperties}>
          {strip.map((l, i) => (
            <span key={i} className="dr-letter">
              {l}
            </span>
          ))}
        </span>
      ) : (
        <span className="dr-letter dr-land">{drawGroupLetter(result)}</span>
      )}
    </div>
  );
}

/** Eine Staffel mit Plätzen: gezogene Mannschaften und freie Plätze. */
function GroupList({ draw, g, mine }: { draw: DrawState; g: number; mine: number | null }) {
  const members = groupMembers(draw)[g];
  const cap = groupCapacity(draw.teams.length, draw.groups)[g];
  return (
    <section className="dr-group" style={groupTone(g)} aria-labelledby={`dr-g-${g}`}>
      <h3 id={`dr-g-${g}`} className="dr-group-h">
        <span className="dr-chip display" aria-hidden="true">
          {drawGroupLetter(g)}
        </span>
        <span className="display">{drawGroupName(g)}</span>
        <span className="ml-auto text-sm font-normal text-ink-2">
          {members.length} von {cap}
        </span>
      </h3>
      <ol className="mt-2 flex flex-col gap-1.5">
        {Array.from({ length: cap }, (_, k) => {
          const team = members[k];
          if (team === undefined) {
            return (
              <li key={k} className="dr-slot dr-slot-free">
                Platz frei
              </li>
            );
          }
          return (
            <li key={k} className="dr-slot" data-mine={team === mine || undefined}>
              <span className="min-w-0 flex-1" style={{ overflowWrap: 'anywhere' }}>
                {draw.teams[team]}
              </span>
              {team === mine && <span className="dr-you">Ihr</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Groups({ draw, mine }: { draw: DrawState; mine: number | null }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: draw.groups }, (_, g) => (
        <GroupList key={g} draw={draw} g={g} mine={mine} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Die Seite                                                           */
/* ------------------------------------------------------------------ */

type View = { kind: 'choose' } | { kind: 'spin'; team: number; since: number } | { kind: 'result'; team: number; fresh: boolean };

export function DrawApp({ code }: { code: string }) {
  const { state, phase, refresh } = useLiveState(code, 1500);
  const draws = useMemo(() => openDraws(state), [state]);

  const [chosenT, setChosenT] = useState<string | null>(null);
  const entry = draws.length === 1 ? draws[0] : (draws.find((d) => d.tId === chosenT) ?? null);

  useEffect(() => {
    if (state) document.title = `Auslosung – ${state.venue.title || 'Turnier'}`;
  }, [state]);

  if (phase === 'missing') return <Notice title="Die Auslosung ist nicht aktiv." text="Die Turnierleitung hat die Übertragung beendet oder noch nicht gestartet. Scanne den Code später noch einmal." action={{ label: 'Noch einmal versuchen', run: () => window.location.reload() }} />;
  if (!state) {
    if (phase === 'offline') return <Notice tone="bad" title="Keine Verbindung." text="Prüfe das Internet oder das WLAN deines Handys und versuch es dann noch einmal." action={{ label: 'Noch einmal versuchen', run: refresh }} />;
    return <LoadingPage label="Auslosung wird geladen …" />;
  }
  if (draws.length === 0) return <Notice title="Gerade läuft keine Auslosung." text="Die Turnierleitung öffnet sie im Planer. Lass diese Seite offen; sie zeigt die Auslosung, sobald sie beginnt." action={{ label: 'Neu laden', run: refresh }} />;

  const sub = [fmtDate(state.venue.date), state.venue.hall].filter(Boolean).join(', ');
  const title = state.venue.title || 'Turnier';

  if (!entry) {
    return (
      <PageShell label="Auslosung">
        <PageHead eyebrow="Auslosung" title={title} sub={sub} />
        <section className="panel p-4" aria-labelledby="dr-turnier">
          <h2 id="dr-turnier" className="panel-h text-[1.45rem]">
            Für welches Turnier zieht ihr?
          </h2>
          <div className="mt-3 flex flex-col gap-2">
            {draws.map((d) => (
              <button key={d.tId} type="button" className="hp-tile" onClick={() => setChosenT(d.tId)}>
                <Bib index={d.index} size={32} label={`Turnier ${d.index + 1}`} />
                <span className="min-w-0 flex-1">
                  <span className="block" style={{ overflowWrap: 'anywhere' }}>
                    {d.label}
                  </span>
                  <span className="block text-sm font-normal text-ink-3">
                    {d.draw.picks.length} von {d.draw.teams.length} gezogen
                  </span>
                </span>
                <Icon name="right" size={18} className="shrink-0 text-ink-3" />
              </button>
            ))}
          </div>
        </section>
      </PageShell>
    );
  }

  return <DrawFlow key={entry.tId} code={code} state={state} entry={entry} title={title} sub={sub} back={draws.length > 1 ? () => setChosenT(null) : null} refresh={refresh} />;
}

interface Entry {
  tId: string;
  index: number;
  label: string;
  draw: DrawState;
}

/** Auslosungen, die ein Handy sehen soll: offene, und geschlossene mit Ziehungen (zum Nachschauen). */
function openDraws(state: AppState | null): Entry[] {
  if (!state?.draw) return [];
  const out: Entry[] = [];
  planTournaments(state).forEach((tp) => {
    const d = state.draw?.[tp.cfg.id];
    if (!d || (d.status !== 'open' && d.picks.length === 0)) return;
    out.push({ tId: tp.cfg.id, index: tp.index, label: tp.label, draw: d });
  });
  // Offene zuerst
  return out.sort((a, b) => (a.draw.status === b.draw.status ? a.index - b.index : a.draw.status === 'open' ? -1 : 1));
}

function DrawFlow({ code, state, entry, title, sub, back, refresh }: { code: string; state: AppState; entry: Entry; title: string; sub: string; back: (() => void) | null; refresh: () => void }) {
  const { draw, tId } = entry;
  const remembered = useRef<number | null>(null);
  if (remembered.current === null) {
    const raw = store.get('local', memoKey(code, tId));
    const n = raw === null ? NaN : Number(raw);
    remembered.current = Number.isInteger(n) && n >= 0 && n < draw.teams.length ? n : -1;
  }
  const memo = remembered.current >= 0 ? remembered.current : null;

  const [team, setTeam] = useState<number | null>(memo);
  const [view, setView] = useState<View>(() => {
    if (memo === null) return { kind: 'choose' };
    return pickOf(draw, memo) ? { kind: 'result', team: memo, fresh: false } : { kind: 'spin', team: memo, since: Date.now() };
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  // Warten auf das Los: Steht es im Live-Stand, landet die Trommel (nach der Mindestlaufzeit)
  const spinning = view.kind === 'spin' ? view : null;
  const landed = spinning ? pickOf(draw, spinning.team) : null;
  useEffect(() => {
    if (!spinning) return;
    if (landed) {
      const wait = reduced() ? 0 : Math.max(0, MIN_SPIN_MS - (Date.now() - spinning.since));
      const id = window.setTimeout(() => setView({ kind: 'result', team: spinning.team, fresh: true }), wait);
      return () => window.clearTimeout(id);
    }
    // Geschlossen, ohne dass unser Los ankam
    if (draw.status !== 'open') {
      setView({ kind: 'choose' });
      setError('Die Turnierleitung hat die Auslosung geschlossen, bevor euer Los ankam. Sprecht sie bitte direkt an.');
      return;
    }
    const id = window.setTimeout(() => setSlow(true), Math.max(0, SLOW_MS - (Date.now() - spinning.since)));
    return () => window.clearTimeout(id);
  }, [spinning, landed, draw.status]);

  // Ergebnis frisch gelandet: Fokus auf die Meldung, damit sie vorgelesen wird
  useEffect(() => {
    if (view.kind === 'result' && view.fresh) top.current?.focus({ preventScroll: true });
  }, [view]);

  const open = undrawn(draw);
  const done = draw.picks.map((p) => p.team);
  const closed = draw.status !== 'open';
  const total = draw.teams.length;

  const pull = async () => {
    if (team === null || busy) return;
    // Hat die Mannschaft schon gezogen (zum Beispiel an einem anderen Handy), gilt dieses Los
    if (pickOf(draw, team)) {
      store.set('local', memoKey(code, tId), String(team));
      setView({ kind: 'result', team, fresh: false });
      return;
    }
    setBusy(true);
    setError('');
    const res = await postDraw(appBase(), code, { tId, team, device: deviceId() });
    setBusy(false);
    if (res !== 'ok') {
      setError(failText(res));
      refresh();
      return;
    }
    store.set('local', memoKey(code, tId), String(team));
    remembered.current = team;
    setSlow(false);
    setView({ kind: 'spin', team, since: Date.now() });
    window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
  };

  const head = (
    <>
      <PageHead eyebrow="Auslosung der Staffeln" title={title} sub={sub} />
      <div className="mb-4 flex items-center gap-3">
        <Bib index={entry.index} size={34} label={entry.label} />
        <p className="min-w-0 flex-1 leading-snug">
          <span className="block font-semibold" style={{ overflowWrap: 'anywhere' }}>
            {entry.label}
          </span>
          <span className="block text-sm text-ink-2">
            {draw.picks.length} von {total} Mannschaften gezogen{closed ? ', Auslosung beendet' : ''}
          </span>
        </p>
        {back && (
          <button type="button" className="btn btn-ghost btn-sm shrink-0" style={{ minHeight: 44 }} onClick={back}>
            Wechseln
          </button>
        )}
      </div>
    </>
  );

  /* ---------------------------------------------------------------- Trommel */
  if (view.kind === 'spin') {
    return (
      <PageShell label="Auslosung">
        {head}
        <div className="panel p-5" role="status" aria-live="polite">
          <p className="text-center font-semibold" style={{ overflowWrap: 'anywhere' }}>
            {draw.teams[view.team]}
          </p>
          <div className="mt-4">
            <Reel groups={draw.groups} result={null} />
          </div>
          <p className="mt-4 text-center text-ink-2">Das Los wird gezogen …</p>
          {slow && (
            <div className="mt-4">
              <Banner tone="warn">Das Los ist abgeschickt, aber die Turnierleitung hat es noch nicht übernommen. Ihr Gerät muss online sein. Diese Seite wartet weiter.</Banner>
              <button
                type="button"
                className="btn btn-ghost mt-3 w-full"
                style={{ minHeight: 48 }}
                onClick={async () => {
                  setSlow(false);
                  const res = await postDraw(appBase(), code, { tId, team: view.team, device: deviceId() });
                  if (res !== 'ok') refresh();
                  setView({ kind: 'spin', team: view.team, since: Date.now() });
                }}
              >
                <Icon name="reset" size={18} />
                Noch einmal senden
              </button>
            </div>
          )}
        </div>
      </PageShell>
    );
  }

  /* ---------------------------------------------------------------- Ergebnis */
  if (view.kind === 'result') {
    const pick = pickOf(draw, view.team);
    if (!pick) {
      // Zurückgenommen: neu ziehen
      return (
        <PageShell label="Auslosung">
          {head}
          <Banner tone="info">Die Turnierleitung hat das Los für {draw.teams[view.team]} zurückgenommen. Ihr könnt noch einmal ziehen.</Banner>
          <button
            type="button"
            className="btn btn-primary mt-4 w-full"
            style={{ minHeight: 54 }}
            onClick={() => {
              store.set('local', memoKey(code, tId), null);
              remembered.current = -1;
              setTeam(view.team);
              setView({ kind: 'choose' });
            }}
          >
            Weiter
          </button>
        </PageShell>
      );
    }
    const g = pick.group;
    const free = freeSlots(draw);
    return (
      <PageShell label="Auslosung">
        {head}
        <div ref={top} tabIndex={-1} className="panel p-5 outline-none" role="status" style={groupTone(g)}>
          {view.fresh ? (
            <Reel groups={draw.groups} result={g} />
          ) : (
            <div className="dr-reel" data-landed style={groupTone(g)} aria-hidden="true">
              <span className="dr-flood dr-flood-still" />
              <span className="dr-letter">{drawGroupLetter(g)}</span>
            </div>
          )}
          <h2 className="display mt-5 text-center text-[2.3rem] leading-none">Ihr spielt in {drawGroupName(g)}.</h2>
          <p className="mt-2 text-center text-ink-2" style={{ overflowWrap: 'anywhere' }}>
            {draw.teams[view.team]}
            {isComplete(draw) ? '. Die Auslosung ist komplett.' : free[g] > 0 ? `. In ${drawGroupName(g)} ${free[g] === 1 ? 'ist noch 1 Platz' : `sind noch ${free[g]} Plätze`} frei.` : `. ${drawGroupName(g)} ist voll.`}
          </p>
        </div>
        <h2 className="display mb-2 mt-6 text-[1.6rem]">So stehen die Staffeln</h2>
        <Groups draw={draw} mine={view.team} />
        <a className="btn btn-ghost mt-5 w-full" style={{ minHeight: 48 }} href={viewerUrl({ base: appBase(), code })}>
          <Icon name="list" size={18} />
          Zum Spielplan und Live-Stand
        </a>
        <p className="mt-4 text-sm text-ink-3">Die Staffel ist gelost; ein zweiter Druck ändert nichts. Nur die Turnierleitung kann ein Los zurücknehmen.</p>
      </PageShell>
    );
  }

  /* ---------------------------------------------------------------- Mannschaft wählen */
  const choices = open;
  const at = choices.indexOf(team ?? -1);
  const move = (e: KeyboardEvent<HTMLButtonElement>, k: number) => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d || !choices.length) return;
    e.preventDefault();
    const next = (k + d + choices.length) % choices.length;
    setTeam(choices[next]);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };

  return (
    <PageShell label="Auslosung">
      {head}
      {closed ? (
        <Banner tone="info">Die Auslosung ist beendet. Unten steht, wer in welcher Staffel spielt.</Banner>
      ) : (
        <p className="text-ink-2">Wählt eure Mannschaft und drückt einmal auf „Los ziehen“. Das Los verteilt gleichmäßig auf die Staffeln, also die Gruppen der Vorrunde.</p>
      )}

      {!closed && choices.length > 0 && (
        <section className="panel mt-4 p-4" aria-labelledby="dr-wahl">
          <h2 id="dr-wahl" className="panel-h text-[1.45rem]">
            Eure Mannschaft
          </h2>
          <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-labelledby="dr-wahl">
            {choices.map((t, k) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={team === t}
                tabIndex={at === k || (at < 0 && k === 0) ? 0 : -1}
                className="hp-tile"
                onClick={() => {
                  setTeam(t);
                  setError('');
                }}
                onKeyDown={(e) => move(e, k)}
              >
                <span className="hp-dot" aria-hidden="true">
                  <Icon name="check" size={14} strokeWidth={3.4} />
                </span>
                <span style={{ overflowWrap: 'anywhere' }}>{draw.teams[t]}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!closed && (
        <div className="dr-pull-bar">
          <div role="status">
            {error && (
              <p className="dr-pull-error">
                <span className="mt-px shrink-0">
                  <Icon name="alert" size={16} />
                </span>
                <span>{error}</span>
              </p>
            )}
          </div>
          <button type="button" className="dr-pull" aria-disabled={team === null || busy || undefined} onClick={pull}>
            {busy ? (
              <>
                <span className="hp-spin" aria-hidden="true" />
                Wird gesendet …
              </>
            ) : team === null ? (
              'Erst die Mannschaft wählen'
            ) : (
              <>
                <Icon name="shuffle" size={22} strokeWidth={2.4} />
                Los ziehen
              </>
            )}
          </button>
        </div>
      )}

      {done.length > 0 && (
        <>
          <h2 className="display mb-2 mt-7 text-[1.6rem]">{closed ? 'Die Staffeln' : 'Schon gezogen'}</h2>
          <Groups draw={draw} mine={memo} />
        </>
      )}
      <p className="mt-5 text-sm text-ink-3">Jede Mannschaft zieht einmal. Gespeichert werden nur Mannschaft, Staffel, Uhrzeit und eine zufällige Kennung dieses Handys. Kein Name.</p>
    </PageShell>
  );
}

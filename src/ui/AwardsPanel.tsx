/**
 * Auszeichnungen: beste Spielerin / bester Spieler und – bei Sportarten mit Tor – Torhüterin / Torwart.
 * Die Turnierleitung trägt Mannschaft, Rückennummer und Namen ein; Stimmen aus der Abstimmung per
 * QR-Code erscheinen darunter als Vorschlag. Eingetragenes hat im Abschlussprotokoll Vorrang.
 */
import { useEffect, useId, useState } from 'react';
import { useStore } from '../state/store';
import type { Award, AwardCat, TournamentPlan } from '../engine/types';
import { teamName, type Resolved } from '../engine/plan';
import { fairTableFor, fairest, fmtAvg } from '../engine/fairness';
import { hasKeeper, tallyVotes } from '../live/inbox';
import { Bib, Icon, Panel, Select } from './kit';
import { notify } from './uiState';

const CATS: { cat: AwardCat; title: string }[] = [
  { cat: 'player', title: 'Beste Spielerin / bester Spieler' },
  { cat: 'keeper', title: 'Beste Torhüterin / bester Torwart' },
];

const EMPTY: Award = { team: null, no: null, name: '' };
const isFilled = (a: Award | undefined) => !!a && (a.team !== null || a.no !== null || a.name.trim() !== '');

/** Rückennummer 0–99; der Entwurf erlaubt Zwischenstände beim Tippen. */
function NumberField({ id, value, onChange, describedBy }: { id: string; value: number | null; onChange: (v: number | null) => void; describedBy?: string }) {
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  useEffect(() => {
    setDraft((d) => (d === '' && value === null) || Number(d) === value ? d : value === null ? '' : String(value));
  }, [value]);
  return (
    <div className="ctl">
      <input
        id={id}
        name={id}
        className="input num"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={2}
        placeholder="–"
        aria-describedby={describedBy}
        value={draft}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 2);
          setDraft(t);
          onChange(t === '' ? null : Number(t));
        }}
      />
    </div>
  );
}

function AwardRow({ tp, cat, title }: { tp: TournamentPlan; cat: AwardCat; title: string }) {
  const { state, dispatch } = useStore();
  const uid = useId();
  const award = state.awards?.[tp.cfg.id]?.[cat];
  const cur = award ?? EMPTY;
  const filled = isFilled(award);
  const tally = tallyVotes(state.votes, tp.cfg.id, cat);
  const total = tally.reduce((s, t) => s + t.count, 0);
  const top = tally.slice(0, 3);
  const leaders = tally.filter((t) => tally.length && t.count === tally[0].count);
  const tie = leaders.length > 1;
  const hintId = `${uid}-hint`;

  const set = (patch: Partial<Award>) => {
    const next = { ...cur, ...patch };
    dispatch({ type: 'award', tId: tp.cfg.id, cat, value: isFilled(next) ? next : null });
  };

  const teamOptions = tp.cfg.teams.map((_, i) => ({ value: String(i), label: teamName(tp, i) }));
  const sameAsLeader = !tie && leaders[0] && cur.team === leaders[0].team && cur.no === leaders[0].no;

  return (
    <fieldset className="inset min-w-0 p-3.5" aria-describedby={hintId}>
      <legend className="sr-only">
        {title}, {tp.label}
      </legend>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold text-ink-2" aria-hidden="true">
          {title}
        </p>
        {/* bleibt stehen (aria-disabled statt verschwinden), damit der Fokus nach dem Leeren nicht ins Leere fällt */}
        <button
          type="button"
          className="icon-btn icon-btn-sm shrink-0"
          title="Leeren"
          aria-disabled={!filled}
          onClick={() => {
            if (!filled) return;
            dispatch({ type: 'award', tId: tp.cfg.id, cat, value: null });
            notify(`${title} geleert.`);
          }}
          aria-label={`${title} leeren`}
        >
          <Icon name="trash" size={16} />
        </button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] gap-x-3 gap-y-2.5">
        <Select id={`${uid}-team`} label="Mannschaft" value={cur.team === null ? '' : String(cur.team)} options={teamOptions} placeholder="Wählen …" onChange={(v) => set({ team: v === '' ? null : Number(v) })} />
        <div className="min-w-0">
          <label className="field-label" htmlFor={`${uid}-no`}>
            Nr.
          </label>
          <NumberField id={`${uid}-no`} value={cur.no} onChange={(no) => set({ no })} describedBy={hintId} />
        </div>
        <div className="col-span-2 min-w-0">
          <label className="field-label" htmlFor={`${uid}-name`}>
            Name <span className="font-normal text-ink-3">(freiwillig)</span>
          </label>
          <div className="ctl">
            <input id={`${uid}-name`} name={`${uid}-name`} className="input" autoComplete="off" maxLength={60} placeholder="z. B. Lena Schulz" value={cur.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
        </div>
      </div>

      <div id={hintId} className="mt-3 text-sm">
        {total === 0 ? (
          <p className="text-ink-3">{filled ? 'Steht so im Abschlussprotokoll.' : 'Noch keine Stimme aus der Abstimmung. Leer bleibt im Protokoll Platz zum Eintragen von Hand.'}</p>
        ) : (
          <div className="hairline pt-2.5">
            <p className="mb-1.5 font-semibold text-ink-2">
              Abstimmung: {total} {total === 1 ? 'Stimme' : 'Stimmen'}
            </p>
            <ol className="flex flex-col gap-1">
              {top.map((v, i) => (
                <li key={`${v.team}-${v.no}`} className="flex items-baseline gap-2">
                  <span className="display num w-9 shrink-0 text-[1.25rem]" style={{ color: i === 0 ? 'var(--hot-ink, var(--accent-ink))' : 'var(--ink-2)' }}>
                    {v.no}
                  </span>
                  <span className={`min-w-0 flex-1 truncate ${v.count === tally[0].count ? 'font-semibold' : ''}`}>{teamName(tp, v.team)}</span>
                  <span className="num shrink-0 text-ink-2">
                    {v.count} {v.count === 1 ? 'Stimme' : 'Stimmen'}
                  </span>
                </li>
              ))}
            </ol>
            {tie ? (
              <p className="mt-2 flex items-start gap-1.5 text-ink-2">
                <Icon name="info" size={16} className="mt-px shrink-0" />
                Gleichstand an der Spitze: Die Turnierleitung entscheidet und trägt ein.
              </p>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm mt-2"
                style={{ minHeight: 44 }}
                aria-disabled={sameAsLeader}
                onClick={() => {
                  if (sameAsLeader || !leaders[0]) return;
                  set({ team: leaders[0].team, no: leaders[0].no });
                  notify(`Vorschlag übernommen: ${teamName(tp, leaders[0].team)}, Nr. ${leaders[0].no}.`);
                }}
              >
                <Icon name="check" size={16} />
                {sameAsLeader ? 'Vorschlag übernommen' : 'Vorschlag übernehmen'}
              </button>
            )}
          </div>
        )}
      </div>
    </fieldset>
  );
}

/** Fair-Play: fairste Mannschaft und aufklappbare Tabelle; Noten und Wahl kommen aus der Ergebnisliste und den Spielberichten. */
function FairPlay({ tp, res }: { tp: TournamentPlan; res: Resolved | null }) {
  const { state } = useStore();
  const rows = fairTableFor(tp, state.fairness, res, state.fairPick);
  const rated = rows.filter((r) => r.rank !== null);
  const best = fairest(rows);
  const anyPick = rows.some((r) => r.picks > 0);
  const why = (r: (typeof rows)[number]) =>
    [r.picks ? `${r.picks}× gewählt` : '', r.avg !== null ? `Ø ${fmtAvg(r.avg)}${best.length === 1 ? ` aus ${r.rated} ${r.rated === 1 ? 'Spiel' : 'Spielen'}` : ''}` : ''].filter(Boolean).join(', ');
  return (
    <div className="inset mt-3 min-w-0 p-3.5">
      <p className="text-sm font-semibold text-ink-2">Fair-Play</p>
      {rated.length === 0 ? (
        <p className="mt-1 text-sm text-ink-3">Fairness-Noten und die Fair-Play-Mannschaft trägst du in der Ergebnisliste je Spiel ein, wie auf der Schiedsrichterkarte. Spielberichte per Handy kommen von selbst dazu.</p>
      ) : (
        <>
          <p className="mt-1">
            <span className="text-ink-2">{best.length > 1 ? 'Fairste Mannschaften: ' : 'Fairste Mannschaft: '}</span>
            {best.map((r, i) => (
              <span key={r.team}>
                {i > 0 && <span className="text-ink-2">, </span>}
                <span className="font-semibold">{teamName(tp, r.team)}</span>
              </span>
            ))}
            <span className="num text-ink-2"> ({why(best[0])})</span>
          </p>
          {best.length > 1 && <p className="mt-1 text-sm text-ink-3">Gleichstand: Die Turnierleitung entscheidet.</p>}
          <details className="mt-2">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
              <Icon name="down" size={16} className="chev shrink-0 text-ink-3" />
              Fair-Play-Tabelle
            </summary>
            <div className="scroll-x" role="region" aria-label={`Fair-Play-Tabelle ${tp.label}`} tabIndex={0}>
              <table className="table mt-1">
                <thead>
                  <tr>
                    <th className="l" style={{ width: 40 }}>
                      Pl.
                    </th>
                    <th className="l">Mannschaft</th>
                    {anyPick && <th>gewählt</th>}
                    <th>benotet</th>
                    <th>Ø</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.team}>
                      <td className="l">{r.rank ?? '–'}</td>
                      <td className={`l wrapcell ${r.rank === 1 ? 'font-semibold' : ''}`}>{teamName(tp, r.team)}</td>
                      {anyPick && <td className="num">{r.picks}</td>}
                      <td className="num">{r.rated}</td>
                      <td className="num">{fmtAvg(r.avg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-xs text-ink-3">Zuerst zählt, wie oft die Schiedsrichter eine Mannschaft als Fair-Play-Mannschaft gewählt haben, dann der Durchschnitt der Noten 1 (sehr fair) bis 5 (unfair).</p>
          </details>
        </>
      )}
    </div>
  );
}

export function AwardsPanel() {
  const { state, dispatch, plans, resolved } = useStore();
  const votes = state.votes ?? [];
  if (!plans.length) return null;
  return (
    <Panel
      id="auszeichnungen"
      reveal
      title="Auszeichnungen"
      action={
        votes.length > 0 ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              dispatch({ type: 'clearVotes' });
              notify('Alle Stimmen gelöscht.');
            }}
          >
            Stimmen löschen
          </button>
        ) : undefined
      }
    >
      <p className="mb-4 text-sm text-ink-2">
        Trage die Besten mit Mannschaft und Rückennummer ein. Was hier steht, kommt samt Fair-Play-Wertung ins Abschlussprotokoll; ohne Eintrag zählt die Abstimmung per QR-Code{votes.length ? ` (bisher ${votes.length} ${votes.length === 1 ? 'Stimme' : 'Stimmen'})` : ''}.
      </p>
      <div className="flex flex-col gap-5">
        {plans.map((tp) => (
          <section key={tp.cfg.id} aria-label={`Auszeichnungen ${tp.label}`}>
            {plans.length > 1 && (
              <h4 className="mb-2 flex items-center gap-2 font-semibold">
                <Bib index={tp.index} size={24} label={tp.label} />
                {tp.label}
              </h4>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {CATS.filter((c) => c.cat === 'player' || hasKeeper(tp.cfg.sport)).map((c) => (
                <AwardRow key={c.cat} tp={tp} cat={c.cat} title={c.title} />
              ))}
            </div>
            <FairPlay tp={tp} res={resolved[tp.index] ?? null} />
          </section>
        ))}
      </div>
    </Panel>
  );
}

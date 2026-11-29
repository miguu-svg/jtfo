import { useLayoutEffect, useState, type CSSProperties, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useStore } from '../state/store';
import { Bib, Field, Icon, Panel, Segmented, Select, Slider, StepHead, Stepper, Switch, TextInput, tColor, type Option } from './kit';
import { OriginChip } from './OriginChip';
import { DrawPanel } from '../live/DrawPanel';
import { SpotCard } from './fx';
import { Court, CourtGlyph, courtSpec } from './Courts';
import { notify, reducedMotion, selectTournament, useSelectedTournament } from './uiState';
import { GENDER_CHOICE, GENDER_SHORT, PARAM_LABELS, RULESETS, RULESET_ORDER, SPORT_ORDER, availableTiebreakers, gendersFor, playTimeLabel, pointsLabel, rulesetOf, sportName, tiebreakLabel } from '../engine/rules';
import { FORMAT_HINTS, FORMAT_LABELS, MAX_TEAMS, MIN_TEAMS, autoFormat, availableFormats, buildStructure } from '../engine/formats';
import { slotMinutes } from '../engine/scheduler';
import { fmtDur } from '../engine/time';
import type { AppState, FormatId, ParamKey, RuleParams, RulesetId, SportId, TiebreakKey, TournamentCfg, TournamentPlan } from '../engine/types';
const LETTER = 'abcdefghijklmnopqrstuvwxyz';

/**
 * Knöpfe, die gerade nichts tun können, bleiben fokussierbar (aria-disabled statt disabled):
 * So fällt der Fokus nicht auf die Seite zurück, wenn sich ein Knopf mit dem eigenen Klick erledigt.
 */
const OFF = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:before:opacity-0 aria-disabled:active:transform-none';

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/**
 * Meldung zum Wechsel der Sportart. Sie nennt, was dabei verloren geht:
 * Ergebnisse haben in jeder Sportart eine andere Form, eigene Regelwerte gelten nur für die alte.
 * Leer, wenn nichts verloren geht.
 */
export function sportChangeNote(state: AppState, t: TournamentCfg, sport: SportId): string {
  if (sport === t.sport) return '';
  const results = Object.keys(state.results).filter((k) => k.startsWith(`${t.id}:`) && state.results[k].some((v) => v !== null && v !== undefined)).length;
  const rules = Object.keys(t.overrides).length;
  const lost: string[] = [];
  if (results) lost.push(plural(results, 'Ergebnis', 'Ergebnisse'));
  if (rules) lost.push(plural(rules, 'eigener Regelwert', 'eigene Regelwerte'));
  if (!lost.length) return '';
  return `Sportart geändert: ${sportName(sport)}. ${lost.join(' und ')} entfernt.`;
}

/** Meldung zum Wechsel des Regelwerks: Sie nennt das neue Regelwerk und, ob eigene Werte verloren gehen. */
export function rulesetChangeNote(t: TournamentCfg, ruleset: RulesetId): string {
  if (ruleset === rulesetOf(t.ruleset).id) return '';
  const rules = Object.keys(t.overrides).length;
  const name = RULESETS[ruleset].name;
  return rules ? `Regeln: ${name}. ${plural(rules, 'eigener Regelwert', 'eigene Regelwerte')} entfernt.` : `Regeln: ${name}.`;
}

/** Auswahl des Regelwerks, z. B. „Allgemein“ oder „Jugend trainiert für Olympia“. */
export const rulesetOptions: Option<RulesetId>[] = RULESET_ORDER.map((id) => ({ value: id, label: RULESETS[id].name, hint: RULESETS[id].document ? RULESETS[id].long : RULESETS[id].description }));

/** Auswahl der Sportarten eines Regelwerks; bei einer Vorlage mit Fundstelle. */
export function sportOptionsFor(ruleset: RulesetId | undefined): Option<SportId>[] {
  const rs = rulesetOf(ruleset);
  return SPORT_ORDER.map((s) => ({ value: s, label: rs.sports[s].name, hint: rs.document ? `Abschnitt ${rs.sports[s].section}` : undefined, icon: <CourtGlyph sport={s} size={22} /> }));
}

function shuffle<T>(list: T[]): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ------------------------------------------------------------------ */
/* Turnier-Reiter: das Leibchen wandert aus Schritt 1 hierher           */
/* ------------------------------------------------------------------ */

function Tabs({ plans, active }: { plans: TournamentPlan[]; active: TournamentPlan }) {
  const n = plans.length;
  const i = active.index;
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = plans[(i + d + n) % n];
    selectTournament(next.cfg.id);
    document.getElementById(`tab-${next.cfg.id}`)?.focus();
  };
  return (
    <div className="rise scroll-x -mx-1 mb-6 px-1 pb-1" style={{ '--i': 1 } as CSSProperties}>
      <div role="tablist" aria-label="Turnier auswählen" onKeyDown={onKey} className="inset relative grid p-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, minWidth: `${n * 12}rem`, borderRadius: 'var(--r-3)' }}>
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-1 left-1" style={{ width: `calc((100% - 0.5rem) / ${n})`, transform: `translateX(${i * 100}%)`, transition: 'transform var(--dur-3) var(--spring-soft)' }}>
          <span className="relative block h-full overflow-hidden border border-line-strong bg-thumb" style={{ borderRadius: 'calc(var(--r-3) - 4px)', boxShadow: 'var(--e1)' }}>
            <span className="absolute inset-x-4 bottom-0 h-[3px] rounded-t-full" style={{ background: tColor(i) }} />
          </span>
        </span>
        {plans.map((p) => {
          const on = p.cfg.id === active.cfg.id;
          return (
            <button key={p.cfg.id} id={`tab-${p.cfg.id}`} type="button" role="tab" aria-selected={on} aria-controls="tournament-panel" tabIndex={on ? 0 : -1} onClick={() => selectTournament(p.cfg.id)} className="relative flex min-h-[3.75rem] min-w-0 items-center gap-3 px-3 py-2 text-left" style={{ borderRadius: 'calc(var(--r-3) - 4px)' }}>
              <Bib index={p.index} size={40} label={`Turnier ${p.index + 1}`} vt={`bib-${p.index}`} />
              <span className="min-w-0">
                <span className="block truncate font-semibold leading-tight" style={{ color: on ? 'var(--ink)' : 'var(--ink-2)' }}>
                  {p.rules.sport.name}
                </span>
                <span className="block truncate text-sm leading-snug text-ink-3">
                  {[p.cfg.classId.trim(), GENDER_SHORT[p.cfg.gender]].filter(Boolean).join(' ') || 'offen'}, {p.cfg.teams.length} Teams
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sportart und Klasse                                                 */
/* ------------------------------------------------------------------ */

function Basics({ tp }: { tp: TournamentPlan }) {
  const { state, dispatch } = useStore();
  const t = tp.cfg;
  const rs = tp.rules.ruleset;
  const mod = tp.rules.sport;
  const allowed = gendersFor(tp.rules);
  const patch = (p: Partial<typeof t>) => dispatch({ type: 'tournament', id: t.id, patch: p });
  const setSport = (sport: SportId) => {
    const note = sportChangeNote(state, t, sport);
    patch({ sport });
    if (note) notify(note);
  };
  const setRuleset = (ruleset: RulesetId) => {
    const note = rulesetChangeNote(t, ruleset);
    patch({ ruleset });
    if (note) notify(note);
  };
  // freie Klassen: Vorschläge; Vorlage: Klassen der Ausschreibung
  const chips = rs.freeClasses ? rs.classSuggestions.map((id) => ({ id, title: undefined as string | undefined })) : mod.classes.map((c) => ({ id: c.id, title: `${c.years}, ${c.program}` }));

  return (
    <Panel i={2} title="Regeln, Sportart und Klasse">
      <div className="grid gap-4">
        <Select id={`b-ruleset-${t.id}`} label="Regeln" value={rs.id} options={rulesetOptions} onChange={setRuleset} hint={rs.description} />
        <Select id={`b-sport-${t.id}`} label="Sportart" value={t.sport} options={sportOptionsFor(rs.id)} onChange={setSport} />
        <div className="min-w-0">
          <TextInput id={`b-class-${t.id}`} label={rs.freeClasses ? 'Klasse oder Wettbewerb' : 'Wettkampfklasse'} value={t.classId} onChange={(classId) => patch({ classId })} placeholder={rs.freeClasses ? 'z. B. Herren, U12, Firmenteams …' : 'z. B. U14 …'} />
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={rs.freeClasses ? 'Vorschläge' : `Klassen der Vorlage ${rs.name}`}>
            {chips.map((c) => {
              const on = c.id === t.classId;
              return (
                <button key={c.id} type="button" className="btn btn-ghost btn-sm" aria-pressed={on} title={c.title} onClick={() => patch({ classId: c.id })} style={on ? { background: 'var(--strong)', color: 'var(--on-strong)', borderColor: 'transparent', minHeight: 44 } : { minHeight: 44 }}>
                  {c.id}
                </button>
              );
            })}
          </div>
        </div>
        <div className="min-w-0">
          <span className="field-label">{rs.freeClasses ? 'Wettbewerb' : 'Geschlecht'}</span>
          {allowed.length > 1 ? (
            <Segmented label={rs.freeClasses ? 'Wettbewerb' : 'Geschlecht'} className="w-full" value={t.gender} onChange={(gender) => patch({ gender })} options={allowed.map((g) => ({ value: g, label: GENDER_CHOICE[g] }))} />
          ) : (
            <div className="input text-ink-2">{GENDER_CHOICE[allowed[0]]}</div>
          )}
        </div>
      </div>
      {rs.freeClasses ? null : tp.rules.cls ? (
        <p className="mt-4 text-sm text-ink-3">
          <span className="font-semibold text-ink-2">{tp.rules.cls.id}:</span> Jahrgänge {tp.rules.cls.years}. {tp.rules.cls.program}.
        </p>
      ) : (
        <p className="mt-4 flex gap-2.5 rounded-[14px] px-3.5 py-3 text-sm" style={{ background: 'var(--accent-soft)' }}>
          <span className="mt-0.5 shrink-0" style={{ color: 'var(--accent-ink)' }}>
            <Icon name="info" size={18} />
          </span>
          <span>
            {t.classId ? `Die Klasse ${t.classId}` : 'Eine Klasse ohne Namen'} ist für {mod.name} in der Vorlage „{rs.name}“ nicht ausgeschrieben. Es gelten die Standardwerte der Sportart. Ausgeschrieben sind: {mod.classes.map((c) => c.id).join(', ')}.
          </span>
        </p>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Das Spielfeld                                                       */
/* ------------------------------------------------------------------ */

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="eyebrow">{label}</div>
      <div className="font-semibold leading-snug">{value}</div>
    </div>
  );
}

function CourtPanel({ tp }: { tp: TournamentPlan }) {
  const t = tp.cfg;
  const spec = courtSpec(t.sport, t.classId, t.gender);
  const notes = tp.rules.cls?.notes ?? [];
  return (
    <Panel i={2} title="Das Spielfeld">
      <div className="overflow-hidden rounded-[14px] p-3 sm:p-4" style={{ background: 'var(--court)', boxShadow: 'inset 0 0 0 1px var(--line), inset 0 2px 10px rgba(10, 15, 26, 0.1)' }}>
        <Court sport={t.sport} classId={t.classId} gender={t.gender} surface="none" players dims className="mx-auto block max-h-[280px] w-full" title={`${tp.rules.sport.name}: ${spec.label}`} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <Fact label="Feld" value={spec.label} />
        <Fact label="Maße" value={<span className="num">{spec.dims}</span>} />
        <Fact label="Auf dem Feld" value={<span className="num">{spec.players} gegen {spec.players}</span>} />
      </div>
      {spec.note && <p className="mt-2 text-sm text-ink-3">{spec.note.replace(/\.\s*$/, '')}.</p>}
      {notes.length > 0 && (
        <ul className="hairline mt-4 space-y-1.5 pt-4 text-sm text-ink-2">
          {notes.map((n, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: tColor(tp.index) }} />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Mannschaften                                                        */
/* ------------------------------------------------------------------ */

/** „2 und 5", „1, 3 und 4" */
const listDe = (items: (string | number)[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`);

function TeamsPanel({ tp }: { tp: TournamentPlan }) {
  const { state, dispatch } = useStore();
  const t = tp.cfg;
  const groupOf = (i: number) => tp.structure.groups.findIndex((g) => g.includes(i));
  const twoGroups = tp.structure.groups.length > 1;
  const setTeams = (teams: string[]) => dispatch({ type: 'tournament', id: t.id, patch: { teams } });
  const dupId = `teams-dup-${t.id}`;

  // Geprüft wird, was fertig eingegeben ist: Ein Name, der gerade getippt wird, löst mitten im Wort
  // keine Meldung aus. War das Feld schon doppelt, verschwindet der Hinweis, sobald der Name eindeutig ist.
  const [editing, setEditing] = useState<{ i: number; wasDup: boolean } | null>(null);
  const norm = (n: string) => n.trim().toLowerCase();
  const counted = (i: number) => !(editing && editing.i === i && !editing.wasDup);
  const dupGroups: { name: string; idx: number[] }[] = [];
  t.teams.forEach((raw, i) => {
    const n = norm(raw);
    if (!n || !counted(i)) return;
    const g = dupGroups.find((x) => norm(x.name) === n);
    if (g) g.idx.push(i);
    else dupGroups.push({ name: raw.trim(), idx: [i] });
  });
  const dups = dupGroups.filter((g) => g.idx.length > 1);
  const isDup = (i: number) => dups.some((g) => g.idx.includes(i));
  const hasResults = Object.keys(state.results).some((k) => k.startsWith(`${t.id}:`) && state.results[k].some((v) => v !== null && v !== undefined));
  // Während der Auslosung per Handy stehen die Mannschaften fest: Die Ziehungen beziehen sich auf diese Liste.
  const locked = state.draw?.[t.id]?.status === 'open';

  // Eine ganze Liste einfügen: nur dann eingreifen, wenn wirklich mehrere Einträge kommen.
  const onPaste = (i: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    const lines = e.clipboardData
      .getData('text')
      .split(/\r?\n|\t|;/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const next = t.teams.slice();
    lines.forEach((line, k) => {
      if (i + k < MAX_TEAMS) next[i + k] = line;
    });
    setTeams(next.map((n) => n ?? ''));
  };

  return (
    <Panel
      i={3}
      title="Mannschaften"
      action={
        locked ? (
          <span className="text-sm font-semibold text-ink-2">{t.teams.length} Mannschaften</span>
        ) : (
          <Stepper id={`teams-n-${t.id}`} label="Anzahl Mannschaften" compact value={t.teams.length} min={MIN_TEAMS} max={MAX_TEAMS} onChange={(n) => dispatch({ type: 'teamCount', id: t.id, n })} />
        )
      }
    >
      {locked && (
        <p className="inset mb-4 flex gap-2.5 px-3.5 py-3 text-sm font-medium">
          <span className="mt-px shrink-0" style={{ color: 'var(--hot-ink)' }}>
            <Icon name="shuffle" size={18} />
          </span>
          Die Auslosung per Handy läuft. Bis sie beendet ist, bleiben Namen und Anzahl der Mannschaften so, wie sie sind.
        </p>
      )}
      <ol className="grid gap-x-3.5 gap-y-2.5 sm:grid-cols-2">
        {t.teams.map((name, i) => {
          const dup = isDup(i);
          const group = tp.structure.groupNames[groupOf(i)];
          return (
            <li key={i} className="flex min-w-0 items-center gap-2">
              <span className="display num w-6 shrink-0 text-right text-[1.5rem]" style={{ color: 'var(--ink-3)' }} aria-hidden="true">
                {i + 1}
              </span>
              <div className="ctl min-w-0 flex-1">
                <input
                  id={`team-${t.id}-${i}`}
                  name={`team-${t.id}-${i}`}
                  autoComplete="off"
                  className="input min-w-0 text-[0.9rem]"
                  style={{ paddingInline: 11, borderColor: dup ? 'var(--bad)' : undefined }}
                  aria-label={`Mannschaft ${i + 1}${twoGroups && group ? `, ${group}` : ''}`}
                  aria-invalid={dup}
                  aria-describedby={dup ? dupId : undefined}
                  onFocus={() => setEditing({ i, wasDup: isDup(i) })}
                  onBlur={() => setEditing(null)}
                  value={name}
                  readOnly={locked}
                  placeholder={`Team ${i + 1} …`}
                  onPaste={onPaste(i)}
                  onChange={(e) => {
                    const next = t.teams.slice();
                    next[i] = e.target.value;
                    setTeams(next);
                  }}
                />
              </div>
              {twoGroups && group && (
                <span className="display flex h-8 w-7 shrink-0 items-center justify-center rounded-[9px] text-[1.1rem]" style={{ background: 'var(--surface-3)', color: 'var(--ink-2)' }} title={group} aria-hidden="true">
                  {group.replace('Staffel ', '')}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {/* Der Bereich steht immer da; so wird der Hinweis vorgelesen, wenn er erscheint, ohne die Eingabe zu unterbrechen. */}
      <div id={dupId} role="status">
        {dups.length > 0 && (
          <p className="mt-4 flex gap-2.5 rounded-[14px] px-3.5 py-3 text-sm font-medium" style={{ color: 'var(--bad)', background: 'color-mix(in srgb, var(--bad) 9%, transparent)' }}>
            <span className="mt-0.5 shrink-0">
              <Icon name="alert" size={18} />
            </span>
            <span>
              {dups.map((g) => `„${g.name}“ steht bei Mannschaft ${listDe(g.idx.map((i) => i + 1))}`).join('; ')}. Ergänze zum Beispiel „1“ und „2“, damit Spielplan und Tabelle eindeutig bleiben.
            </span>
          </p>
        )}
      </div>
      {!locked && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ minHeight: 44 }}
            onClick={() => {
              setTeams(shuffle(t.teams));
              notify(hasResults ? 'Reihenfolge neu gemischt. Eingetragene Ergebnisse bleiben an ihrem Listenplatz.' : 'Reihenfolge neu gemischt.');
            }}
          >
            <Icon name="shuffle" size={16} />
            Reihenfolge mischen
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ minHeight: 44 }}
            onClick={() => {
              const next = t.teams.map((_, i) => `Team ${i + 1}`);
              if (next.every((n, i) => n === t.teams[i])) {
                notify('Die Platzhalter stehen schon in der Liste.', false);
                return;
              }
              setTeams(next);
              notify('Alle Namen durch „Team 1“, „Team 2“ … ersetzt.');
            }}
          >
            Platzhalter einsetzen
          </button>
        </div>
      )}
      <p className="mt-3 text-sm text-ink-3">
        {twoGroups
          ? 'Die Reihenfolge der Liste verteilt die Mannschaften abwechselnd auf Staffel A und B. Eine Staffel ist eine Gruppe der Vorrunde. Sollen die Mannschaften ihre Staffel selbst ziehen, nutze darunter die Auslosung per Handy.'
          : 'Die Reihenfolge der Liste bestimmt, wann wer gegen wen spielt.'}{' '}
        Eine ganze Liste fügst du aus einer Tabelle ein: eine Mannschaft je Zeile.
      </p>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Spielmodus                                                          */
/* ------------------------------------------------------------------ */

function FormatPanel({ tp }: { tp: TournamentPlan }) {
  const { state, dispatch } = useStore();
  const t = tp.cfg;
  const n = t.teams.length;
  const options: FormatId[] = ['auto', ...availableFormats(n)];
  const patch = (p: Partial<typeof t>) => dispatch({ type: 'tournament', id: t.id, patch: p });
  const groups = tp.structure.groups.length > 1;
  const minGroup = Math.min(...tp.structure.groups.map((g) => g.length));

  const info = (format: FormatId) => {
    const s = buildStructure(t.id, n, format, t.place3, t.placement);
    const g = slotMinutes(tp, false, state.venue).slot;
    const k = slotMinutes(tp, true, state.venue).slot;
    const total = s.matches.reduce((sum, m) => sum + (m.phase === 'ko' ? k : g), 0);
    const perTeam = Math.max(...Array.from({ length: n }, (_, i) => s.matches.filter((m) => m.a === i || m.b === i).length));
    return { games: s.matches.length, total, perTeam };
  };
  // Ein gespeicherter Modus, den es für diese Teamzahl nicht gibt, fällt auf den Standard zurück.
  const sel: FormatId = options.includes(t.format) ? t.format : 'auto';
  const current = info(sel);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = options[(options.indexOf(sel) + d + options.length) % options.length];
    patch({ format: next });
    document.getElementById(`format-${t.id}-${next}`)?.focus();
  };

  return (
    <Panel i={3} title="Spielmodus">
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Spielmodus" onKeyDown={onKey}>
        {options.map((f) => {
          const x = info(f);
          const on = sel === f;
          const label = f === 'auto' ? FORMAT_LABELS[autoFormat(n)] : FORMAT_LABELS[f];
          const rs = tp.rules.ruleset;
          const hint =
            f === 'auto'
              ? n >= rs.groupsFrom
                ? rs.document
                  ? 'Ab sechs Mannschaften sieht die Broschüre zwei Staffeln mit Halbfinals vor.'
                  : 'Ab sechs Mannschaften: zwei Staffeln (Gruppen der Vorrunde), danach Halbfinals. So hat jede Mannschaft genug Spiele, und der Tag wird nicht zu lang.'
                : 'Bis fünf Mannschaften spielt jeder gegen jeden.'
              : FORMAT_HINTS[f];
          return (
            <SpotCard
              key={f}
              as="button"
              type="button"
              id={`format-${t.id}-${f}`}
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              tilt={3}
              onClick={() => patch({ format: f })}
              className="flex min-w-0 flex-col items-start gap-2 p-4 text-left"
              style={{ borderRadius: 'var(--r-2)', background: on ? 'var(--accent-soft)' : 'var(--surface-2)', boxShadow: on ? '0 0 0 2px var(--accent-ink), var(--e1)' : 'inset 0 0 0 1px var(--line)' }}
            >
              <span className="flex w-full items-start justify-between gap-3">
                <span className="min-w-0">
                  {f === 'auto' && <span className="chip chip-src mb-1.5">{tp.rules.ruleset.document ? 'Nach Broschüre' : 'Empfohlen'}</span>}
                  <span className="block font-semibold leading-snug">{label}</span>
                </span>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: on ? 'var(--accent)' : 'transparent', color: 'var(--on-accent)', boxShadow: on ? 'inset 0 0 0 1px var(--accent-edge, transparent)' : 'inset 0 0 0 1.5px var(--line-strong)' }} aria-hidden="true">
                  {on && (
                    <span className="pop inline-flex">
                      <Icon name="check" size={14} strokeWidth={3} />
                    </span>
                  )}
                </span>
              </span>
              <span className="block text-sm leading-snug text-ink-2">{hint}</span>
              <span className="num mt-auto flex w-full items-baseline gap-2 pt-1">
                <span className="display text-[2rem]">{x.games}</span>
                <span className={`text-sm ${on ? 'text-ink-2' : 'text-ink-3'}`}>Spiele, zusammen rund {fmtDur(x.total)} auf den Feldern</span>
              </span>
            </SpotCard>
          );
        })}
      </div>
      {groups && (
        <div className="hairline mt-5 grid gap-x-6 pt-3 sm:grid-cols-2">
          <Switch label="Spiel um Platz 3" checked={t.place3} onChange={(place3) => patch({ place3 })} hint="Ohne dieses Spiel teilen sich die unterlegenen Mannschaften den dritten Platz." />
          {minGroup >= 3 && <Switch label="Platzierungsspiele ab Platz 5" checked={t.placement} onChange={(placement) => patch({ placement })} hint="Die Dritten beider Staffeln spielen um Platz 5, die Vierten um Platz 7 und so weiter." />}
        </div>
      )}
      <p className="mt-4 text-sm text-ink-3">
        Gewählt: <span className="num font-semibold text-ink">{tp.structure.matches.length} Spiele</span>, zusammen rund <span className="num font-semibold text-ink">{fmtDur(current.total)}</span> auf den Feldern, höchstens {current.perTeam} Vorrundenspiele je Mannschaft.
      </p>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Felder und Beginn                                                   */
/* ------------------------------------------------------------------ */

function CourtsPanel({ tp }: { tp: TournamentPlan }) {
  const { state, dispatch } = useStore();
  const t = tp.cfg;
  const n = state.venue.courts;
  const all = !t.courts || t.courts.length === 0;
  const toggle = (c: number) => {
    const cur = all ? Array.from({ length: n }, (_, i) => i) : (t.courts as number[]);
    const next = cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c].sort((a, b) => a - b);
    dispatch({ type: 'tournament', id: t.id, patch: { courts: next.length === 0 || next.length === n ? null : next } });
  };
  return (
    <Panel reveal title="Felder und Beginn">
      <span className="field-label">Hier darf dieses Turnier spielen</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Erlaubte Felder">
        {state.venue.courtNames.slice(0, n).map((name, c) => {
          const on = all || (t.courts as number[]).includes(c);
          return (
            <button key={c} type="button" aria-pressed={on} disabled={n === 1} onClick={() => toggle(c)} className="btn btn-sm" style={{ minHeight: 44, background: on ? tColor(tp.index) : 'transparent', color: on ? 'var(--on-t)' : 'var(--ink-2)', borderColor: on ? 'transparent' : 'var(--line-strong)' }}>
              <span className="inline-flex w-4 justify-center">{on ? <Icon name="check" size={16} strokeWidth={2.6} /> : <Icon name="plus" size={16} />}</span>
              {name || `Feld ${c + 1}`}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-ink-3">{tp.rules.sport.courtHint}</p>
      <div className="hairline mt-5 pt-4">
        <Field label="Frühester Spielbeginn" htmlFor={`nb-${t.id}`} hint="Zum Beispiel, wenn die Mannschaften später anreisen. Leer lassen: Das Turnier beginnt mit dem ersten Spiel des Tages.">
          <div className="flex max-w-[16rem] gap-2">
            <div className="ctl min-w-0 flex-1">
              <input id={`nb-${t.id}`} name={`nb-${t.id}`} autoComplete="off" className="input" type="time" value={t.notBefore ?? ''} onChange={(e) => dispatch({ type: 'tournament', id: t.id, patch: { notBefore: e.target.value || null } })} />
            </div>
            <button type="button" className={`icon-btn ${OFF}`} aria-label="Frühesten Spielbeginn löschen" aria-disabled={!t.notBefore} onClick={() => t.notBefore && dispatch({ type: 'tournament', id: t.id, patch: { notBefore: null } })}>
              <Icon name="x" size={18} />
            </button>
          </div>
        </Field>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Regeln und Wertung                                                  */
/* ------------------------------------------------------------------ */

const LIMITS: Partial<Record<ParamKey, { min: number; max: number; step?: number }>> = {
  periods: { min: 1, max: 4 },
  periodMin: { min: 3, max: 45 },
  koPeriodMin: { min: 3, max: 45 },
  breakMin: { min: 0, max: 15 },
  estMatchMin: { min: 10, max: 150, step: 5 },
  estKoMatchMin: { min: 10, max: 150, step: 5 },
  changeoverMin: { min: 0, max: 20 },
  minRestMin: { min: 0, max: 90, step: 5 },
  setsToWin: { min: 1, max: 3 },
  setPoints: { min: 11, max: 30 },
  decidingSetPoints: { min: 11, max: 30 },
  ptsWin: { min: 0, max: 5 },
  ptsDraw: { min: 0, max: 5 },
  ptsLoss: { min: 0, max: 5 },
};

/** Minutenwerte bekommen einen Regler, kleine Anzahlen Minus und Plus. */
const MINUTES = new Set<ParamKey>(['periodMin', 'koPeriodMin', 'breakMin', 'estMatchMin', 'estKoMatchMin', 'changeoverMin', 'minRestMin']);

function RuleRow({ tp, k, max }: { tp: TournamentPlan; k: ParamKey; max?: number }) {
  const { dispatch } = useStore();
  const meta = tp.rules.meta[k];
  const dev = tp.rules.deviations.find((d) => d.key === k);
  const changed = !!dev;
  const value = tp.rules.params[k];
  const lim = LIMITS[k] ?? { min: 1, max: max ?? 8 };
  const id = `rule-${tp.cfg.id}-${k}`;
  const set = (v: RuleParams[ParamKey] | undefined) => dispatch({ type: 'override', id: tp.cfg.id, key: k, value: v });
  const isBool = typeof value === 'boolean';
  const isMin = MINUTES.has(k);
  const reset = (
    <button type="button" className={`icon-btn ${OFF}`} style={{ width: 44, height: 44 }} aria-label={`${PARAM_LABELS[k]} zurücksetzen`} title={changed ? 'Auf den Standard zurücksetzen' : 'Der Wert entspricht dem Standard'} aria-disabled={!changed} onClick={() => changed && set(undefined)}>
      <Icon name="reset" size={17} />
    </button>
  );
  const text = (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {isBool ? (
          <span id={`${id}-l`} className="font-semibold leading-snug">
            {PARAM_LABELS[k]}
          </span>
        ) : (
          <label htmlFor={id} className="font-semibold leading-snug">
            {PARAM_LABELS[k]}
          </label>
        )}
        <OriginChip meta={meta} changed={changed} />
      </div>
      <p className="mt-0.5 text-sm text-ink-3">
        {dev ? (
          <span className="font-medium text-ink-2">
            Standard: {dev.from}
            {isMin ? ' min' : ''}.{' '}
          </span>
        ) : null}
        {meta.note}
      </p>
    </div>
  );
  if (isMin) {
    // Regler brauchen Länge, damit sich jeder Wert treffen lässt
    return (
      <li className="border-t border-line py-3.5 first:border-t-0">
        {text}
        <div className="mt-1 flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <Slider id={id} label={PARAM_LABELS[k]} bare value={value as number} min={lim.min} max={lim.max} step={lim.step} onChange={(v) => set(v)} />
          </div>
          {reset}
        </div>
      </li>
    );
  }
  return (
    <li className="grid items-center gap-x-5 gap-y-2 border-t border-line py-3.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
      {text}
      <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end">
        {isBool ? <Switch label={value ? 'möglich' : 'nicht möglich'} labelledBy={`${id}-l`} checked={value as boolean} onChange={(v) => set(v)} /> : <Stepper id={id} label={PARAM_LABELS[k]} compact value={value as number} min={lim.min} max={max ?? lim.max} step={lim.step} onChange={(v) => set(v)} />}
        {reset}
      </div>
    </li>
  );
}

/** Einklappbare Gruppe; im Kopf steht, wie viele Werte zu prüfen oder geändert sind. */
function Group({ tp, title, keys, defaultOpen = true, children, summary }: { tp: TournamentPlan; title: string; keys: ParamKey[]; defaultOpen?: boolean; children: ReactNode; summary?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  const changed = keys.filter((k) => tp.rules.deviations.some((d) => d.key === k)).length;
  const check = keys.filter((k) => tp.rules.meta[k].source === 'pruefbar' && !tp.rules.deviations.some((d) => d.key === k)).length;
  return (
    <details className="group border-t border-line first:border-t-0" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-[3.5rem] cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex shrink-0 text-ink-3 group-open:rotate-90" style={{ transition: 'rotate var(--dur-3) var(--spring)' }} aria-hidden="true">
          <Icon name="right" size={18} />
        </span>
        <span className="text-[1.0625rem] font-semibold">{title}</span>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          {changed > 0 && <span className="chip chip-changed">{changed} geändert</span>}
          {check > 0 && <span className="chip chip-check">{check} vor Ort prüfen</span>}
          {changed === 0 && check === 0 && <span className="text-sm text-ink-3">{summary ?? (tp.rules.ruleset.document ? 'wie in der Broschüre' : 'Standardwerte')}</span>}
        </span>
      </summary>
      <div className="rise pb-3 md:pl-[1.875rem]">{children}</div>
    </details>
  );
}

type TbAct = 'up' | 'down' | 'x';

function TiebreakEditor({ tp }: { tp: TournamentPlan }) {
  const { dispatch } = useStore();
  const tid = tp.cfg.id;
  const list = tp.rules.params.tiebreakers;
  const changed = tp.rules.deviations.some((d) => d.key === 'tiebreakers');
  const label = (k: TiebreakKey) => tiebreakLabel(tp.rules.sport, k);
  const set = (v: TiebreakKey[] | undefined) => dispatch({ type: 'override', id: tid, key: 'tiebreakers', value: v });

  // Nach jeder Änderung: wohin der Fokus gehört, was sich bewegt hat und was angesagt wird.
  const [after, setAfter] = useState<{ n: number; focus?: string; moved?: { to: number; from: number } }>({ n: 0 });
  const [say, setSay] = useState('');
  const done = (focus: string | undefined, text: string, moved?: { to: number; from: number }) => {
    setAfter((a) => ({ n: a.n + 1, focus, moved }));
    setSay(text);
  };
  useLayoutEffect(() => {
    if (!after.n) return;
    // Die Liste wird umsortiert; dabei kann der Knopf den Fokus verlieren. Er bekommt ihn gezielt zurück.
    if (after.focus) document.getElementById(after.focus)?.focus({ preventScroll: true });
    if (after.moved && !reducedMotion()) {
      const { to, from } = after.moved;
      const slide = (index: number, cameFrom: number) =>
        document.getElementById(`tb-${tid}-${index}`)?.animate([{ transform: `translateY(${(cameFrom - index) * 100}%)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      slide(to, from);
      slide(from, to);
    }
  }, [after, tid]);

  const btn = (i: number, act: TbAct) => `tb-${tid}-${i}-${act}`;
  const place = (i: number, n: number) => `Jetzt Kriterium ${LETTER[i]}), Platz ${i + 1} von ${n}.`;

  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
    done(btn(j, d < 0 ? 'up' : 'down'), `${label(list[i])} nach ${d < 0 ? 'oben' : 'unten'} verschoben. ${place(j, next.length)}`, { to: j, from: i });
  };
  const remove = (i: number) => {
    if (list.length <= 1) return;
    const next = list.filter((_, j) => j !== i);
    set(next);
    done(btn(Math.min(i, next.length - 1), 'x'), `${label(list[i])} entfernt. Noch ${plural(next.length, 'Kriterium', 'Kriterien')}.`);
  };
  // Angeboten wird nur, was noch nicht in der Liste steht.
  const addable: Option<string>[] = availableTiebreakers(tp.rules.sport)
    .filter((k) => !list.includes(k))
    .map((k) => ({ value: k, label: label(k) }));
  const add = (k: TiebreakKey) => {
    if (list.includes(k)) return;
    const next = [...list, k];
    set(next);
    // Solange es noch etwas hinzuzufügen gibt, bleibt der Fokus auf der Auswahl; sonst geht er zum neuen Eintrag.
    done(addable.length <= 1 ? btn(next.length - 1, 'up') : undefined, `${label(k)} hinzugefügt. ${place(next.length - 1, next.length)}`);
  };
  const reset = () => {
    if (!changed) return;
    set(undefined);
    done(undefined, tp.rules.ruleset.document ? 'Die Reihenfolge der Broschüre ist wiederhergestellt.' : 'Die Standardreihenfolge ist wiederhergestellt.');
  };

  // Ein Kriterium kann in der Reihenfolge einer Vorlage zweimal stehen (erneuter direkter Vergleich);
  // der Schlüssel zählt deshalb mit, das wievielte Vorkommen es ist.
  const keyOf = (i: number) => `${list[i]}#${list.slice(0, i).filter((k) => k === list[i]).length}`;
  const nameOf = (i: number) => (list.filter((k) => k === list[i]).length > 1 ? `${label(list[i])} (Stelle ${i + 1})` : label(list[i]));

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <OriginChip meta={tp.rules.meta.tiebreakers} changed={changed} />
        {tp.rules.meta.tiebreakers.note && <span className="text-sm text-ink-3">{tp.rules.meta.tiebreakers.note}</span>}
        <button type="button" className={`btn btn-ghost btn-sm ml-auto ${OFF}`} style={{ minHeight: 44 }} aria-disabled={!changed} title={changed ? undefined : tp.rules.ruleset.document ? 'Die Reihenfolge entspricht der Broschüre' : 'Die Reihenfolge entspricht dem Standard'} onClick={reset}>
          <Icon name="reset" size={16} />
          {tp.rules.ruleset.document ? 'Reihenfolge der Broschüre' : 'Standardreihenfolge'}
        </button>
      </div>
      <ol className="flex flex-col">
        {list.map((key, i) => (
          <li key={keyOf(i)} id={`tb-${tid}-${i}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-t border-line py-2 first:border-t-0 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <span className="display w-7 shrink-0 text-[1.4rem]" style={{ color: 'var(--ink-3)' }}>
              {LETTER[i]})
            </span>
            <span className="min-w-0 leading-snug">{label(key)}</span>
            <span className="col-span-2 flex justify-end gap-1.5 sm:col-span-1">
              <button type="button" id={btn(i, 'up')} className={`icon-btn ${OFF}`} style={{ width: 44, height: 44 }} aria-label={`${nameOf(i)} nach oben`} aria-disabled={i === 0} onClick={() => move(i, -1)}>
                <Icon name="up" size={17} />
              </button>
              <button type="button" id={btn(i, 'down')} className={`icon-btn ${OFF}`} style={{ width: 44, height: 44 }} aria-label={`${nameOf(i)} nach unten`} aria-disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                <Icon name="down" size={17} />
              </button>
              <button type="button" id={btn(i, 'x')} className={`icon-btn ${OFF}`} style={{ width: 44, height: 44 }} aria-label={`${nameOf(i)} entfernen`} aria-disabled={list.length <= 1} onClick={() => remove(i)}>
                <Icon name="x" size={17} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      {addable.length > 0 ? (
        <Select id={`tb-add-${tid}`} label="Kriterium hinzufügen" hideLabel className="mt-3" value="" placeholder="Kriterium hinzufügen …" options={addable} onChange={(k) => k && add(k as TiebreakKey)} />
      ) : (
        <p className="mt-3 text-sm text-ink-3">Alle Kriterien dieser Sportart stehen in der Liste.</p>
      )}
      <p className="sr-only" role="status">
        {say}
      </p>
    </div>
  );
}

function RulesPanel({ tp }: { tp: TournamentPlan }) {
  const { state, dispatch } = useStore();
  const r = tp.rules;
  const timed = r.params.periods > 0;
  const time: ParamKey[] = timed ? ['periods', 'periodMin', 'koPeriodMin', 'breakMin'] : ['setsToWin', 'setPoints', 'decidingSetPoints', 'estMatchMin', 'estKoMatchMin'];
  const flow: ParamKey[] = state.venue.courts > 1 ? ['changeoverMin', 'minRestMin', 'courtSpan'] : ['changeoverMin', 'minRestMin'];
  const points: ParamKey[] = r.sport.scoring === 'sets' ? ['ptsWin', 'ptsLoss'] : r.params.allowDraw ? ['allowDraw', 'ptsWin', 'ptsDraw', 'ptsLoss'] : ['allowDraw', 'ptsWin', 'ptsLoss'];
  const notes = [...(r.cls?.notes ?? []), ...r.sport.notes];
  const koDiffers = timed && r.params.koPeriodMin !== r.params.periodMin;

  return (
    <Panel
      reveal
      className="mt-5"
      title="Regeln und Wertung"
      action={
        <button
          type="button"
          className={`btn btn-ghost btn-sm ${OFF}`}
          style={{ minHeight: 44 }}
          aria-disabled={r.deviations.length === 0}
          title={r.deviations.length === 0 ? 'Alle Werte entsprechen dem Standard' : undefined}
          onClick={() => {
            if (r.deviations.length === 0) return;
            const n = r.deviations.length;
            dispatch({ type: 'resetOverrides', id: tp.cfg.id });
            notify(`${plural(n, 'Regelwert', 'Regelwerte')} auf den Standard zurückgesetzt.`);
          }}
        >
          <Icon name="reset" size={16} />
          Alle Werte zurücksetzen
        </button>
      }
    >
      <div className="inset grid gap-x-6 gap-y-3 p-4 sm:grid-cols-3">
        <Fact
          label="Grundlage"
          value={
            r.ruleset.document ? (
              <>
                {r.ruleset.document.short}, Abschnitt {r.sport.section}
                <span className="font-normal text-ink-3"> (Seite {r.sport.page})</span>
              </>
            ) : (
              <>
                {r.ruleset.long}
                <span className="font-normal text-ink-3"> (alles anpassbar)</span>
              </>
            )
          }
        />
        <Fact
          label="Spielzeit"
          value={
            <>
              {playTimeLabel(r)}
              {koDiffers && <span className="font-normal text-ink-3">, Finalrunde {playTimeLabel(r, true)}</span>}
            </>
          }
        />
        <Fact label="Punkte" value={pointsLabel(r)} />
      </div>

      <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm text-ink-2 sm:grid-cols-3">
        {r.ruleset.document ? (
          <>
            <li className="flex items-start gap-2">
              <span className="chip chip-src shrink-0">Broschüre</span>
              <span>steht so in der Ausschreibung.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="chip chip-check shrink-0">vor Ort prüfen</span>
              <span>steht nicht in der Broschüre. Hier steht ein üblicher Wert; kläre ihn mit dem Veranstalter.</span>
            </li>
          </>
        ) : (
          <li className="flex items-start gap-2 sm:col-span-2">
            <span className="chip chip-src shrink-0">Standard</span>
            <span>üblicher Wert der Sportart. Passe ihn an deine Ausschreibung an.</span>
          </li>
        )}
        <li className="flex items-start gap-2">
          <span className="chip chip-changed shrink-0">geändert</span>
          <span>hast du an deine Ausschreibung angepasst.</span>
        </li>
      </ul>

      <div className="mt-5 grid gap-x-10 border-t border-line lg:grid-cols-2">
        <div className="min-w-0">
          <Group tp={tp} title="Spielzeit" keys={time}>
            <ul>
              {time.map((k) => (
                <RuleRow key={k} tp={tp} k={k} />
              ))}
            </ul>
          </Group>
          <Group tp={tp} title="Ablauf" keys={flow}>
            <ul>
              {flow.map((k) => (
                <RuleRow key={k} tp={tp} k={k} max={k === 'courtSpan' ? state.venue.courts : undefined} />
              ))}
            </ul>
          </Group>
        </div>
        <div className="min-w-0 border-t border-line lg:border-t-0">
          <Group tp={tp} title="Punkte" keys={points}>
            <ul>
              {points.map((k) => (
                <RuleRow key={k} tp={tp} k={k} />
              ))}
            </ul>
          </Group>
          <Group tp={tp} title="Bei Punktgleichheit entscheidet" keys={['tiebreakers']}>
            <TiebreakEditor tp={tp} />
          </Group>
          <Group tp={tp} title={r.ruleset.document ? 'Hinweise aus der Broschüre' : 'Hinweise zur Sportart'} keys={[]} defaultOpen={false} summary={`${notes.length} Hinweise`}>
            <ul className="space-y-1.5 text-sm text-ink-2">
              {notes.map((n, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-3" />
                  <span>{n}</span>
                </li>
              ))}
            </ul>
          </Group>
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */

export function StepTeams() {
  const { plans } = useStore();
  const selected = useSelectedTournament();
  const tp = plans.find((p) => p.cfg.id === selected) ?? plans[0];
  if (!tp) {
    return (
      <>
        <StepHead title="Sportarten, Klassen und Mannschaften" lead="Noch gibt es kein Turnier. Lege im ersten Schritt eines an, dann trägst du hier die Mannschaften ein." />
      </>
    );
  }

  return (
    <>
      <StepHead title="Sportarten, Klassen und Mannschaften" lead="Trage die Mannschaften ein und wähle Regeln und Spielmodus. Jeder Wert lässt sich an deine Ausschreibung anpassen. Vorlagen wie Jugend trainiert für Olympia bringen ihre Werte schon mit." />

      <Tabs plans={plans} active={tp} />

      <div id="tournament-panel" role="tabpanel" aria-labelledby={`tab-${tp.cfg.id}`} key={tp.cfg.id}>
        {/* Links wird eingegeben, rechts zeigt das Spielfeld sofort, was die Auswahl bedeutet. */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <Basics tp={tp} />
            <TeamsPanel tp={tp} />
            <DrawPanel tp={tp} />
            <CourtsPanel tp={tp} />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <CourtPanel tp={tp} />
            <FormatPanel tp={tp} />
          </div>
        </div>
        <RulesPanel tp={tp} />
      </div>
    </>
  );
}

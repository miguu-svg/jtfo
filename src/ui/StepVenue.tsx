import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Panel, Segmented, Select, Slider, StepHead, Stepper, TextInput, tColor, type Option } from './kit';
import { Intro, fieldsLabel, presetFacts } from './Intro';
import { Court, CourtGlyph, courtSpec } from './Courts';
import { rulesetChangeNote, rulesetOptions, sportChangeNote, sportOptionsFor } from './StepTeams';
import { selectTournament, withTransition } from './uiState';
import { removeOrgLogo, setOrgLogoFromFile, useOrgLogo } from './logos';
import { dayFrame } from '../engine/scheduler';
import { fmtDate, fmtDur, fmtTime } from '../engine/time';
import { GENDER_CHOICE, GENDER_LABEL, gendersFor, sportName } from '../engine/rules';
import { MAX_TOURNAMENTS, PRESETS } from '../engine/presets';
import { FORMAT_LABELS, MAX_TEAMS, MIN_TEAMS } from '../engine/formats';
import type { RulesetFrame, RulesetId, TournamentPlan, Venue } from '../engine/types';

const allowedOn = (tp: TournamentPlan, c: number) => !tp.cfg.courts || !tp.cfg.courts.length || tp.cfg.courts.includes(c);

/* ------------------------------------------------------------------ */
/* Einführung: beim ersten Besuch oben, danach als kleine Leiste       */
/* ------------------------------------------------------------------ */

const INTRO_KEY = 'jtfo-turnierplaner:intro';

function introSeen(): boolean {
  try {
    return window.localStorage.getItem(INTRO_KEY) === 'done';
  } catch {
    return false;
  }
}

/** Steht im Seitenkopf, sobald die Einführung ausgeblendet ist: Einführung zurückholen oder ein Beispiel laden. */
function IntroBar({ onOpen, notify }: { onOpen: () => void; notify: (msg: string) => void }) {
  const { dispatch } = useStore();
  const options: Option<string>[] = presetFacts().map((f) => ({
    value: f.p.id,
    label: f.p.name,
    hint: `${f.p.group === 'Beispiele' ? '' : 'Vorlage JTFO: '}${f.sports.map((x) => sportName(x)).join(' und ')}, ${fieldsLabel(f.courts)}, ${f.games} Spiele`,
    icon: <CourtGlyph sport={f.sports[0]} size={22} />,
  }));
  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <button id="intro-open" type="button" className="btn btn-ghost btn-sm" onClick={onOpen}>
        <Icon name="play" size={15} />
        Einführung ansehen
      </button>
      <Select
        id="preset-menu"
        label="Beispiel laden"
        hideLabel
        className="min-w-[12.5rem] flex-1 sm:w-[15.5rem] sm:flex-none"
        value=""
        placeholder="Beispiel laden …"
        options={options}
        onChange={(id) => {
          const p = PRESETS.find((x) => x.id === id);
          if (!p) return;
          dispatch({ type: 'load', state: { ...p.build(), step: 0 } });
          notify(`Beispiel „${p.name}“ geladen.`);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Der Spielort von oben                                              */
/* ------------------------------------------------------------------ */

/**
 * Jedes Feld zeigt die echten Linien der Sportarten, die dort spielen – übereinander und in der
 * Leibchenfarbe des Turniers, so wie in einer Mehrzweckhalle mehrere Linienfarben auf dem Boden liegen.
 */
function HallView({ venue, plans }: { venue: Venue; plans: TournamentPlan[] }) {
  const { dispatch } = useStore();
  const n = venue.courts;
  const vertical = n >= 2;
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(var(--cols-m),minmax(0,1fr))] sm:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ '--cols': Math.min(n, 4), '--cols-m': Math.min(n, 2) } as CSSProperties}>
      {Array.from({ length: n }, (_, c) => {
        const here = plans.filter((tp) => allowedOn(tp, c));
        // Gleiche Sportart und gleiches Feldmaß: ein Feld genügt. Nur verschiedene Felder liegen farbig übereinander.
        const kinds = new Map<string, TournamentPlan>();
        here.forEach((tp) => {
          const key = `${tp.cfg.sport}|${courtSpec(tp.cfg.sport, tp.cfg.classId, tp.cfg.gender).dims}`;
          if (!kinds.has(key)) kinds.set(key, tp);
        });
        const layers = Array.from(kinds.values());
        return (
          <div key={c} className="min-w-0">
            <div className="relative overflow-hidden rounded-[14px]" style={{ background: 'var(--court)', aspectRatio: vertical ? '3 / 3.7' : '16 / 8.5', boxShadow: 'inset 0 0 0 1px var(--line), inset 0 2px 10px rgba(10,15,26,.10)' }}>
              {layers.length > 0 ? (
                layers.map((tp) => (
                  <div key={tp.cfg.id} className="absolute inset-[7%] flex items-center justify-center">
                    <Court sport={tp.cfg.sport} classId={tp.cfg.classId} gender={tp.cfg.gender} vertical={vertical} surface="none" lineColor={layers.length > 1 ? tColor(tp.index) : 'var(--court-line)'} className="max-h-full max-w-full" title={`${venue.courtNames[c]}: ${tp.label}`} />
                  </div>
                ))
              ) : (
                <div className="absolute inset-[9%] rounded-[6px] border-2" style={{ borderColor: 'var(--court-line)' }}>
                  <div className="absolute inset-x-0 top-1/2 border-t-2" style={{ borderColor: 'var(--court-line)' }} />
                </div>
              )}
              <div className="absolute bottom-2 left-2 flex gap-0.5">
                {here.map((tp) => (
                  <Bib key={tp.cfg.id} index={tp.index} size={24} label={tp.label} />
                ))}
              </div>
            </div>
            <div className="ctl mt-2">
              <input id={`v-court-${c}`} name={`v-court-${c}`} autoComplete="off" className="input" aria-label={`Name von Feld ${c + 1}`} value={venue.courtNames[c] ?? ''} onChange={(e) => dispatch({ type: 'courtName', index: c, name: e.target.value })} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Der Tag als Band                                                    */
/* ------------------------------------------------------------------ */

function DayBar({ venue }: { venue: Venue }) {
  const { schedule } = useStore();
  const f = dayFrame(venue);
  const total = Math.max(1, f.hallEnd - f.hallStart);
  const playLen = f.latestEnd - f.firstStart;
  const segs = [
    { key: 'setup', label: 'Aufbau, Besprechung', from: f.hallStart, to: f.hallStart + venue.setupMin, bg: 'var(--surface-3)' },
    { key: 'open', label: 'Eröffnung', from: f.hallStart + venue.setupMin, to: f.firstStart, bg: 'var(--surface-2)' },
    { key: 'play', label: 'Spielzeit', from: f.firstStart, to: f.latestEnd, bg: 'var(--court)' },
    { key: 'reserve', label: 'Reserve', from: f.latestEnd, to: f.ceremonyStart, bg: 'var(--surface-2)' },
    { key: 'cer', label: 'Siegerehrung', from: f.ceremonyStart, to: f.ceremonyStart + venue.ceremonyMin, bg: 'var(--accent)' },
    { key: 'down', label: 'Abbau', from: f.ceremonyStart + venue.ceremonyMin, to: f.hallEnd, bg: 'var(--surface-3)' },
  ].filter((s) => s.to > s.from);
  const used = schedule.items.length ? Math.max(0, (schedule.endOfPlay - f.firstStart) / Math.max(1, playLen)) : 0;
  const over = schedule.overrun > 0;

  if (playLen <= 0) {
    return (
      <p role="alert" className="rounded-[14px] px-4 py-3 text-sm font-medium" style={{ color: 'var(--bad)', background: 'color-mix(in srgb, var(--bad) 9%, transparent)' }}>
        Zwischen Eröffnung und Siegerehrung bleibt keine Zeit für Spiele. Verlängere die Zeit am Spielort oder kürze Aufbau, Eröffnung und Siegerehrung.
      </p>
    );
  }

  return (
    <div>
      <div className="flex h-14 w-full gap-[3px]" role="img" aria-label={`Tagesrahmen von ${fmtTime(f.hallStart)} bis ${fmtTime(f.hallEnd)} Uhr, Spielzeit ${fmtDur(playLen)}`}>
        {segs.map((s, i) => (
          <div key={s.key} className="relative min-w-[6px] overflow-hidden" style={{ flex: `${Math.max(1, s.to - s.from)} 1 0`, background: s.bg, borderRadius: i === 0 ? '14px 5px 5px 14px' : i === segs.length - 1 ? '5px 14px 14px 5px' : 5, boxShadow: 'inset 0 0 0 1px var(--line)' }}>
            {s.key === 'play' && (
              <>
                <div className="absolute inset-0 origin-left" style={{ transform: `scaleX(${Math.min(1, used)})`, background: over ? 'var(--bad)' : 'var(--strong)', opacity: over ? 0.9 : 0.86, transition: 'transform 700ms var(--spring-soft)' }} />
              </>
            )}
          </div>
        ))}
      </div>
      <div className="num mt-2 flex items-center justify-between gap-3 text-sm font-semibold text-ink-2">
        <span>{fmtTime(f.hallStart)}</span>
        <span className="flex min-w-0 items-center gap-2 text-center" style={{ color: over ? 'var(--bad)' : 'var(--ink)' }}>
          <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: over ? 'var(--bad)' : 'var(--strong)' }} aria-hidden="true" />
          {schedule.items.length ? (over ? `Plan ${fmtDur(schedule.overrun)} zu lang` : `Plan bis ${fmtTime(schedule.endOfPlay)} Uhr`) : 'noch kein Plan'}
        </span>
        <span>{fmtTime(f.hallEnd)}</span>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {segs.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: s.bg, boxShadow: 'inset 0 0 0 1px var(--line-strong)' }} />
            <span>
              <span className="font-semibold">{s.label}</span> <span className="num text-ink-3">{fmtTime(s.from)} bis {fmtTime(s.to)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-3">
        <span className="num font-semibold text-ink">{fmtDur(playLen)}</span> Spielzeit je Feld, {fmtDur(total)} am Spielort insgesamt.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Turnierkarten                                                       */
/* ------------------------------------------------------------------ */

function TournamentCard({ tp, notify, i }: { tp: TournamentPlan; notify: (msg: string) => void; i: number }) {
  const { state, dispatch } = useStore();
  const t = tp.cfg;
  const rs = tp.rules.ruleset;
  const mod = tp.rules.sport;
  const known = !!tp.rules.cls;
  const allowed = gendersFor(tp.rules);
  const patch = (p: Partial<typeof t>) => dispatch({ type: 'tournament', id: t.id, patch: p });
  const spec = courtSpec(t.sport, t.classId, t.gender);

  const classOptions: Option<string>[] = mod.classes.map((c) => ({ value: c.id, label: c.id, hint: `${c.years}, ${c.program}` }));
  if (!known && !rs.freeClasses) classOptions.push({ value: t.classId, label: t.classId || 'ohne Namen', hint: 'eigene Klasse, nicht in der Ausschreibung' });
  const subline = [t.classId.trim(), GENDER_LABEL[t.gender]].filter(Boolean).join(' ') || 'offen';

  return (
    <li className="panel rise flex min-w-0 flex-col p-4 sm:p-5" style={{ '--i': i } as CSSProperties}>
      <div className="flex items-start gap-3">
        <Bib index={tp.index} size={46} label={tp.label} vt={`bib-${tp.index}`} />
        <div className="min-w-0 flex-1">
          <h4 className="panel-h truncate">{mod.name}</h4>
          <p className="truncate text-sm text-ink-2">
            {subline}, {t.teams.length} Mannschaften
          </p>
        </div>
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          aria-label={`${tp.label} entfernen`}
          disabled={state.tournaments.length <= 1}
          onClick={() => {
            dispatch({ type: 'removeTournament', id: t.id });
            notify(`${tp.label} entfernt.`);
            document.getElementById('tournaments-h')?.focus();
          }}
        >
          <Icon name="trash" size={17} />
        </button>
      </div>

      <div className="mt-4 overflow-hidden rounded-[14px] p-3" style={{ background: 'var(--court)', boxShadow: 'inset 0 0 0 1px var(--line)' }}>
        <Court sport={t.sport} classId={t.classId} gender={t.gender} surface="none" players className="mx-auto block max-h-[150px]" />
        <p className="mt-2 text-center text-[0.8125rem] font-medium text-ink-2">
          {spec.label}, {spec.dims}, {spec.players} gegen {spec.players}
        </p>
      </div>

      <div className="mt-4 grid gap-3">
        <Select
          id={`t-rules-${t.id}`}
          label="Regeln"
          value={rs.id}
          options={rulesetOptions}
          onChange={(ruleset: RulesetId) => {
            const note = rulesetChangeNote(t, ruleset);
            patch({ ruleset });
            if (note) notify(note);
          }}
        />
        <Select
          id={`t-sport-${t.id}`}
          label="Sportart"
          value={t.sport}
          options={sportOptionsFor(rs.id)}
          onChange={(sport) => {
            const note = sportChangeNote(state, t, sport);
            patch({ sport });
            if (note) notify(note);
          }}
        />
        {rs.freeClasses ? (
          <TextInput id={`t-class-${t.id}`} label="Klasse oder Wettbewerb" value={t.classId} onChange={(classId) => patch({ classId })} placeholder="z. B. Herren, U12, Firmenteams …" />
        ) : (
          <Select id={`t-class-${t.id}`} label="Wettkampfklasse" value={t.classId} options={classOptions} onChange={(classId) => patch({ classId })} />
        )}
        <div className="min-w-0">
          <span className="field-label">{rs.freeClasses ? 'Wettbewerb' : 'Geschlecht'}</span>
          {allowed.length > 1 ? (
            <Segmented label={rs.freeClasses ? 'Wettbewerb' : 'Geschlecht'} className="w-full" value={t.gender} onChange={(gender) => patch({ gender })} options={allowed.map((g) => ({ value: g, label: GENDER_CHOICE[g] }))} />
          ) : (
            <div className="input text-ink-2">{GENDER_CHOICE[allowed[0]]}</div>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <Stepper id={`t-teams-${t.id}`} label="Mannschaften" value={t.teams.length} min={MIN_TEAMS} max={MAX_TEAMS} onChange={(n) => dispatch({ type: 'teamCount', id: t.id, n })} />
        <div className="num pb-1 text-right">
          <span className="display block text-[2rem]" style={{ color: tColor(tp.index) }}>
            {tp.structure.matches.length}
          </span>
          <span className="text-sm text-ink-3">Spiele</span>
        </div>
      </div>

      <p className="mt-3 text-sm text-ink-3">
        {FORMAT_LABELS[tp.structure.format]}.{' '}
        {rs.freeClasses ? `Regeln: ${rs.name}, alles anpassbar.` : known ? `${rs.name}: Jahrgänge ${tp.rules.cls?.years}.` : `${t.classId || 'Diese Klasse'} ist in der Vorlage „${rs.name}“ für ${mod.name} nicht ausgeschrieben; es gelten die Standardwerte.`}
      </p>

      <button
        type="button"
        className="btn btn-ghost btn-sm mt-4 self-start"
        onClick={() => {
          selectTournament(t.id);
          withTransition('fwd', () => dispatch({ type: 'step', step: 1 }));
        }}
      >
        Mannschaften und Regeln
        <Icon name="right" size={16} />
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ */

/** Logo des Veranstalters: erscheint auf Klemmbrett, Spielplan, Protokoll und Aushang. Bleibt im Browser. */
function OrgLogoField() {
  const logo = useOrgLogo();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const pick = async (file: File | undefined) => {
    if (!file) return;
    const out = await setOrgLogoFromFile(file);
    setMsg(out === 'ok' ? 'Logo gespeichert.' : out === 'no_space' ? 'Der Speicher dieses Browsers ist voll. Nimm ein kleineres Bild.' : 'Diese Datei ist kein lesbares Bild. Möglich sind PNG, JPEG, WebP und SVG.');
  };
  return (
    <div className="sm:col-span-2">
      <span className="field-label" id="v-logo-label">
        Logo des Veranstalters
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-line p-1.5" style={{ background: '#ffffff' }}>
          {logo ? <img src={logo} alt="Logo des Veranstalters" className="max-h-full max-w-full object-contain" /> : <Icon name="flag" size={20} className="text-ink-3" />}
        </span>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} aria-describedby="v-logo-hint" onClick={() => input.current?.click()}>
          {logo ? 'Ersetzen' : 'Logo wählen'}
        </button>
        {logo && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Logo des Veranstalters entfernen"
            onClick={() => {
              removeOrgLogo();
              setMsg('Logo entfernt.');
            }}
          >
            <Icon name="trash" size={17} />
          </button>
        )}
      </div>
      <p id="v-logo-hint" className="mt-1.5 text-sm text-ink-3">
        Erscheint auf Spielplan, Klemmbrett, Feldkarten, Protokoll und Urkunden. Das Bild bleibt in diesem Browser.
      </p>
      <p className="min-h-5 text-sm text-ink-2" role="status">
        {msg}
      </p>
    </div>
  );
}

export function StepVenue({ notify }: { notify: (msg: string) => void }) {
  const { state, dispatch, plans } = useStore();
  const v = state.venue;
  const setV = (patch: Partial<Venue>) => dispatch({ type: 'venue', patch });
  // Bringt eine Vorlage einen Rahmenzeitplan mit (JTFO), lässt er sich mit einem Klick übernehmen.
  const frameOf = plans.find((tp) => tp.rules.ruleset.frame)?.rules.ruleset;
  const frame: RulesetFrame | undefined = frameOf?.frame;
  const isFrame = !!frame && v.start === frame.arrival && v.end === frame.end && v.setupMin === 30 && v.openingMin === 10;
  const full = state.tournaments.length >= MAX_TOURNAMENTS;

  // Einführung: beim ersten Besuch sichtbar; danach merkt sich das Gerät, dass sie gesehen wurde.
  const [intro, setIntro] = useState(() => !introSeen());
  const moveFocus = useRef<'bar' | 'intro' | null>(null);
  const closeIntro = () => {
    try {
      window.localStorage.setItem(INTRO_KEY, 'done');
    } catch {
      /* ohne Speicher gilt das nur für diese Sitzung */
    }
    moveFocus.current = 'bar';
    setIntro(false);
  };
  const openIntro = () => {
    moveFocus.current = 'intro';
    setIntro(true);
  };
  // Der bediente Knopf verschwindet jeweils: Fokus dorthin, wo es weitergeht.
  useEffect(() => {
    const to = moveFocus.current;
    moveFocus.current = null;
    if (to === 'bar') document.getElementById('intro-open')?.focus({ preventScroll: true });
    else if (to === 'intro') document.getElementById('einfuehrung')?.focus();
  }, [intro]);

  return (
    <>
      <StepHead
        title="Spielort und Tag"
        lead="Wo und wann wird gespielt, wie viele Felder gibt es, welche Turniere finden statt? Den Rest rechnet der Planer aus. Das klappt in der Halle genauso wie draußen auf dem Sportplatz."
        aside={intro ? undefined : <IntroBar onOpen={openIntro} notify={notify} />}
      />

      {intro && <Intro onDone={closeIntro} />}

      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          className="lg:col-span-7"
          i={2}
          title="Die Felder von oben"
          action={<Stepper id="v-courts" label="Felder nebeneinander" compact value={v.courts} min={1} max={8} onChange={(n) => dispatch({ type: 'courts', n })} />}
        >
          <HallView venue={v} plans={plans} />
          <p className="mt-4 text-sm text-ink-3">Ein Feld ist jede Fläche, auf der ein Spiel laufen kann: ein Hallendrittel, ein Rasenplatz, ein Netz. Spielen mehrere Turniere auf einem Feld, liegen ihre Linien in der Farbe des Turniers übereinander.</p>
        </Panel>

        <Panel className="lg:col-span-5" i={3} title="Veranstaltung">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput id="v-title" label="Titel" value={v.title} onChange={(title) => setV({ title })} className="sm:col-span-2" />
            <TextInput id="v-date" label="Datum" type="date" value={v.date} onChange={(date) => setV({ date })} hint={fmtDate(v.date)} />
            <TextInput id="v-hall" label="Spielort" value={v.hall} onChange={(hall) => setV({ hall })} placeholder="z. B. Sporthalle Nord, Sportplatz am See" />
            <TextInput id="v-org" label="Ausrichter oder Turnierleitung" value={v.organizer} onChange={(organizer) => setV({ organizer })} placeholder="freiwillig, z. B. Frau Lindner …" className="sm:col-span-2" />
            <OrgLogoField />
          </div>
        </Panel>

        <Panel
          className="lg:col-span-12"
          i={4}
          title="Tagesrahmen"
          action={
            frame ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={isFrame} onClick={() => setV({ start: frame.arrival, end: frame.end, setupMin: 30, openingMin: 10 })}>
                <Icon name="reset" size={16} />
                Rahmenzeitplan der Broschüre
              </button>
            ) : undefined
          }
        >
          <DayBar venue={v} />
          <div className="hairline mt-5 grid gap-x-8 gap-y-4 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput id="v-start" label="Spielort frei ab" type="time" value={v.start} onChange={(start) => setV({ start })} />
            <TextInput id="v-end" label="Spielort frei bis" type="time" value={v.end} onChange={(end) => setV({ end })} />
            <Slider id="v-setup" label="Aufbau und Besprechung" value={v.setupMin} min={0} max={120} step={5} onChange={(setupMin) => setV({ setupMin })} />
            <Slider id="v-open" label="Eröffnung" value={v.openingMin} min={0} max={45} step={5} onChange={(openingMin) => setV({ openingMin })} />
            <Slider id="v-cer" label="Siegerehrung" value={v.ceremonyMin} min={0} max={60} step={5} onChange={(ceremonyMin) => setV({ ceremonyMin })} />
            <Slider id="v-down" label="Abbau" value={v.teardownMin} min={0} max={90} step={5} onChange={(teardownMin) => setV({ teardownMin })} />
            <Slider id="v-buf" label="Puffer nach jedem Spiel" value={v.bufferMin} min={0} max={15} onChange={(bufferMin) => setV({ bufferMin })} />
            <Slider id="v-res" label="Reserve am Tagesende" value={v.reserveMin} min={0} max={90} step={5} onChange={(reserveMin) => setV({ reserveMin })} />
          </div>
          <p className="mt-3 text-sm text-ink-3">
            {frame
              ? `Rahmen der Vorlage „${frameOf?.name}“: Anreise bis ${frame.arrival} Uhr, Eröffnung ${frame.opening} Uhr, Wettkampf von ${frame.firstMatch} bis ${frame.end} Uhr einschließlich Siegerehrung.`
              : 'Aufbau, Eröffnung, Siegerehrung und Abbau gehen von dieser Zeit ab. Der Rest gehört den Spielen.'}
          </p>
        </Panel>
      </div>

      <section aria-labelledby="tournaments-h" className="mt-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="tournaments-h" tabIndex={-1} className="display text-[2rem] outline-none">
              Turniere an diesem Tag
            </h3>
            <p className="text-ink-2">
              {state.tournaments.length} von {MAX_TOURNAMENTS}. Jedes Turnier hat eine eigene Farbe, die es im Plan, auf den Feldern und in den Dokumenten kennzeichnet.
            </p>
          </div>
        </div>
        <ul className={`grid gap-4 sm:grid-cols-2 ${plans.length <= 2 ? 'lg:grid-cols-3' : 'xl:grid-cols-4'}`}>
          {plans.map((tp, i) => (
            <TournamentCard key={tp.cfg.id} tp={tp} notify={notify} i={i} />
          ))}
          {!full && (
            <li className="min-w-0">
              <button type="button" onClick={() => dispatch({ type: 'addTournament' })} className="btn flex h-full min-h-[11rem] w-full flex-col gap-2 text-ink-2" style={{ borderRadius: 'var(--r-3)', border: '1.5px dashed var(--line-strong)', whiteSpace: 'normal' }}>
                <span className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: 'var(--accent)', color: 'var(--on-accent)', boxShadow: 'inset 0 0 0 1px var(--accent-edge, transparent)' }}>
                  <Icon name="plus" size={22} />
                </span>
                <span className="font-semibold text-ink">Turnier hinzufügen</span>
                <span className="text-sm">Bis zu vier an einem Tag</span>
              </button>
            </li>
          )}
        </ul>
      </section>
    </>
  );
}

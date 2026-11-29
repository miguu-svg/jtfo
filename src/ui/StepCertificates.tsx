/**
 * Schritt 6: Urkunden. Für jede Mannschaft eine Urkunde mit ihrer Platzierung, dazu die beste Spielerin /
 * der beste Spieler, bei Sportarten mit Tor die Torhüterin / der Torwart und die Fair-Play-Mannschaft.
 *
 * Links: welche Urkunden, welche Texte und Unterschriften. Rechts: Vorschau der Urkunde wie auf Papier,
 * die Liste aller Urkunden und das PDF. Was noch nicht feststeht, bleibt auf der Urkunde als Linie zum
 * Eintragen von Hand. Die Einstellungen bleiben in diesem Browser.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Icon, Panel, Select, SeverityIcon, StepHead, Switch, TextInput } from './kit';
import { saveFile } from './download';
import { useOrgLogo } from './logos';
import { withTransition } from './uiState';
import { buildDoc, docFileName, DEFAULT_CERT, type CertOptions } from '../pdf/docs';
import { certificateList, type CertEntry } from '../pdf/docs/certificates';
import { prepare } from '../pdf/model';
import { hasKeeper } from '../live/inbox';
import { fmtDate } from '../engine/time';
import type { Venue } from '../engine/types';

/* ------------------------------------------------------------------ */
/* Einstellungen: auf diesem Gerät, je Veranstaltung                   */
/* ------------------------------------------------------------------ */

const KEY = 'jtfo-turnierplaner:urkunden';

interface Signer {
  name: string;
  role: string;
}

/** Was die Seite bearbeitet: zwei feste Plätze für Unterschriften. */
interface Draft extends Omit<CertOptions, 'signers'> {
  signers: [Signer, Signer];
}

const DEFAULT_DRAFT: Draft = { ...DEFAULT_CERT, signers: [{ name: '', role: 'Turnierleitung' }, { name: '', role: '' }] };

/** Texte gehören zu einer Veranstaltung: Wechselt sie, gelten wieder die Angaben aus Schritt 1. */
const eventKey = (v: Venue) => `${v.title}|${v.date}`;

const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');

function readDraft(v: Venue): Draft {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return DEFAULT_DRAFT;
    const s = JSON.parse(raw) as Partial<Draft> & { event?: string };
    const same = s.event === eventKey(v);
    const sg = Array.isArray(s.signers) ? s.signers : [];
    const signer = (i: number): Signer => ({ name: str(sg[i]?.name, 60), role: str(sg[i]?.role, 60) });
    return {
      places: s.places !== false,
      player: s.player !== false,
      keeper: s.keeper !== false,
      fair: s.fair !== false,
      orgLogo: s.orgLogo !== false,
      title: same ? str(s.title) : '',
      place: same ? str(s.place) : '',
      date: same ? str(s.date, 60) : '',
      signers: sg.length ? [signer(0), signer(1)] : DEFAULT_DRAFT.signers,
    };
  } catch {
    return DEFAULT_DRAFT;
  }
}

function writeDraft(v: Venue, d: Draft): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...d, event: eventKey(v) }));
  } catch {
    /* Speicher voll oder gesperrt: dann gelten die Einstellungen nur bis zum Neuladen */
  }
}

const toOptions = (d: Draft): CertOptions => ({ ...d, signers: d.signers.filter((s) => s.name.trim() || s.role.trim()) });

/** Einstellungen für das PDF (auch für die Dokumentliste in den anderen Schritten). */
export function loadCertOptions(v: Venue): CertOptions {
  return toOptions(readDraft(v));
}

/* ------------------------------------------------------------------ */
/* Vorschau wie auf Papier                                             */
/* ------------------------------------------------------------------ */

/** Punkt (PDF) -> Breite des Blatts: A4 ist 595 pt breit. */
const pt = (v: number) => `${(v / 5.9528).toFixed(3)}cqw`;
const INK = '#0B1320';
const MUTED = '#46536B';
const PROSE: CSSProperties = { fontFamily: "Georgia, 'Times New Roman', Times, serif", fontStyle: 'italic', color: MUTED, fontSize: pt(17), lineHeight: 1.1 };

function HandLine({ label, w = 300 }: { label: string; w?: number }) {
  return (
    <span style={{ display: 'block', width: pt(w), marginTop: pt(18) }}>
      <span style={{ display: 'block', borderBottom: `max(1px, ${pt(0.7)}) solid ${INK}`, height: pt(14) }} />
      <span style={{ display: 'block', fontSize: pt(7.5), color: MUTED, marginTop: pt(3) }}>{label}</span>
    </span>
  );
}

function Paper({ e, cert, venue, logo }: { e: CertEntry; cert: CertOptions; venue: Venue; logo: string }) {
  const event = cert.title.trim() || venue.title || 'Turnier';
  const where = [cert.place.trim() || venue.hall, cert.date.trim() || fmtDate(venue.date, false)].filter(Boolean).join(', ');
  const signers = (cert.signers.length ? cert.signers : [{ name: '', role: '' }]).slice(0, 2);
  const who = [e.no !== null ? `Nr. ${e.no}` : '', e.team].filter(Boolean).join('  ·  ');
  const big = (text: string, size: number): CSSProperties => ({ fontWeight: 700, fontSize: pt(text.length > 22 ? size * 0.72 : size), lineHeight: 1.05, color: INK, maxWidth: pt(425) });
  return (
    <div style={{ containerType: 'inline-size' }} className="mx-auto w-full max-w-[440px]">
      <div
        role="img"
        aria-label={`Vorschau: ${describe(e)}`}
        style={{ position: 'relative', aspectRatio: '210 / 297', background: '#ffffff', color: INK, fontFamily: "Helvetica, Arial, 'Geist Variable', sans-serif", borderRadius: 3, boxShadow: '0 1px 2px rgb(11 19 32 / 0.10), 0 18px 40px -18px rgb(11 19 32 / 0.45)', overflow: 'hidden' }}
      >
        <span aria-hidden="true" style={{ position: 'absolute', inset: pt(26), border: `max(1px, ${pt(1.1)}) solid ${INK}` }} />
        <span aria-hidden="true" style={{ position: 'absolute', inset: pt(32), border: `max(1px, ${pt(0.4)}) solid #AEB6C4` }} />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: `0 ${pt(60)}` }}>
          {cert.orgLogo && logo ? <img src={logo} alt="" style={{ marginTop: pt(66), maxWidth: pt(200), maxHeight: pt(80), objectFit: 'contain' }} /> : <span style={{ height: pt(118) }} />}
          <span style={{ marginTop: pt(cert.orgLogo && logo ? 36 : 0), fontWeight: 700, fontSize: pt(46), letterSpacing: pt(7), paddingLeft: pt(7), lineHeight: 1 }}>URKUNDE</span>
          <span aria-hidden="true" style={{ width: pt(60), height: pt(3), background: '#22DDBE', marginTop: pt(14) }} />
          <span style={{ marginTop: pt(22), fontWeight: 700, fontSize: pt(16), lineHeight: 1.15 }}>{event}</span>
          <span style={{ marginTop: pt(4), fontSize: pt(12), color: MUTED }}>{e.tour}</span>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingBottom: pt(10) }}>
            {e.kind === 'place' || e.kind === 'fair' ? (
              <>
                <span style={PROSE}>Die Mannschaft</span>
                {e.team ? <span style={{ ...big(e.team, 34), marginTop: pt(16) }}>{e.team}</span> : <HandLine label="Mannschaft" />}
                <span style={{ ...PROSE, marginTop: pt(26) }}>{e.kind === 'place' ? 'belegte den' : 'erhält den'}</span>
                {e.kind === 'place' ? (
                  <span style={{ fontWeight: 700, fontSize: pt(66), lineHeight: 1, marginTop: pt(14) }}>{e.title}</span>
                ) : (
                  <>
                    <span style={{ fontWeight: 700, fontSize: pt(44), lineHeight: 1, marginTop: pt(16) }}>Fair-Play-Preis</span>
                    <span style={{ ...PROSE, fontSize: pt(13), marginTop: pt(10) }}>für das fairste Auftreten im Turnier</span>
                  </>
                )}
              </>
            ) : (
              <>
                <span style={PROSE}>Diese Auszeichnung erhält</span>
                {e.person ? <span style={{ ...big(e.person, 34), marginTop: pt(16) }}>{e.person}</span> : <HandLine label="Name" />}
                {who ? <span style={{ fontSize: pt(13), color: MUTED, marginTop: pt(8) }}>{who}</span> : <HandLine label="Mannschaft" />}
                <span style={{ ...PROSE, marginTop: pt(22) }}>als</span>
                <span style={{ ...big(e.title, 40), marginTop: pt(12) }}>{e.title}</span>
              </>
            )}
          </div>

          <span style={{ fontSize: pt(11) }}>{where}</span>
          <div style={{ display: 'flex', gap: pt(56), marginTop: pt(54), marginBottom: pt(98) }}>
            {signers.map((s, i) => (
              <span key={i} style={{ width: pt(signers.length === 1 ? 220 : 190), borderTop: `max(1px, ${pt(0.7)}) solid ${INK}`, paddingTop: pt(4), lineHeight: 1.25 }}>
                {s.name.trim() && <span style={{ display: 'block', fontWeight: 700, fontSize: pt(9.5) }}>{s.name}</span>}
                {s.role.trim() && <span style={{ display: 'block', fontSize: pt(8.5), color: MUTED }}>{s.role}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Kurzbeschreibung einer Urkunde für Liste und Screenreader. */
function describe(e: CertEntry): string {
  if (e.kind === 'place') return `${e.title}: ${e.team || 'Mannschaft steht noch nicht fest'}`;
  if (e.kind === 'fair') return `Fair-Play-Preis: ${e.team || 'noch keine Bewertung'}`;
  const who = e.person || (e.no !== null ? `Nr. ${e.no}${e.team ? `, ${e.team}` : ''}` : '');
  return `${e.title}: ${who || 'noch offen'}`;
}

/* ------------------------------------------------------------------ */
/* Schritt                                                             */
/* ------------------------------------------------------------------ */

export function StepCertificates({ notify }: { notify: (msg: string) => void }) {
  const { state, dispatch, plans, schedule, resolved } = useStore();
  const venue = state.venue;
  const orgLogo = useOrgLogo();
  const [draft, setDraft] = useState<Draft>(() => readDraft(venue));
  const [only, setOnly] = useState<string>('all');
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const running = useRef(false);

  // Neue Veranstaltung: Texte aus Schritt 1
  const evKey = eventKey(venue);
  const lastEv = useRef(evKey);
  useEffect(() => {
    if (lastEv.current === evKey) return;
    lastEv.current = evKey;
    setDraft(readDraft(venue));
  }, [evKey, venue]);
  useEffect(() => writeDraft(venue, draft), [draft, venue]);

  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const setSigner = (i: 0 | 1, p: Partial<Signer>) => setDraft((d) => {
    const signers = [...d.signers] as [Signer, Signer];
    signers[i] = { ...signers[i], ...p };
    return { ...d, signers };
  });

  const tId = only !== 'all' && plans.some((tp) => tp.cfg.id === only) ? only : null;
  const cert = toOptions(draft);
  const input = useMemo(
    () => ({ venue, plans, schedule, results: state.results, manual: state.manual, votes: state.votes ?? [], awards: state.awards ?? {}, fairness: state.fairness, fairPick: state.fairPick ?? {}, notes: state.notes ?? [] }),
    [venue, plans, schedule, state.results, state.manual, state.votes, state.awards, state.fairness, state.fairPick, state.notes],
  );
  const prep = useMemo(() => prepare(input, { mode: 'print', orientation: 'portrait', includeResults: true, includeRules: false }), [input]);
  const list = useMemo(() => certificateList(prep, input, cert, tId), [prep, input, cert.places, cert.player, cert.keeper, cert.fair, tId]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => {
    const all = certificateList(prep, input, { ...cert, places: true, player: true, keeper: true, fair: true }, tId);
    const n = (k: CertEntry['kind']) => all.filter((e) => e.kind === k);
    return { place: n('place'), player: n('player'), keeper: n('keeper'), fair: n('fair') };
  }, [prep, input, tId]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = list[Math.min(pick, Math.max(0, list.length - 1))];
  useEffect(() => {
    if (pick >= list.length) setPick(Math.max(0, list.length - 1));
  }, [list.length, pick]);

  const shownPlans = tId ? plans.filter((tp) => tp.cfg.id === tId) : plans;
  const anyKeeper = shownPlans.some((tp) => hasKeeper(tp.cfg.sport));
  const open = resolved
    .map((r, i) => ({ r, tp: plans[i] }))
    .filter(({ r, tp }) => tp && (!tId || tp.cfg.id === tId) && r.total > 0 && r.played < r.total);

  const make = async () => {
    if (running.current || list.length === 0) return;
    running.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const bytes = await buildDoc('certificates', input, { tId, orgLogo: orgLogo || undefined, cert });
      const name = docFileName('certificates', venue);
      const out = await saveFile(name, bytes);
      setStatus(out === 'saved' ? { tone: 'ok', text: `Gespeichert: ${name}` } : out === 'declined' ? { tone: 'bad', text: 'Speichern abgebrochen.' } : { tone: 'bad', text: 'Diese Ansicht kann keine Dateien speichern. Öffne den Planer in einem Browserfenster.' });
    } catch (e) {
      setStatus({ tone: 'bad', text: `Die Urkunden konnten nicht erzeugt werden: ${(e as Error).message}` });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  if (schedule.items.length === 0 || plans.length === 0) {
    return (
      <>
        <StepHead title="Urkunden" lead="Für jede Mannschaft eine Urkunde mit ihrer Platzierung, dazu die Besten und die Fair-Play-Mannschaft." />
        <Panel i={1} className="text-center">
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-8">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-3 text-ink-2">
              <Icon name="spark" size={26} />
            </span>
            <h3 className="panel-h">Noch kein Turnier geplant</h3>
            <p className="text-ink-2">Urkunden entstehen aus dem Spielplan und den Ergebnissen. Lege zuerst ein Turnier mit Mannschaften und Spielfeld an.</p>
            <button type="button" className="btn btn-primary mt-2" onClick={() => withTransition('back', () => dispatch({ type: 'step', step: 0 }))}>
              <Icon name="left" size={18} />
              Zum ersten Schritt
            </button>
          </div>
        </Panel>
      </>
    );
  }

  const awardHint = (entries: CertEntry[], kind: 'player' | 'keeper') => {
    if (entries.length === 0) return 'Gibt es in diesem Turnier nicht.';
    const known = entries.filter((e) => e.person || e.no !== null);
    if (known.length === entries.length) return entries.map((e) => (e.person ? e.person : `Nr. ${e.no}${e.team ? `, ${e.team}` : ''}`)).join(' · ');
    return `${known.length ? `${known.length} von ${entries.length} stehen fest. ` : ''}Noch offen: Die Urkunde bekommt eine Linie für den Namen. ${kind === 'player' ? 'Eintragen kannst du die Besten im Turnierverlauf.' : ''}`.trim();
  };
  const fairHint = counts.fair.length === 0 ? '' : counts.fair.every((e) => e.team) ? counts.fair.map((e) => e.team).join(' · ') : 'Noch keine Fair-Play-Bewertung: Die Mannschaft bleibt zum Eintragen frei.';
  const placeOpen = counts.place.filter((e) => !e.team).length;

  return (
    <>
      <StepHead
        title="Urkunden"
        lead="Für jede Mannschaft eine Urkunde mit ihrer Platzierung, dazu die Besten und die Fair-Play-Mannschaft. Was noch nicht feststeht, bleibt als Linie zum Eintragen von Hand."
      />

      {open.length > 0 && (
        <div className="rise mb-5 flex items-start gap-3 rounded-[14px] border border-line bg-surface-2 px-4 py-3" style={{ '--i': 1 } as CSSProperties} role="note">
          <SeverityIcon severity="warn" />
          <p className="min-w-0 text-[0.95rem] text-ink-2">
            <strong className="font-semibold text-ink">Noch nicht alle Spiele gewertet.</strong>{' '}
            {open.map(({ r, tp }) => `${tp.label}: ${r.total - r.played} von ${r.total} offen`).join(' · ')}. Druckst du jetzt, bleiben offene Plätze als Linie frei.
          </p>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="grid min-w-0 gap-5">
          <Panel
            i={1}
            title="Welche Urkunden"
            action={
              plans.length > 1 ? (
                <Select id="urk-turnier" label="Turnier" className="w-full sm:w-64" value={tId ?? 'all'} onChange={(v) => { setOnly(v); setPick(0); }} options={[{ value: 'all', label: 'Alle Turniere' }, ...plans.map((tp) => ({ value: tp.cfg.id, label: tp.label }))]} />
              ) : undefined
            }
          >
            <div className="grid gap-1">
              <Switch
                label={`Platzierungen, ${counts.place.length} ${counts.place.length === 1 ? 'Urkunde' : 'Urkunden'}`}
                hint={placeOpen ? `Je Mannschaft eine. ${placeOpen} ${placeOpen === 1 ? 'Platz steht' : 'Plätze stehen'} noch nicht fest.` : 'Je Mannschaft eine, mit ihrem Platz.'}
                checked={draft.places}
                onChange={(v) => patch({ places: v })}
              />
              <Switch label={shownPlans.every((tp) => tp.cfg.gender === 'w') ? 'Beste Spielerin' : shownPlans.every((tp) => tp.cfg.gender === 'm') ? 'Bester Spieler' : 'Beste Spielerin / bester Spieler'} hint={awardHint(counts.player, 'player')} checked={draft.player} onChange={(v) => patch({ player: v })} />
              {anyKeeper && <Switch label="Beste Torhüterin / bester Torwart" hint={awardHint(counts.keeper, 'keeper')} checked={draft.keeper} onChange={(v) => patch({ keeper: v })} />}
              <Switch label="Fair-Play-Mannschaft" hint={fairHint} checked={draft.fair} onChange={(v) => patch({ fair: v })} />
            </div>
          </Panel>

          <Panel i={2} title="Texte und Unterschriften">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput id="urk-anlass" className="sm:col-span-2" label="Anlass" value={draft.title} placeholder={venue.title || 'Turnier'} onChange={(v) => patch({ title: v })} hint="Leer lassen: der Titel aus Schritt 1." />
              <TextInput id="urk-ort" label="Ort" value={draft.place} placeholder={venue.hall || 'Spielort'} onChange={(v) => patch({ place: v })} />
              <TextInput id="urk-datum" label="Datum" value={draft.date} placeholder={fmtDate(venue.date, false) || 'Datum'} onChange={(v) => patch({ date: v })} />
            </div>
            <div className="mt-5 grid gap-x-4 gap-y-4 border-t border-line pt-5 sm:grid-cols-2">
              <TextInput id="urk-name-1" label="Unterschrift 1: Name" value={draft.signers[0].name} placeholder="leer: Linie zum Unterschreiben" onChange={(v) => setSigner(0, { name: v })} />
              <TextInput id="urk-rolle-1" label="Funktion" value={draft.signers[0].role} placeholder="z. B. Turnierleitung" onChange={(v) => setSigner(0, { role: v })} />
              <TextInput id="urk-name-2" label="Unterschrift 2: Name" value={draft.signers[1].name} placeholder="optional" onChange={(v) => setSigner(1, { name: v })} />
              <TextInput id="urk-rolle-2" label="Funktion" value={draft.signers[1].role} placeholder="z. B. Schiedsgericht" onChange={(v) => setSigner(1, { role: v })} />
            </div>
            <div className="mt-4 border-t border-line pt-3">
              <Switch
                label="Logo des Veranstalters"
                hint={orgLogo ? 'Oben auf jeder Urkunde.' : 'Noch kein Logo hochgeladen. Das geht in Schritt 1.'}
                checked={draft.orgLogo && !!orgLogo}
                disabled={!orgLogo}
                onChange={(v) => patch({ orgLogo: v })}
              />
            </div>
          </Panel>
        </div>

        <Panel i={3} className="lg:sticky lg:top-24" title="Vorschau" action={<span className="chip">{list.length} {list.length === 1 ? 'Urkunde' : 'Urkunden'}</span>}>
          {cur ? (
            <>
              <Paper e={cur} cert={cert} venue={venue} logo={orgLogo} />
              <div className="mt-4 flex items-center justify-between gap-3">
                <button type="button" className="icon-btn" aria-label="Vorherige Urkunde" disabled={pick <= 0} onClick={() => setPick((p) => Math.max(0, p - 1))}>
                  <Icon name="left" size={20} />
                </button>
                <p className="min-w-0 text-center text-sm text-ink-2" aria-live="polite">
                  <span className="tabular-nums">{Math.min(pick, list.length - 1) + 1} von {list.length}</span>
                  <span className="block break-words font-medium text-ink">{describe(cur)}</span>
                </p>
                <button type="button" className="icon-btn" aria-label="Nächste Urkunde" disabled={pick >= list.length - 1} onClick={() => setPick((p) => Math.min(list.length - 1, p + 1))}>
                  <Icon name="right" size={20} />
                </button>
              </div>
              <details className="mt-3 border-t border-line pt-3">
                <summary className="cursor-pointer py-2 text-sm font-medium text-ink-2">Alle Urkunden anzeigen</summary>
                <ol className="mt-1 max-h-64 overflow-auto">
                  {list.map((e, k) => (
                    <li key={k}>
                      <button
                        type="button"
                        className={`flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2 text-left text-sm ${k === pick ? 'bg-surface-3 font-semibold text-ink' : 'text-ink-2'}`}
                        aria-current={k === pick ? 'true' : undefined}
                        onClick={() => setPick(k)}
                      >
                        <span className="w-6 shrink-0 text-right tabular-nums text-ink-3">{k + 1}</span>
                        <span className="min-w-0 flex-1 break-words">{describe(e)}</span>
                        {plans.length > 1 && !tId && <span className="shrink-0 text-xs text-ink-3">{e.tour}</span>}
                      </button>
                    </li>
                  ))}
                </ol>
              </details>
            </>
          ) : (
            <p className="py-6 text-center text-ink-2">Keine Urkunde ausgewählt. Schalte links mindestens eine Art ein.</p>
          )}
          <button id="step-export" type="button" className="btn btn-primary mt-4 w-full" style={{ minHeight: 48, ...(list.length === 0 ? { opacity: 0.42, cursor: 'not-allowed' } : busy ? { cursor: 'progress' } : {}) }} aria-disabled={list.length === 0 || busy} aria-busy={busy} onClick={make}>
            <Icon name="download" size={18} />
            {busy ? 'Wird erzeugt …' : `Urkunden als PDF${list.length ? ` (${list.length} ${list.length === 1 ? 'Seite' : 'Seiten'})` : ''}`}
          </button>
          <p className="mt-2 flex min-h-6 items-start gap-2 text-sm font-medium" role="status" style={{ color: status ? (status.tone === 'ok' ? 'var(--ok)' : 'var(--bad)') : 'var(--ink-3)' }}>
            {status ? (
              <>
                <Icon name={status.tone === 'ok' ? 'check' : 'alert'} size={17} className="mt-px shrink-0" />
                <span className="min-w-0 break-words">{status.text}</span>
              </>
            ) : (
              <span className="font-normal">A4 hoch, für helles Papier. Entsteht auf diesem Gerät.</span>
            )}
          </p>
        </Panel>
      </div>
    </>
  );
}

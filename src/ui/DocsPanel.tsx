/**
 * Dokumente zum Drucken: Spielplan auf einer Seite, Schiedsrichterkarten, Kabinenschilder, Abschlussprotokoll.
 * Dazu die Logos der Schulen (für die Kabinenschilder) und die Auszählung der Abstimmung.
 */
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Bib, Icon, Panel, Segmented, Select } from './kit';
import { notify } from './uiState';
import { saveFile } from './download';
import { buildDoc, docFileName, type DocKind } from '../pdf/docs';
import { logoKey, removeLogo, setLogoFromFile, useLogos, useOrgLogo } from './logos';
import { hasKeeper, tallyVotes } from '../live/inbox';
import { liveLink, liveReportLink, useLive } from '../live/liveStore';
import { teamName } from '../engine/plan';

const OFF: CSSProperties = { opacity: 0.42, cursor: 'not-allowed' };

interface DocRow {
  kind: DocKind;
  icon: string;
  title: string;
  hint: string;
}

/** Logos der Schulen hochladen; sie bleiben auf diesem Gerät. */
function Logos({ schools }: { schools: string[] }) {
  const logos = useLogos();
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [msg, setMsg] = useState('');

  const pick = async (school: string, file: File | undefined) => {
    if (!file) return;
    const out = await setLogoFromFile(school, file);
    setMsg(out === 'ok' ? `Logo für ${school} gespeichert.` : out === 'no_space' ? 'Der Speicher dieses Browsers ist voll. Entferne ein anderes Logo oder nimm ein kleineres Bild.' : 'Diese Datei ist kein lesbares Bild. Möglich sind PNG, JPEG, WebP und SVG.');
  };

  return (
    <div className="inset mt-4 p-4">
      <p className="text-sm text-ink-2">Die Logos erscheinen auf den Kabinenschildern. Sie werden verkleinert und nur in diesem Browser gespeichert.</p>
      <ul className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {schools.map((school) => {
          const key = logoKey(school);
          const src = logos[key];
          return (
            <li key={key} className="flex min-h-14 items-center gap-3 border-t border-line py-2 first:border-t-0 sm:[&:nth-child(2)]:border-t-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-line" style={{ background: '#ffffff' }}>
                {src ? <img src={src} alt="" className="max-h-full max-w-full object-contain" /> : <Icon name="flag" size={18} className="text-ink-3" />}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium" title={school}>
                {school}
              </span>
              <input
                ref={(el) => {
                  inputs.current[key] = el;
                }}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  void pick(school, e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button type="button" className="btn btn-ghost btn-sm shrink-0" style={{ minHeight: 44 }} onClick={() => inputs.current[key]?.click()} aria-label={`Logo für ${school} ${src ? 'ersetzen' : 'wählen'}`}>
                {src ? 'Ersetzen' : 'Logo wählen'}
              </button>
              {src && (
                <button
                  type="button"
                  className="icon-btn shrink-0"
                  aria-label={`Logo von ${school} entfernen`}
                  onClick={() => {
                    removeLogo(school);
                    setMsg(`Logo von ${school} entfernt.`);
                  }}
                >
                  <Icon name="trash" size={17} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 min-h-5 text-sm text-ink-2" role="status">
        {msg}
      </p>
    </div>
  );
}

export function DocsPanel() {
  const { state, plans, schedule, resolved } = useStore();
  const live = useLive();
  const logos = useLogos();
  const orgLogo = useOrgLogo();
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [only, setOnly] = useState<string>('all');
  const [busy, setBusy] = useState<DocKind | null>(null);
  const [status, setStatus] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [showLogos, setShowLogos] = useState(false);
  const running = useRef(false);

  const noPlan = schedule.items.length === 0;
  const tId = only !== 'all' && plans.some((tp) => tp.cfg.id === only) ? only : null;
  const schools = useMemo(() => {
    const seen = new Map<string, string>();
    plans.forEach((tp) => tp.cfg.teams.forEach((_, i) => {
      const name = teamName(tp, i);
      if (!seen.has(logoKey(name))) seen.set(logoKey(name), name);
    }));
    return [...seen.values()];
  }, [plans]);
  const withLogo = schools.filter((s) => logos[logoKey(s)]).length;
  const total = resolved.reduce((n, r) => n + r.total, 0);
  const played = resolved.reduce((n, r) => n + r.played, 0);
  const liveOn = !!live.session;

  const rows: DocRow[] = [
    {
      kind: 'clipboard',
      icon: 'list',
      title: 'Klemmbrett: Spielplan, Tabelle und QR-Code',
      hint: `Je Turnier ein A4-Blatt mit Spielplan, Tabelle zum Mitschreiben und Endplatzierung. ${liveOn ? 'Mit QR-Code zur Handy-Ansicht.' : 'Mit QR-Code, solange Live läuft.'}${orgLogo ? ' Mit deinem Logo.' : ''}`,
    },
    { kind: 'schedule', icon: 'rows', title: 'Spielplan auf einer Seite', hint: 'Alle Spiele mit Zeit, Feld und Kästchen für das Ergebnis, eingepasst auf ein A4-Blatt.' },
    { kind: 'refcards', icon: 'file', title: 'Schiedsrichterkarten', hint: liveOn ? 'Vier Karten je Blatt, eine je Spiel. Mit QR-Code: Der Schiedsrichter meldet Ergebnis, Fairness und die Besten per Handy, ohne PIN; jede Karte gilt nur für ihr Spiel.' : 'Vier Karten je Blatt, eine je Spiel: Ergebnis, Fairness und die Besten zum Ausfüllen. Mit „Live schalten“ kommt ein QR-Code für den Spielbericht per Handy dazu.' },
    { kind: 'doorsigns', icon: 'flag', title: 'Kabinenschilder', hint: withLogo ? `Ein Blatt je Mannschaft, ${withLogo} von ${schools.length} mit Logo.` : 'Ein Blatt je Mannschaft. Mit Logo, sobald du eines hochgeladen hast.' },
    { kind: 'report', icon: 'trophy', title: 'Abschlussprotokoll', hint: `Endplatzierung, Tabellen, alle Ergebnisse, Auszeichnungen und Unterschriften. ${played} von ${total} Spielen gewertet.` },
  ];

  const make = async (kind: DocKind) => {
    if (running.current || noPlan) return;
    running.current = true;
    setBusy(kind);
    setStatus(null);
    try {
      const bytes = await buildDoc(
        kind,
        { venue: state.venue, plans, schedule, results: state.results, manual: state.manual, votes: state.votes ?? [] },
        { orientation, tId, logos, orgLogo: orgLogo || undefined, reportUrl: liveOn ? (matchId: string, nr: number) => liveReportLink(matchId, nr) : undefined, liveUrl: liveOn ? liveLink() || undefined : undefined },
      );
      const name = docFileName(kind, state.venue);
      const out = await saveFile(name, bytes);
      setStatus(out === 'saved' ? { tone: 'ok', text: `Gespeichert: ${name}` } : out === 'declined' ? { tone: 'bad', text: 'Speichern abgebrochen.' } : { tone: 'bad', text: 'Diese Ansicht kann keine Dateien speichern. Öffne den Planer in einem Browserfenster.' });
    } catch (e) {
      setStatus({ tone: 'bad', text: `Das Dokument konnte nicht erzeugt werden: ${(e as Error).message}` });
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  return (
    <Panel
      id="dokumente"
      i={1}
      title="Dokumente zum Drucken"
      action={
        plans.length > 1 ? (
          <Select id="doc-turnier" label="Turnier" className="w-full sm:w-64" value={tId ?? 'all'} onChange={setOnly} options={[{ value: 'all', label: 'Alle Turniere' }, ...plans.map((tp) => ({ value: tp.cfg.id, label: tp.label }))]} />
        ) : undefined
      }
    >
      <ul>
        {rows.map((r) => (
          <li key={r.kind} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-t border-line py-3.5 first:border-t-0 first:pt-0 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-surface-3 text-ink-2" aria-hidden="true">
              <Icon name={r.icon} size={20} />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold leading-snug">{r.title}</span>
              <span className="block text-sm leading-snug text-ink-2">{r.hint}</span>
            </span>
            <span className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:justify-end">
              {r.kind === 'schedule' && (
                <Segmented
                  label="Format des Spielplans"
                  value={orientation}
                  onChange={setOrientation}
                  options={[
                    { value: 'portrait', label: 'hoch' },
                    { value: 'landscape', label: 'quer' },
                  ]}
                />
              )}
              {r.kind === 'doorsigns' && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} aria-expanded={showLogos} aria-controls="doc-logos" onClick={() => setShowLogos((v) => !v)}>
                  Logos
                </button>
              )}
              <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44, ...(noPlan ? OFF : busy === r.kind ? { cursor: 'progress' } : {}) }} aria-disabled={noPlan || busy !== null} aria-busy={busy === r.kind} onClick={() => make(r.kind)} aria-label={`${r.title} als PDF herunterladen`}>
                <Icon name="download" size={16} />
                {busy === r.kind ? 'Wird erzeugt …' : 'PDF'}
              </button>
            </span>
            {r.kind === 'doorsigns' && showLogos && (
              <div id="doc-logos" className="col-span-full">
                <Logos schools={schools} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 flex min-h-6 items-start gap-2 text-sm font-medium" role="status" style={{ color: status ? (status.tone === 'ok' ? 'var(--ok)' : 'var(--bad)') : 'var(--ink-3)' }}>
        {status ? (
          <>
            <Icon name={status.tone === 'ok' ? 'check' : 'alert'} size={17} className="mt-px shrink-0" />
            <span className="min-w-0 break-words">{status.text}</span>
          </>
        ) : (
          <span className="font-normal">Alle Dokumente entstehen auf diesem Gerät. {tId ? 'Klemmbrett, Karten, Schilder und Protokoll enthalten nur das gewählte Turnier.' : ''}</span>
        )}
      </p>
    </Panel>
  );
}

/** Auszählung der Abstimmung: erscheint, sobald Stimmen eingegangen sind. */
export function VotesPanel() {
  const { state, dispatch, plans } = useStore();
  const votes = state.votes ?? [];
  if (!votes.length) return null;
  return (
    <Panel
      reveal
      title="Abstimmung"
      action={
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
      }
    >
      <p className="mb-3 text-sm text-ink-2">
        {votes.length} {votes.length === 1 ? 'Stimme' : 'Stimmen'} über den QR-Code der Schiedsrichterkarten. Die Auszählung steht auch im Abschlussprotokoll.
      </p>
      <div className="flex flex-col gap-5">
        {plans.map((tp) => {
          const cats: { cat: 'player' | 'keeper'; title: string }[] = [{ cat: 'player', title: 'Beste Spielerin / bester Spieler' }];
          if (hasKeeper(tp.cfg.sport)) cats.push({ cat: 'keeper', title: 'Beste Torhüterin / bester Torwart' });
          const lists = cats.map((c) => ({ ...c, list: tallyVotes(votes, tp.cfg.id, c.cat).slice(0, 3) }));
          if (lists.every((l) => !l.list.length)) return null;
          return (
            <section key={tp.cfg.id} aria-label={tp.label}>
              <h4 className="mb-2 flex items-center gap-2 font-semibold">
                <Bib index={tp.index} size={24} label={tp.label} />
                {tp.label}
              </h4>
              <div className="grid gap-4 sm:grid-cols-2">
                {lists.map((l) => (
                  <div key={l.cat} className="inset p-3">
                    <p className="text-sm font-semibold text-ink-2">{l.title}</p>
                    {l.list.length ? (
                      <ol className="mt-1.5 flex flex-col gap-1">
                        {l.list.map((v, i) => (
                          <li key={`${v.team}-${v.no}`} className="flex items-baseline gap-2">
                            <span className="display num w-10 shrink-0 text-[1.35rem]" style={{ color: i === 0 ? 'var(--accent-ink)' : 'var(--ink-2)' }}>
                              {v.no}
                            </span>
                            <span className={`min-w-0 flex-1 truncate ${i === 0 ? 'font-semibold' : ''}`}>{teamName(tp, v.team)}</span>
                            <span className="num shrink-0 text-sm text-ink-2">
                              {v.count} {v.count === 1 ? 'Stimme' : 'Stimmen'}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-1.5 text-sm text-ink-3">Noch keine Stimme.</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

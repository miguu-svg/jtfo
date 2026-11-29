/**
 * Dokumente zum Drucken: Klemmbrett, Spielplan auf einer Seite, Schiedsrichterkarten, Kabinenschilder,
 * Feldkarten, Turnierverlauf bzw. Abschlussprotokoll und der Weg zu den Urkunden (Schritt 6).
 * Dazu die Logos der Mannschaften (für die Kabinenschilder).
 * Mit `kinds` zeigt die Liste nur diese Dokumente (Schritt 5 zum Beispiel nur den Turnierverlauf).
 */
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../state/store';
import { Icon, Panel, Segmented, Select } from './kit';
import { saveFile } from './download';
import { buildDoc, docFileName, docTitle, type DocKind } from '../pdf/docs';
import { loadCertOptions } from './StepCertificates';
import { withTransition } from './uiState';
import { logoKey, removeLogo, setLogoFromFile, useLogos, useOrgLogo } from './logos';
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

/** Schritt der Urkunden (0-basiert): der sechste Schritt. */
const CERT_STEP = 5;

export function DocsPanel({ kinds, title = 'Dokumente zum Drucken', i = 1 }: { kinds?: DocKind[]; title?: string; i?: number } = {}) {
  const { state, dispatch, plans, schedule, resolved } = useStore();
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
  const interim = played < total;

  const all: DocRow[] = [
    {
      kind: 'clipboard',
      icon: 'list',
      title: 'Klemmbrett: Spielplan, Kreuztabelle und QR-Code',
      hint: `Je Turnier ein A4-Blatt mit Spielplan, Kreuztabelle zum Ausrechnen, Endplatzierung und deinen Hinweisen. ${liveOn ? 'Mit QR-Code zum Live-Stand.' : 'Der QR-Code zum Live-Stand kommt dazu, sobald Live läuft.'}${orgLogo ? ' Mit deinem Logo.' : ''}`,
    },
    { kind: 'schedule', icon: 'rows', title: 'Spielplan auf einer Seite', hint: 'Alle Spiele mit Zeit, Feld und Kästchen für das Ergebnis, eingepasst auf ein A4-Blatt.' },
    { kind: 'refcards', icon: 'file', title: 'Schiedsrichterkarten', hint: liveOn ? 'Vier Karten je Blatt, eine je Spiel. Mit QR-Code: Die Schiedsrichter melden Ergebnis, Fairness, Fair-Play-Mannschaft und die Besten per Handy, ohne PIN. Jede Karte gilt nur für ihr Spiel.' : 'Vier Karten je Blatt, eine je Spiel: Ergebnis, Fairness, Fair-Play-Mannschaft und die Besten zum Ankreuzen. Sobald Live läuft, kommt ein QR-Code für den Spielbericht per Handy dazu.' },
    { kind: 'doorsigns', icon: 'flag', title: 'Kabinenschilder', hint: withLogo ? `Ein Blatt je Mannschaft, ${withLogo} von ${schools.length} mit Logo.` : 'Ein Blatt je Mannschaft. Mit Logo, sobald du eines hochgeladen hast.' },
    { kind: 'fieldcards', icon: 'grid', title: 'Feldkarten', hint: `Je Spielfeld ein großes Schild zum Aufhängen, mit den Turnieren auf dem Feld${liveOn ? ' und dem QR-Code zum Live-Stand' : ''}.` },
    {
      kind: 'report',
      icon: 'trophy',
      title: interim ? 'Turnierverlauf (Zwischenstand)' : 'Abschlussprotokoll',
      hint: interim
        ? `Ergebnisse, Tabellen, Auszeichnungen und Fair-Play nach dem aktuellen Stand: ${played} von ${total} Spielen gewertet. Sind alle gewertet, wird daraus das Abschlussprotokoll mit Unterschriften.`
        : 'Endplatzierung, Tabellen, alle Ergebnisse, Auszeichnungen, Fair-Play und Unterschriften.',
    },
    { kind: 'certificates', icon: 'spark', title: 'Urkunden', hint: 'Für jede Mannschaft nach Platzierung, für die Besten und die Fair-Play-Mannschaft. Texte und Unterschriften stellst du in Schritt 6 ein.' },
  ];
  const rows = kinds ? all.filter((r) => kinds.includes(r.kind)) : all;

  const make = async (kind: DocKind) => {
    if (running.current || noPlan) return;
    running.current = true;
    setBusy(kind);
    setStatus(null);
    try {
      const bytes = await buildDoc(
        kind,
        { venue: state.venue, plans, schedule, results: state.results, manual: state.manual, votes: state.votes ?? [], awards: state.awards ?? {}, fairness: state.fairness, fairPick: state.fairPick ?? {}, notes: state.notes ?? [] },
        {
          orientation,
          tId,
          logos,
          orgLogo: orgLogo || undefined,
          reportUrl: liveOn ? (matchId: string, nr: number) => liveReportLink(matchId, nr) : undefined,
          liveUrl: liveOn ? liveLink() || undefined : undefined,
          cert: kind === 'certificates' ? loadCertOptions(state.venue) : undefined,
        },
      );
      const name = docFileName(kind, state.venue, interim);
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
      id={kinds ? undefined : 'dokumente'}
      i={i}
      title={title}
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
              {r.kind === 'certificates' && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={() => withTransition('fwd', () => dispatch({ type: 'step', step: CERT_STEP }))}>
                  Einstellen
                  <Icon name="right" size={16} />
                </button>
              )}
              {r.kind === 'doorsigns' && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} aria-expanded={showLogos} aria-controls="doc-logos" onClick={() => setShowLogos((v) => !v)}>
                  Logos
                </button>
              )}
              <button type="button" className="btn btn-strong btn-sm" style={{ minHeight: 44, ...(noPlan ? OFF : busy === r.kind ? { cursor: 'progress' } : {}) }} aria-disabled={noPlan || busy !== null} aria-busy={busy === r.kind} onClick={() => make(r.kind)} aria-label={`${r.kind === 'report' ? docTitle('report', interim) : r.title} als PDF herunterladen`}>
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
          <span className="font-normal">Alle Dokumente entstehen auf diesem Gerät. {tId ? 'Außer dem Spielplan enthalten sie nur das gewählte Turnier.' : ''}</span>
        )}
      </p>
    </Panel>
  );
}

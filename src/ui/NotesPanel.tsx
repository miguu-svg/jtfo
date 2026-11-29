/**
 * Hinweise der Turnierleitung: kurze Mitteilungen an alle (Verspätung, Feldwechsel, Siegerehrung).
 * Sie erscheinen auf den Handys und im Vollbild; angeheftete stehen oben.
 */
import { useState } from 'react';
import { NOTE_MAX, useStore } from '../state/store';
import { Bib, Icon, Panel, Select, Switch, type Option } from './kit';
import { useLive } from '../live/liveStore';
import type { TourNote } from '../engine/types';

type Notify = (msg: string, undo?: boolean) => void;

const TEMPLATES = ['Die Siegerehrung beginnt um ', 'Die Spiele auf Feld 1 beginnen etwa 10 Minuten später.', 'Bitte die Kabinen bis '];

const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Angeheftete zuerst, sonst die neuesten oben. */
export function sortNotes(notes: TourNote[]): TourNote[] {
  return notes.slice().sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at - a.at);
}

function NoteForm({ id, initial, tOptions, onSave, onCancel, submitLabel }: { id: string; initial: { text: string; tId: string; pinned: boolean }; tOptions: Option<string>[] | null; onSave: (v: { text: string; tId: string; pinned: boolean }) => void; onCancel?: () => void; submitLabel: string }) {
  const [text, setText] = useState(initial.text);
  const [tId, setTId] = useState(initial.tId);
  const [pinned, setPinned] = useState(initial.pinned);
  const empty = !text.trim();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (empty) return;
        onSave({ text, tId, pinned });
        if (!onCancel) {
          setText('');
          setPinned(false);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor={`${id}-text`}>
          Hinweis
        </label>
        <textarea
          id={`${id}-text`}
          name={`${id}-text`}
          className="note-text"
          rows={3}
          maxLength={NOTE_MAX}
          value={text}
          placeholder="Zum Beispiel: Das Finale beginnt um 15:20 Uhr auf Feld 1."
          aria-describedby={`${id}-count`}
          onChange={(e) => setText(e.target.value.slice(0, NOTE_MAX))}
          onKeyDown={(e) => {
            // Strg/Cmd+Enter schickt ab, Escape bricht das Bearbeiten ab
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            } else if (e.key === 'Escape' && onCancel) onCancel();
          }}
        />
        <p id={`${id}-count`} className="mt-1 text-right text-xs text-ink-3">
          {text.length} von {NOTE_MAX} Zeichen
        </p>
      </div>
      {!onCancel && !text && (
        <div className="-mt-2 flex flex-wrap gap-1.5" aria-label="Vorlagen">
          {TEMPLATES.map((t) => (
            <button key={t} type="button" className="note-template" onClick={() => setText(t)}>
              {t.trim().replace(/ $/, '')}
              {t.endsWith(' ') ? ' …' : ''}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        {tOptions && <Select id={`${id}-t`} label="Gilt für" className="w-full sm:w-[16rem]" value={tId} options={tOptions} onChange={setTId} />}
        <Switch label="Oben anheften" checked={pinned} onChange={setPinned} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary btn-sm" aria-disabled={empty || undefined} style={empty ? { opacity: 0.42, cursor: 'not-allowed' } : undefined}>
          <Icon name={onCancel ? 'check' : 'note'} size={16} />
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Abbrechen
          </button>
        )}
      </div>
    </form>
  );
}

export function NotesPanel({ notify }: { notify: Notify }) {
  const { state, dispatch, plans } = useStore();
  const live = useLive();
  const on = !!live.session;
  const [editing, setEditing] = useState<string | null>(null);
  const notes = sortNotes(state.notes ?? []);
  const tOptions: Option<string>[] | null = plans.length > 1 ? [{ value: '', label: 'alle Turniere' }, ...plans.map((tp) => ({ value: tp.cfg.id, label: tp.label, icon: <Bib index={tp.index} size={22} label={tp.label} /> }))] : null;
  const tOf = (tId?: string | null) => (tId ? plans.find((tp) => tp.cfg.id === tId) : undefined);

  const save = (note: TourNote, verb: string) => {
    dispatch({ type: 'note', note });
    notify(on ? `Hinweis ${verb}. Er steht jetzt auf den Handys und im Vollbild.` : `Hinweis ${verb}. Er erscheint auf den Handys, sobald Live läuft.`);
  };

  return (
    <Panel id="hinweise" reveal title="Hinweise">
      <p className="-mt-2 mb-4 max-w-[60ch] text-sm text-ink-2">Kurze Mitteilungen an alle: Verspätungen, Feldwechsel, Siegerehrung. Sie stehen auf den Handys und im Vollbild{on ? '' : ', sobald Live läuft'}. Angeheftete stehen oben.</p>

      <NoteForm
        id="note-new"
        initial={{ text: '', tId: '', pinned: false }}
        tOptions={tOptions}
        submitLabel={on ? 'Hinweis veröffentlichen' : 'Hinweis speichern'}
        onSave={(v) => save({ id: newId(), text: v.text, at: Date.now(), ...(v.tId ? { tId: v.tId } : {}), ...(v.pinned ? { pinned: true } : {}) }, on ? 'veröffentlicht' : 'gespeichert')}
      />

      <div className="hairline mt-5 pt-4">
        {notes.length === 0 ? (
          <p className="text-sm text-ink-3">Noch keine Hinweise.</p>
        ) : (
          <ul className="flex flex-col gap-2.5" aria-label="Hinweise">
            {notes.map((n) => {
              const tp = tOf(n.tId);
              if (editing === n.id) {
                return (
                  <li key={n.id} className="note-card">
                    <NoteForm
                      id={`note-${n.id}`}
                      initial={{ text: n.text, tId: n.tId ?? '', pinned: !!n.pinned }}
                      tOptions={tOptions}
                      submitLabel="Speichern"
                      onCancel={() => setEditing(null)}
                      onSave={(v) => {
                        save({ id: n.id, text: v.text, at: n.at, ...(v.tId ? { tId: v.tId } : {}), ...(v.pinned ? { pinned: true } : {}) }, 'geändert');
                        setEditing(null);
                      }}
                    />
                  </li>
                );
              }
              return (
                <li key={n.id} className="note-card" data-pinned={n.pinned || undefined}>
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 shrink-0" style={{ color: n.pinned ? 'var(--hot-ink, var(--accent-ink))' : 'var(--ink-3)' }} aria-hidden="true">
                      <Icon name={n.pinned ? 'pin' : 'note'} size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-line break-words leading-snug">{n.text}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
                        {n.pinned && <span className="font-semibold">angeheftet</span>}
                        {tp ? (
                          <span className="inline-flex items-center gap-1">
                            <Bib index={tp.index} size={16} label={tp.label} />
                            {tp.label}
                          </span>
                        ) : (
                          plans.length > 1 && <span>alle Turniere</span>
                        )}
                        <span className="num">{clock(n.at)} Uhr</span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap justify-end gap-1">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(n.id)} aria-label={`Hinweis bearbeiten: ${n.text.slice(0, 40)}`}>
                      <Icon name="edit" size={15} />
                      Bearbeiten
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-pressed={!!n.pinned} onClick={() => dispatch({ type: 'note', note: { ...n, pinned: !n.pinned } })}>
                      <Icon name="pin" size={15} />
                      {n.pinned ? 'Lösen' : 'Anheften'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Hinweis löschen: ${n.text.slice(0, 40)}`}
                      onClick={() => {
                        dispatch({ type: 'removeNote', id: n.id });
                        notify('Hinweis gelöscht.');
                      }}
                    >
                      <Icon name="trash" size={15} />
                      Löschen
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Panel>
  );
}

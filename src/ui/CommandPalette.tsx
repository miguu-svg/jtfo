/**
 * Befehlspalette: Strg+K bzw. Cmd+K öffnet eine Suche über Schritte, Turniere, Beispiele und Aktionen.
 * Ein Glasblatt über der Seite; vollständig per Tastatur bedienbar.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useHistory, useStore } from '../state/store';
import { Bib, Icon } from './kit';
import { closePalette, notify, selectTournament, setTheme, togglePalette, usePaletteOpen, useTheme, withTransition } from './uiState';
import { MAX_TOURNAMENTS, PRESETS } from '../engine/presets';
import { optimizePlan } from '../engine/smartcheck';
import { simulateResults } from '../engine/simulate';
import { fmtDur, fmtTime } from '../engine/time';
import type { ScheduleResult } from '../engine/types';
import { localScreenUrl } from '../live/sync';

interface Command {
  id: string;
  group: string;
  title: string;
  sub?: string;
  icon: ReactNode;
  keywords?: string;
  /** Markiert den aktuell gültigen Zustand (z. B. gewähltes Farbschema). */
  current?: boolean;
  run: () => void;
}

const STEP_NAMES = ['Spielort und Tag', 'Sportarten und Mannschaften', 'Planung und Prüfung', 'Vorschau und Druck', 'Turnierverlauf', 'Urkunden'];
const STEP_ICONS = ['hall', 'users', 'rows', 'print', 'flag', 'award'];
const STEP_WORDS = [
  'spielort halle platz tagesrahmen felder zeiten veranstaltung datum',
  'mannschaften teams regeln wertung spielmodus klassen',
  'plan zeitstrahl smart-check konflikt reihenfolge pausen',
  'pdf export druck drucken vorschau unterlagen klemmbrett karten',
  'ergebnisse tabellen live fairness auszeichnungen zeitplan hinweise turniertag',
  'urkunden siegerurkunde platzierung ehrung fair-play',
];
const CLOSE_MS = 140;

/** Suchtext ohne Akzente, Umlaute und Großschreibung. */
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase();

const atWordStart = (hay: string, w: string) => {
  let i = hay.indexOf(w);
  while (i >= 0) {
    if (i === 0 || !/[a-z0-9]/.test(hay[i - 1])) return true;
    i = hay.indexOf(w, i + 1);
  }
  return false;
};

/** -1 = kein Treffer. Höher = besser; Treffer am Wortanfang des Titels zuerst. */
function score(c: Command, words: string[]): number {
  const title = norm(c.title);
  const hay = `${title} ${norm(c.sub ?? '')} ${norm(c.keywords ?? '')} ${norm(c.group)}`;
  let s = 0;
  for (const w of words) {
    if (!hay.includes(w)) return -1;
    s += title.startsWith(w) ? 5 : atWordStart(title, w) ? 4 : title.includes(w) ? 2 : atWordStart(hay, w) ? 1 : 0;
  }
  return s;
}

function IconTile({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-ink-2" style={{ background: 'color-mix(in srgb, var(--ink) 6%, transparent)', boxShadow: 'inset 0 0 0 1px var(--line)' }}>
      {children}
    </span>
  );
}

function useCommands(): Command[] {
  const { state, dispatch, plans, schedule } = useStore();
  const history = useHistory();
  const theme = useTheme();

  return useMemo(() => {
    const goStep = (step: number, after?: () => void) => {
      const dir = step > state.step ? 'fwd' : step < state.step ? 'back' : 'none';
      withTransition(dir, () => dispatch({ type: 'step', step }));
      if (after) window.setTimeout(after, 60);
    };
    const icon = (name: string) => (
      <IconTile>
        <Icon name={name} size={18} />
      </IconTile>
    );
    const list: Command[] = [];

    STEP_NAMES.forEach((name, i) =>
      list.push({ id: `step-${i}`, group: 'Schritte', title: name, sub: `Schritt ${i + 1} von ${STEP_NAMES.length}`, icon: icon(STEP_ICONS[i]), keywords: `gehe zu seite ${i + 1} ${STEP_WORDS[i]}`, current: state.step === i, run: () => goStep(i) }),
    );

    plans.forEach((tp) =>
      list.push({
        id: `t-${tp.cfg.id}`,
        group: 'Turniere',
        title: `${tp.label} bearbeiten`,
        sub: `${tp.cfg.teams.length} Mannschaften, ${tp.structure.matches.length} Spiele`,
        icon: (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center">
            <Bib index={tp.index} size={32} label={`Turnier ${tp.index + 1}`} />
          </span>
        ),
        keywords: `turnier ${tp.index + 1} teams mannschaften regeln ${tp.rules.sport.name} ${tp.short} ${tp.cfg.teams.join(' ')}`,
        run: () => {
          selectTournament(tp.cfg.id);
          goStep(1);
        },
      }),
    );
    if (state.tournaments.length < MAX_TOURNAMENTS) {
      list.push({
        id: 't-add',
        group: 'Turniere',
        title: 'Turnier hinzufügen',
        sub: `${state.tournaments.length} von ${MAX_TOURNAMENTS} angelegt`,
        icon: icon('plus'),
        keywords: 'neu anlegen weiteres turnier',
        run: () => {
          dispatch({ type: 'addTournament' });
          notify('Turnier hinzugefügt.');
          goStep(0);
        },
      });
    }

    PRESETS.forEach((p) =>
      list.push({
        id: `preset-${p.id}`,
        group: 'Beispiele',
        title: `Beispiel laden: ${p.name}`,
        sub: p.description,
        icon: icon('flag'),
        keywords: 'beispiel vorlage preset laden ausprobieren',
        run: () => {
          dispatch({ type: 'load', state: { ...p.build(), step: state.step } });
          notify(`Beispiel „${p.name}“ geladen.`);
        },
      }),
    );

    const maxWait = (r: ScheduleResult) => r.teamStats.reduce((m, t) => Math.max(m, t.maxWait), 0);
    list.push({
      id: 'plan-optimize',
      group: 'Plan',
      title: 'Reihenfolge optimieren',
      sub: schedule.items.length ? `Aktuell: letzter Abpfiff ${fmtTime(schedule.endOfPlay)}, längste Wartezeit ${fmtDur(maxWait(schedule))}` : 'Sucht nach kürzeren Wartezeiten und einem früheren Ende',
      icon: icon('spark'),
      keywords: 'optimierung wartezeit pausen fairness smart-check ki besser',
      run: () => {
        const res = optimizePlan(state, 400);
        if (!res.improved) {
          notify('Keine bessere Reihenfolge gefunden. Der Plan bleibt, wie er ist.', false);
          return;
        }
        dispatch({ type: 'apply', fn: (s) => ({ ...s, plan: res.plan }) });
        notify(res.after.endOfPlay < res.before.endOfPlay ? `Reihenfolge optimiert: Ende ${fmtTime(res.after.endOfPlay)} statt ${fmtTime(res.before.endOfPlay)}.` : `Reihenfolge optimiert: längste Wartezeit ${fmtDur(maxWait(res.after))} statt ${fmtDur(maxWait(res.before))}.`);
      },
    });
    if (plans.length > 1) {
      list.push({
        id: 'plan-parallel',
        group: 'Plan',
        title: 'Turniere ineinander laufen lassen',
        sub: 'Die Spiele aller Turniere wechseln sich auf den Feldern ab',
        icon: icon('grid'),
        keywords: 'ablauf parallel verzahnt gleichzeitig modus',
        current: state.plan.mode === 'parallel',
        run: () => {
          if (state.plan.mode === 'parallel') {
            notify('Die Turniere laufen bereits ineinander.', false);
            return;
          }
          dispatch({ type: 'plan', patch: { mode: 'parallel' } });
          notify('Die Turniere laufen ineinander.');
        },
      });
      list.push({
        id: 'plan-staggered',
        group: 'Plan',
        title: 'Turniere nacheinander laufen lassen',
        sub: 'Ein Turnier beginnt erst, wenn das vorige beendet ist',
        icon: icon('list'),
        keywords: 'ablauf gestaffelt hintereinander modus',
        current: state.plan.mode === 'staggered',
        run: () => {
          if (state.plan.mode === 'staggered') {
            notify('Die Turniere laufen bereits nacheinander.', false);
            return;
          }
          dispatch({ type: 'plan', patch: { mode: 'staggered' } });
          notify('Die Turniere laufen nacheinander.');
        },
      });
    }

    const hasResults = Object.values(state.results).some((r) => r.some((v) => v != null));
    list.push({
      id: 'res-sim',
      group: 'Ergebnisse',
      title: 'Ergebnisse simulieren',
      sub: 'Füllt alle Spiele mit Zufallsergebnissen, um Tabellen und Finalrunde zu prüfen',
      icon: icon('shuffle'),
      keywords: 'zufall test probe ausfüllen tabellen',
      run: () => {
        dispatch({ type: 'results', results: simulateResults(state, Math.floor(Math.random() * 1e9) + 1) });
        notify('Alle Spiele mit Zufallsergebnissen gefüllt.');
      },
    });
    if (hasResults) {
      list.push({
        id: 'res-clear',
        group: 'Ergebnisse',
        title: 'Ergebnisse leeren',
        sub: 'Entfernt alle eingetragenen Ergebnisse und Entscheide',
        icon: icon('trash'),
        keywords: 'löschen zurücksetzen entfernen',
        run: () => {
          dispatch({ type: 'clearResults' });
          notify('Alle Ergebnisse gelöscht.');
        },
      });
    }

    list.push({
      id: 'pdf',
      group: 'PDF',
      title: 'Zum PDF-Export',
      sub: 'Zum Ausfüllen am Gerät oder zum Drucken fürs Klemmbrett',
      icon: icon('download'),
      keywords: 'herunterladen download drucken export datei ausfüllbar interaktiv',
      run: () => goStep(3, () => document.getElementById('pdf-export')?.scrollIntoView({ block: 'start' })),
    });
    list.push({
      id: 'docs',
      group: 'PDF',
      title: 'Dokumente zum Drucken',
      sub: 'Spielplan, Klemmbrett, Schiedsrichterkarten, Feldkarten, Kabinenschilder, Turnierverlauf',
      icon: icon('print'),
      keywords: 'drucken ausdrucken a4 schiedsrichter karten feldkarten kabine schilder logo protokoll abschluss turnierverlauf klemmbrett kreuztabelle',
      run: () => goStep(3, () => document.getElementById('dokumente')?.scrollIntoView({ block: 'start' })),
    });
    list.push({
      id: 'screen',
      group: 'Live',
      title: 'Vollbild für Beamer oder Fernseher öffnen',
      sub: 'Spielstände, Spieltag und Tabellen in einem eigenen Fenster für den zweiten Bildschirm',
      icon: icon('monitor'),
      keywords: 'vollbild bildschirm beamer fernseher tv stadion anzeige extern übertragung',
      run: () => {
        if (!window.open(localScreenUrl(), 'jtfo-vollbild', 'popup,width=1280,height=720')) notify('Der Browser hat das Fenster blockiert. Erlaube Pop-ups für diese Seite.', false);
      },
    });
    list.push({
      id: 'live',
      group: 'Live',
      title: 'Live: Handy, Helfer am Feld, Abstimmung',
      sub: 'QR-Code für Zuschauer, PIN für Helfer, Wahl der besten Spielerin und des besten Spielers',
      icon: icon('users'),
      keywords: 'live qr code handy helfer pin spielstand melden abstimmung voten bester spieler torwart',
      run: () => goStep(4, () => document.getElementById('live')?.scrollIntoView({ block: 'start' })),
    });
    list.push({
      id: 'sched-edit',
      group: 'Turniertag',
      title: 'Zeitplan anpassen',
      sub: 'Spiel verlegen, tauschen oder gleichzeitig legen, Verspätung nachtragen',
      icon: icon('move'),
      keywords: 'verlegen verschieben tauschen parallel gleichzeitig feld frei verspätung verzug uhrzeit reihenfolge finale platz 3',
      run: () => goStep(4, () => document.getElementById('zeitplan-anpassen')?.scrollIntoView({ block: 'start' })),
    });
    list.push({
      id: 'note-new',
      group: 'Turniertag',
      title: 'Hinweis an alle schreiben',
      sub: 'Erscheint auf den Handys und im Vollbild',
      icon: icon('note'),
      keywords: 'hinweis mitteilung durchsage ansage nachricht info verspätung siegerehrung',
      run: () =>
        goStep(4, () => {
          document.getElementById('hinweise')?.scrollIntoView({ block: 'start' });
          document.getElementById('note-new-text')?.focus({ preventScroll: true });
        }),
    });
    list.push({
      id: 'start',
      group: 'Über den Planer',
      title: 'Startseite ansehen',
      sub: 'Trailer und Überblick, was der Turnierplaner kann',
      icon: icon('play'),
      keywords: 'startseite website landing film video trailer überblick',
      run: () => {
        window.location.hash = '#start';
        window.scrollTo({ top: 0 });
      },
    });
    list.push({
      id: 'howto',
      group: 'Über den Planer',
      title: 'So funktioniert Spielstand',
      sub: 'Alle Schritte, wer am Turniertag was tut, Unterlagen und häufige Fragen',
      icon: icon('info'),
      keywords: 'hilfe faq fragen antworten anleitung erklärung so funktioniert datenschutz rollen unterlagen',
      run: () => {
        window.location.hash = '#so-funktionierts';
      },
    });

    if (history.canUndo) {
      list.push({
        id: 'undo',
        group: 'Bearbeiten',
        title: `Rückgängig: ${history.undoLabel}`,
        sub: 'Nimmt die letzte Änderung zurück',
        icon: icon('undo'),
        keywords: 'zurücknehmen zurück undo widerrufen letzte änderung',
        run: history.undo,
      });
    }
    if (history.canRedo) {
      list.push({
        id: 'redo',
        group: 'Bearbeiten',
        title: `Wiederholen: ${history.redoLabel}`,
        sub: 'Stellt die zurückgenommene Änderung wieder her',
        icon: (
          <IconTile>
            <span className="inline-flex -scale-x-100">
              <Icon name="undo" size={18} />
            </span>
          </IconTile>
        ),
        keywords: 'wiederherstellen redo erneut',
        run: history.redo,
      });
    }

    list.push({ id: 'theme-light', group: 'Darstellung', title: 'Helles Design', icon: icon('sun'), keywords: 'farbschema hell light tag thema', current: theme === 'light', run: () => setTheme('light') });
    list.push({ id: 'theme-dark', group: 'Darstellung', title: 'Dunkles Design', icon: icon('moon'), keywords: 'farbschema dunkel dark nacht thema', current: theme === 'dark', run: () => setTheme('dark') });
    list.push({ id: 'theme-system', group: 'Darstellung', title: 'Design wie das System', icon: icon('monitor'), keywords: 'farbschema automatisch gerät thema', current: theme === 'system', run: () => setTheme('system') });

    return list;
  }, [state, dispatch, plans, schedule, theme, history]);
}

function PaletteDialog({ closing }: { closing: boolean }) {
  const commands = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [kb, setKb] = useState({ h: typeof window !== 'undefined' ? window.innerHeight : 800, lift: 0 });
  const overlay = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = 'befehle-liste';

  /** Treffer: bei leerer Suche alle in fester Reihenfolge, sonst Gruppen nach bestem Treffer. */
  const visible = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    if (!words.length) return commands;
    const hits = commands.map((c, i) => ({ c, s: score(c, words), i })).filter((h) => h.s >= 0);
    const best = new Map<string, number>();
    hits.forEach((h) => best.set(h.c.group, Math.max(best.get(h.c.group) ?? -1, h.s)));
    hits.sort((a, b) => (best.get(b.c.group) as number) - (best.get(a.c.group) as number) || (a.c.group === b.c.group ? b.s - a.s || a.i - b.i : a.i - b.i));
    // gleiche Gruppen zusammenhalten
    const order: string[] = [];
    hits.forEach((h) => {
      if (!order.includes(h.c.group)) order.push(h.c.group);
    });
    return order.flatMap((g) => hits.filter((h) => h.c.group === g).map((h) => h.c));
  }, [commands, query]);

  /** Dieselben Treffer, nach Gruppen gebündelt; i ist die Position in der flachen Liste. */
  const groups = useMemo(() => {
    const out: { name: string; items: { c: Command; i: number }[] }[] = [];
    visible.forEach((c, i) => {
      const last = out[out.length - 1];
      if (last && last.name === c.group) last.items.push({ c, i });
      else out.push({ name: c.group, items: [{ c, i }] });
    });
    return out;
  }, [visible]);

  // Ansage für Screenreader: erst, wenn das Tippen kurz ruht
  const [said, setSaid] = useState('');
  useEffect(() => {
    const q = query.trim();
    const text = !q ? '' : visible.length === 0 ? `Nichts gefunden für „${q}“.` : `${visible.length} Treffer für „${q}“.`;
    const id = window.setTimeout(() => setSaid(text), 500);
    return () => window.clearTimeout(id);
  }, [query, visible.length]);

  // Die Seite dahinter rollt nicht mit: Rad und Wischen wirken nur in der Trefferliste.
  useEffect(() => {
    const el = overlay.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const l = list.current;
      if (l && l.contains(e.target as Node)) {
        const max = l.scrollHeight - l.clientHeight;
        if ((e.deltaY < 0 && l.scrollTop > 0) || (e.deltaY > 0 && l.scrollTop < max - 0.5)) return;
      }
      e.preventDefault();
    };
    const onTouchMove = (e: TouchEvent) => {
      const l = list.current;
      // In einer rollbaren Liste hält overscroll-behavior die Bewegung fest.
      if (l && l.contains(e.target as Node) && l.scrollHeight > l.clientHeight) return;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    if (active > visible.length - 1) setActive(Math.max(0, visible.length - 1));
  }, [visible.length, active]);

  // Fokus: beim Öffnen hinein, beim Schließen zurück
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // Auf Touch-Geräten nicht sofort die Tastatur aufklappen: erst die Liste zeigen.
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus();
    else dialog.current?.focus();
    return () => {
      if (before && before.isConnected && before !== document.body) before.focus({ preventScroll: true });
      else (document.getElementById('inhalt') ?? document.querySelector<HTMLElement>('main'))?.focus?.({ preventScroll: true });
    };
  }, []);

  // Bildschirmtastatur: Blatt über die Tastatur heben (nur transform)
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const read = () => setKb({ h: vv.height, lift: Math.max(0, window.innerHeight - vv.height - vv.offsetTop) });
    read();
    vv.addEventListener('resize', read);
    vv.addEventListener('scroll', read);
    return () => {
      vv.removeEventListener('resize', read);
      vv.removeEventListener('scroll', read);
    };
  }, []);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, visible]);

  const run = (c: Command) => {
    closePalette();
    // erst schließen, dann ausführen: Seitenübergänge starten ohne das Blatt im Bild
    window.setTimeout(c.run, 0);
  };

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closePalette();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visible.length) setActive((a) => (a + 1) % visible.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visible.length) setActive((a) => (a - 1 + visible.length) % visible.length);
    } else if (e.key === 'Home' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      setActive(Math.max(0, visible.length - 1));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setActive((a) => Math.min(visible.length - 1, a + 6));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 6));
    } else if (e.key === 'Enter') {
      // Nur aus dem Suchfeld (oder vom Blatt selbst): Auf einem Knopf löst Enter den Knopf aus, nicht den markierten Befehl.
      const el = e.target as HTMLElement;
      if (el !== input.current && el !== dialog.current) return;
      e.preventDefault();
      if (visible[active]) run(visible[active]);
    } else if (e.key === 'Tab') {
      // Fokus bleibt im Dialog: zwischen Suchfeld und Schließen-Knopf pendeln
      const nodes = Array.from(dialog.current?.querySelectorAll<HTMLElement>('input, button') ?? []);
      if (!nodes.length) return;
      const i = nodes.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      nodes[(i + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length].focus();
    }
  };

  // Pos1/Ende im leeren Suchfeld springen in der Liste
  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Home' || e.key === 'End') && query === '') {
      e.preventDefault();
      setActive(e.key === 'Home' ? 0 : Math.max(0, visible.length - 1));
    }
  };

  const fade: CSSProperties = closing ? { opacity: 0, transition: `opacity ${CLOSE_MS}ms var(--ease)` } : {};

  return (
    <div ref={overlay} className="overlay flex items-end justify-center sm:items-start sm:px-4 sm:pt-[11vh]" style={fade} onPointerDown={(e) => e.target === e.currentTarget && closePalette()}>
      <div className="w-full sm:max-w-[640px]" style={{ transform: kb.lift ? `translateY(${-kb.lift}px)` : undefined }} onPointerDown={(e) => e.target === e.currentTarget && closePalette()}>
        <div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label="Befehle und Suche"
          tabIndex={-1}
          className="glass flex flex-col overflow-hidden rounded-t-[var(--r-4)] outline-none sm:rounded-[var(--r-4)]"
          style={{
            maxHeight: `min(${Math.round(kb.h) - 24}px, 34rem)`,
            boxShadow: '0 0 0 1px var(--glass-edge), inset 0 1px 0 var(--glass-hi), var(--e3)',
            animation: closing ? `pop-out ${CLOSE_MS}ms var(--ease) both` : 'sheet-in var(--dur-3) var(--spring-soft) both',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
          onKeyDown={onKey}
        >
          <div className="flex items-center gap-3 px-4 py-3 sm:px-5" style={{ borderBottom: '1px solid var(--line)' }}>
            <span className="shrink-0 text-ink-3">
              <Icon name="search" size={22} />
            </span>
            <input
              ref={input}
              id="befehl-suche"
              name="befehl"
              type="text"
              inputMode="search"
              enterKeyHint="go"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={visible[active] ? `befehl-${visible[active].id}` : undefined}
              aria-label="Befehl oder Seite suchen"
              placeholder="Befehl oder Seite suchen …"
              className="min-h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[1.125rem] font-medium outline-none placeholder:font-normal placeholder:text-ink-3"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKey}
            />
            <button type="button" className="icon-btn icon-btn-sm" style={{ width: 44, height: 44 }} aria-label="Befehle schließen" onClick={() => closePalette()}>
              <span className="hidden text-xs font-semibold text-ink-2 sm:inline">Esc</span>
              <span className="sm:hidden">
                <Icon name="x" size={18} />
              </span>
            </button>
          </div>

          <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-2" style={{ overscrollBehavior: 'contain' }}>
            <div id={listId} role="listbox" aria-label="Befehle" hidden={visible.length === 0}>
              {groups.map((g, gi) => (
                <div key={g.name} role="group" aria-labelledby={`befehl-gruppe-${gi}`}>
                  <div id={`befehl-gruppe-${gi}`} role="presentation" className="px-3 pb-1 pt-3 text-xs font-semibold text-ink-3">
                    {g.name}
                  </div>
                  {g.items.map(({ c, i }) => {
                    const isActive = i === active;
                    return (
                      <div key={c.id} id={`befehl-${c.id}`} role="option" aria-selected={isActive} data-active={isActive} className="opt" style={{ '--i': Math.min(i, 12), minHeight: 52 } as CSSProperties} onPointerMove={() => !isActive && setActive(i)} onClick={() => run(c)}>
                        {c.icon}
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 font-semibold leading-snug">{c.title}</span>
                          {c.sub && <span className="block truncate text-sm font-normal leading-snug text-ink-2">{c.sub}</span>}
                        </span>
                        {c.current && (
                          <span className="chip chip-src shrink-0">
                            <Icon name="check" size={12} strokeWidth={3} />
                            aktiv
                          </span>
                        )}
                        <span className="kbd hidden shrink-0 sm:inline-flex" aria-hidden="true" style={{ opacity: isActive ? 1 : 0 }}>
                          ↵
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            {visible.length === 0 && (
              <div className="px-3 py-8 text-center">
                <p className="font-semibold">Nichts gefunden für „{query.trim()}“.</p>
                <p className="mt-1 text-sm text-ink-2">Suche zum Beispiel nach „Plan“, „Volleyball“, „PDF“, „Beispiel“ oder „dunkel“.</p>
              </div>
            )}
          </div>
          <p className="sr-only" role="status">
            {said}
          </p>

          <div className="hidden items-center gap-x-5 gap-y-1 px-5 py-2.5 text-xs text-ink-2 sm:flex" style={{ borderTop: '1px solid var(--line)' }} aria-hidden="true">
            <span className="flex items-center gap-1.5">
              <span className="kbd">↑</span>
              <span className="kbd">↓</span>
              wählen
            </span>
            <span className="flex items-center gap-1.5">
              <span className="kbd">↵</span>
              ausführen
            </span>
            <span className="flex items-center gap-1.5">
              <span className="kbd">Esc</span>
              schließen
            </span>
            <span className="num ml-auto">
              {visible.length} {visible.length === 1 ? 'Befehl' : 'Befehle'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CommandPalette() {
  const open = usePaletteOpen();
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const wasOpen = useRef(open);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePalette();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setClosing(true);
    const id = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [open]);

  if (!mounted || typeof document === 'undefined') return null;
  return createPortal(<PaletteDialog closing={closing} />, document.body);
}

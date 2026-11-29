/**
 * Turnierverlauf und Abschlussprotokoll: Platzierungen, Tabellen, alle Ergebnisse, Auszeichnungen,
 * Fair-Play-Wertung, Hinweise der Turnierleitung. Solange Spiele offen sind, heißt das Dokument
 * „Turnierverlauf – Zwischenstand“ und kommt ohne Unterschriften aus; sind alle gewertet, wird es
 * zum Abschlussprotokoll mit besonderen Vorkommnissen und Unterschriften.
 */
import { hasKeeper, tallyVotes } from '../../live/inbox';
import { pairing, resultState, resultText } from '../../engine/plan';
import { fairTableFor, fairest, fmtAvg } from '../../engine/fairness';
import { fmtDate, fmtTime } from '../../engine/time';
import { shortTeam } from '../../engine/view';
import type { AppState, Award, Vote } from '../../engine/types';
import type { TourModel } from '../model';
import { C, Sheet } from '../sheet';
import { winAnsi } from '../winansi';
import { drawLogo, drawNotes, footOf, programOf, mark, notesFor, runTitle, sideNames, toursFor } from './common';
import type { Doc, DocInput } from './common';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Alle Spiele aller enthaltenen Turniere gewertet: Abschlussprotokoll, sonst Turnierverlauf. */
export function reportIsFinal(doc: Pick<Doc, 'prep' | 'opts'>): boolean {
  const tours = toursFor(doc as Doc);
  return tours.length > 0 && tours.every((tm) => tm.res.total > 0 && tm.res.played === tm.res.total);
}

function head(doc: Doc, sh: Sheet, final: boolean): void {
  const v = doc.input.venue;
  const top = sh.y;
  sh.rect(sh.left, top, sh.width, 5, { fill: C.petrol });
  sh.rect(sh.left, top, 54, 5, { fill: C.yellow });
  // Logo des Veranstalters rechts oben; die Angaben rücken davor
  const lw = drawLogo(sh, doc.orgLogo, sh.right, top - 10, 130, 40);
  const rx = sh.right - (lw ? lw + 12 : 0);
  sh.text(programOf(doc), rx, top - 16, { size: 7.5, color: C.muted, align: 'r' });
  const now = new Date();
  sh.text(`Erstellt am ${pad2(now.getDate())}.${pad2(now.getMonth() + 1)}.${now.getFullYear()}, ${pad2(now.getHours())}:${pad2(now.getMinutes())} Uhr`, rx, top - 26, { size: 7.5, color: C.muted, align: 'r' });
  sh.text(final ? 'Abschlussprotokoll' : 'Turnierverlauf – Zwischenstand', sh.left, top - 17, { size: 9, bold: true, color: final ? C.petrol : C.hotInk });
  sh.text(v.title || 'Turnier', sh.left, top - 38, { size: 20, bold: true, maxW: sh.width - (lw ? lw + 12 : 0), minSize: 11 });
  const info = [fmtDate(v.date), v.hall, v.organizer && v.organizer.trim() ? `Ausrichter: ${v.organizer}` : ''].filter(Boolean).join('  ·  ');
  sh.text(info, sh.left, top - 52, { size: 9, color: C.muted, maxW: sh.width });
  sh.y = top - 64;
}

function overview(sh: Sheet, tours: TourModel[]): void {
  sh.heading('Übersicht', 20 + tours.length * 16);
  const cols = [sh.left + 14, sh.left + sh.width * 0.42, sh.left + sh.width * 0.56, sh.left + sh.width * 0.72];
  const base = sh.y - 8;
  ['Turnier', 'Mannschaften', 'Spiele gewertet', 'Sieger'].forEach((l, i) => sh.text(l, cols[i], base, { size: 7, bold: true, color: C.petrol }));
  sh.y -= 13;
  sh.hline(sh.left, sh.right, sh.y, C.line, 0.6);
  tours.forEach((tm) => {
    const b = sh.y - 11;
    mark(sh, tm.ti, sh.left, sh.y - 3.5, 8);
    sh.text(tm.tp.label, cols[0], b, { size: 8.5, bold: true, maxW: cols[1] - cols[0] - 6 });
    sh.text(String(tm.core.tn.length), cols[1], b, { size: 8.5 });
    sh.text(`${tm.res.played} von ${tm.res.total}`, cols[2], b, { size: 8.5 });
    const first = tm.res.places.find((p) => p.p === 1);
    const done = tm.res.played === tm.res.total && tm.res.total > 0;
    sh.text(done && first && first.t >= 0 ? tm.core.tn[first.t] : 'steht noch nicht fest', cols[3], b, { size: 8.5, bold: done, color: done ? C.ink : C.muted, maxW: sh.right - cols[3] });
    sh.y -= 16;
    sh.hline(sh.left, sh.right, sh.y, C.hair, 0.5);
  });
  sh.y -= 10;
}

function places(sh: Sheet, tm: TourModel): void {
  const list = tm.res.places;
  if (list.length === 0) return;
  const cols = list.length > 4 ? 2 : 1;
  const per = Math.ceil(list.length / cols);
  const rowH = 15;
  sh.ensure(16 + per * rowH + 8);
  sh.subheading('Endplatzierung', 0);
  const cw = sh.width / 2;
  const top0 = sh.y;
  list.forEach((p, i) => {
    const c = Math.floor(i / per);
    const r = i % per;
    const x = sh.left + c * cw;
    const base = top0 - r * rowH - 10.5;
    sh.text(`${p.p}.`, x + 20, base, { size: 9.5, bold: true, color: C.petrol, align: 'r' });
    if (p.t >= 0) sh.text(tm.core.tn[p.t], x + 28, base, { size: 9.5, bold: p.p <= 3, maxW: cw - 40 });
    else sh.text('steht noch nicht fest', x + 28, base, { size: 8.5, color: C.muted });
    sh.hline(x + 26, x + cw - 12, top0 - (r + 1) * rowH + 1, C.hair, 0.5);
  });
  sh.y = top0 - per * rowH - 8;
}

function table(sh: Sheet, tm: TourModel, g: number): void {
  const sport = tm.tp.rules.sport;
  const teams = tm.core.groups[g];
  const defs: { key: string; label: string; w: number }[] = [
    { key: 'rk', label: 'Pl.', w: 26 },
    { key: 'nm', label: 'Mannschaft', w: 0 },
    { key: 'sp', label: sport.scoring === 'agg' ? 'Beg.' : 'Sp', w: 26 },
    { key: 'w', label: 'S', w: 22 },
  ];
  if (tm.tp.rules.params.allowDraw) defs.push({ key: 'd', label: 'U', w: 22 });
  defs.push({ key: 'l', label: 'N', w: 22 });
  sport.levels.forEach((lv, k) => {
    defs.push({ key: `v${k}`, label: lv.name, w: Math.max(42, sh.widthOf(lv.name, 7, true) + 6) }, { key: `d${k}`, label: 'Diff.', w: 30 });
  });
  defs.push({ key: 'pts', label: 'Punkte', w: 40 });
  const fixed = defs.reduce((s, d) => s + d.w, 0);
  const rowH = 14;
  sh.ensure(14 + 13 + teams.length * rowH + 10);
  const tName = tm.res.done[g] ? 'Abschlusstabelle' : 'Tabelle';
  sh.subheading(tm.core.groups.length > 1 ? `${tName} ${tm.core.gn[g]}` : tName, 0, tm.res.done[g] ? undefined : 'Zwischenstand, noch nicht alle Spiele gewertet');
  let x = sh.left;
  const cols = defs.map((d) => {
    const w = d.key === 'nm' ? sh.width - fixed : d.w;
    const c = { ...d, x, w };
    x += w;
    return c;
  });
  sh.rect(sh.left, sh.y, sh.width, 13, { fill: C.shade });
  cols.forEach((c) => {
    if (c.key === 'nm') sh.text(c.label, c.x + 3, sh.y - 9, { size: 7, bold: true, color: C.petrol });
    else sh.text(c.label, c.x, sh.y - 9, { size: 7, bold: true, color: C.petrol, align: 'c', maxW: c.w });
  });
  sh.y -= 13;
  teams.forEach((_, i) => {
    const base = sh.y - rowH / 2 - 3;
    cols.forEach((c) => {
      const value = tm.cells[`t${tm.ti}_g${g}r${i}_${c.key}`] ?? '';
      if (!value) return;
      if (c.key === 'nm') sh.text(value, c.x + 3, base, { size: 8.5, maxW: c.w - 6 });
      else sh.text(value, c.x, base, { size: 8.5, bold: c.key === 'pts' || c.key === 'rk', align: 'c', maxW: c.w });
    });
    sh.y -= rowH;
    sh.hline(sh.left, sh.right, sh.y, C.hair, 0.5);
  });
  sh.y -= 9;
}

function results(doc: Doc, sh: Sheet, tm: TourModel): void {
  const rows = tm.rows;
  if (rows.length === 0) return;
  sh.subheading('Ergebnisse', 30);
  const rowH = 12;
  const gap = 16;
  const cw = (sh.width - gap) / 2;
  let i = 0;
  while (i < rows.length) {
    const room = Math.max(1, Math.floor((sh.y - sh.bottom) / rowH));
    const left = rows.length - i;
    const per = Math.min(room, Math.ceil(left / 2));
    const top = sh.y;
    for (let c = 0; c < 2; c++) {
      for (let r = 0; r < per && i < rows.length; r++, i++) {
        const row = rows[i];
        const x = sh.left + c * (cw + gap);
        const base = top - r * rowH - 8.5;
        const [a, b] = sideNames(tm, row);
        const text = resultText(row.tp, row.m, doc.input.results[row.m.id]);
        sh.text(String(row.nr), x + 14, base, { size: 7, color: C.muted, align: 'r' });
        sh.text(row.item ? fmtTime(row.item.start) : '', x + 18, base, { size: 7, color: C.muted });
        const resW = Math.min(cw * 0.42, Math.max(34, sh.widthOf(text || 'offen', 8, true) + 4));
        const pairW = cw - 44 - resW - 4;
        const names = `${shortTeam(a.name)} – ${shortTeam(b.name)}`;
        sh.text(names, x + 44, base, { size: 8, maxW: pairW, color: a.open || b.open ? C.muted : C.ink });
        sh.text(text || 'offen', x + cw - resW, base, { size: 8, bold: !!text, color: text ? C.ink : C.muted, align: 'r', maxW: resW, minSize: 5.5 });
        sh.hline(x, x + cw, top - (r + 1) * rowH, C.hair, 0.4);
      }
    }
    sh.y = top - per * rowH;
    if (i < rows.length) sh.newPage();
  }
  sh.y -= 9;
}

/** Eine eingetragene Auszeichnung zählt, sobald Mannschaft, Nummer oder Name dasteht. */
const filled = (a: Award | undefined): a is Award => !!a && (a.team !== null || a.no !== null || a.name.trim() !== '');

function awardLine(sh: Sheet, title: string, votes: Vote[] | undefined, tm: TourModel, cat: Vote['cat'], manual: Award | undefined): void {
  const tally = tallyVotes(votes, tm.tp.cfg.id, cat);
  const total = tally.reduce((s, t) => s + t.count, 0);
  sh.ensure(34);
  sh.text(title, sh.left, sh.y - 9, { size: 8.5, bold: true });
  const x = sh.left + 170;

  // von der Turnierleitung eingetragen: hat Vorrang vor der Abstimmung
  if (filled(manual)) {
    const team = manual.team !== null ? (tm.core.tn[manual.team] ?? `Team ${manual.team + 1}`) : '';
    const name = winAnsi(manual.name.trim());
    const main = [name, team].filter(Boolean).join(', ') + (manual.no !== null ? `${name || team ? ', ' : ''}Nr. ${manual.no}` : '');
    sh.text(main, x, sh.y - 9, { size: 9, bold: true, maxW: sh.right - x - 90 });
    sh.text('eingetragen', sh.right, sh.y - 9, { size: 8, color: C.muted, align: 'r' });
    sh.y -= 13;
    if (total > 0) {
      const top = tally[0];
      const topName = tm.core.tn[top.team] ?? `Team ${top.team + 1}`;
      sh.text(`Abstimmung: ${total} ${total === 1 ? 'Stimme' : 'Stimmen'}, vorn ${topName}, Nr. ${top.no} (${top.count})`, x, sh.y - 7, { size: 7, color: C.muted, maxW: sh.right - x });
      sh.y -= 10;
    }
    sh.y -= 4;
    return;
  }

  if (tally.length === 0) {
    // weder eingetragen noch abgestimmt: Platz zum Ausfüllen von Hand
    sh.text('Mannschaft', x, sh.y - 9, { size: 7.5, color: C.muted });
    sh.hline(x + 44, sh.right - 70, sh.y - 11, C.ink, 0.6);
    sh.text('Nr.', sh.right - 62, sh.y - 9, { size: 7.5, color: C.muted });
    sh.hline(sh.right - 46, sh.right, sh.y - 11, C.ink, 0.6);
    sh.text('Name', x, sh.y - 25, { size: 7.5, color: C.muted });
    sh.hline(x + 44, sh.right, sh.y - 27, C.ink, 0.6);
    sh.y -= 34;
    return;
  }
  const best = tally.filter((t) => t.count === tally[0].count);
  best.forEach((t, i) => {
    const name = tm.core.tn[t.team] ?? `Team ${t.team + 1}`;
    sh.text(`${name}, Nr. ${t.no}`, x, sh.y - 9 - i * 12, { size: 9, bold: true, maxW: sh.right - x - 110 });
    sh.text(`${t.count} von ${total} ${total === 1 ? 'Stimme' : 'Stimmen'}`, sh.right, sh.y - 9 - i * 12, { size: 8, color: C.muted, align: 'r' });
  });
  sh.y -= best.length * 12 + 2;
  if (best.length > 1) {
    sh.text('Gleichstand: Die Turnierleitung entscheidet.', x, sh.y - 7, { size: 7, color: C.muted });
    sh.y -= 10;
  }
  sh.y -= 4;
}

const fairnessOf = (doc: Doc): AppState['fairness'] => (doc.input as DocInput).fairness;

/**
 * Fair-Play-Wertung: fairste Mannschaft und Tabelle der bewerteten Mannschaften; ohne Bewertung eine Schreiblinie.
 * Zuerst zählt die Wahl der Schiedsrichter (Fair-Play-Mannschaft eines Spiels), dann der Notendurchschnitt.
 */
function fairPlay(doc: Doc, sh: Sheet, tm: TourModel): void {
  const fairness = fairnessOf(doc);
  const picks = doc.input.fairPick;
  const rows = fairTableFor(tm.tp, fairness, tm.res, picks);
  const rated = rows.filter((r) => r.rank !== null);
  const anyPick = rated.some((r) => r.picks > 0);
  // vorläufig, solange nicht alle Spiele gewertet sind oder gewertete Spiele ohne beide Noten bleiben
  const played = tm.tp.structure.matches.filter((m) => resultState(tm.tp, m, doc.input.results[m.id]) === 'valid');
  const noted = played.filter((m) => {
    const n = fairness?.[m.id];
    const p = pairing(tm.tp, m, tm.res);
    return !!n && p.ai >= 0 && p.bi >= 0 && typeof n[0] === 'number' && typeof n[1] === 'number';
  });
  const provisional = rated.length > 0 && (played.length < tm.res.total || noted.length < played.length);

  sh.ensure(40);
  const how = anyPick ? 'Wahl der Schiedsrichter, dann Notendurchschnitt (1 sehr fair bis 5 unfair)' : 'Noten 1 (sehr fair) bis 5 (unfair), Durchschnitt je Mannschaft';
  sh.subheading('Fair-Play-Wertung', 30, rated.length ? `${how}${provisional ? ' – vorläufig, noch nicht alle Spiele bewertet' : ''}` : undefined);
  const x = sh.left + 170;
  sh.text('Fairste Mannschaft', sh.left, sh.y - 9, { size: 8.5, bold: true });
  if (!rated.length) {
    sh.hline(x, sh.right, sh.y - 11, C.ink, 0.6);
    sh.y -= 20;
    return;
  }
  const best = fairest(rows);
  best.forEach((r, i) => {
    const name = tm.core.tn[r.team] ?? `Team ${r.team + 1}`;
    sh.text(name, x, sh.y - 9 - i * 12, { size: 9, bold: true, maxW: sh.right - x - 130 });
    const why = [r.picks ? `${r.picks}× gewählt` : '', r.avg !== null ? `Ø ${fmtAvg(r.avg)} aus ${r.rated} ${r.rated === 1 ? 'Spiel' : 'Spielen'}` : ''].filter(Boolean).join(', ');
    sh.text(why, sh.right, sh.y - 9 - i * 12, { size: 8, color: C.muted, align: 'r' });
  });
  sh.y -= best.length * 12 + 2;
  if (best.length > 1) {
    sh.text('Gleichstand: Die Turnierleitung entscheidet.', x, sh.y - 7, { size: 7, color: C.muted });
    sh.y -= 10;
  }
  // kompakte Tabelle: Platz, Mannschaft, Spiele, Ø
  const rowH = 11;
  sh.ensure(rated.length * rowH + 16);
  const top = sh.y - 4;
  sh.text('Pl.', x, top - 8, { size: 7, color: C.muted });
  sh.text('Mannschaft', x + 22, top - 8, { size: 7, color: C.muted });
  if (anyPick) sh.text('gewählt', sh.right - 92, top - 8, { size: 7, color: C.muted, align: 'r' });
  sh.text('Spiele', sh.right - 50, top - 8, { size: 7, color: C.muted, align: 'r' });
  sh.text('Ø', sh.right, top - 8, { size: 7, color: C.muted, align: 'r' });
  sh.hline(x, sh.right, top - 11, C.line, 0.5);
  rated.forEach((r, i) => {
    const base = top - 11 - (i + 1) * rowH + 3;
    sh.text(`${r.rank}.`, x, base, { size: 8, bold: r.rank === 1 });
    sh.text(tm.core.tn[r.team] ?? `Team ${r.team + 1}`, x + 22, base, { size: 8, bold: r.rank === 1, maxW: sh.right - x - 22 - (anyPick ? 122 : 80) });
    if (anyPick) sh.text(r.picks ? `${r.picks}×` : '–', sh.right - 92, base, { size: 8, bold: r.rank === 1 && r.picks > 0, align: 'r' });
    sh.text(String(r.rated), sh.right - 50, base, { size: 8, align: 'r' });
    sh.text(fmtAvg(r.avg), sh.right, base, { size: 8, bold: r.rank === 1, align: 'r' });
  });
  sh.y = top - 11 - rated.length * rowH - 8;
}

function tournament(doc: Doc, sh: Sheet, tm: TourModel): void {
  const complete = tm.res.total > 0 && tm.res.played === tm.res.total;
  sh.section = winAnsi(tm.tp.label);
  sh.heading(`Turnier ${tm.ti + 1}: ${winAnsi(tm.tp.label)}`, 90);
  const status = complete
    ? `Alle ${tm.res.total} Spiele gewertet.`
    : tm.res.played === 0
      ? `Noch kein Spiel gewertet (0 von ${tm.res.total}). Platzierungen und Tabellen stehen erst mit den Ergebnissen fest.`
      : `Noch nicht alle Spiele gewertet (${tm.res.played} von ${tm.res.total}). Offene Plätze bleiben leer; Tabellen zeigen den Zwischenstand.`;
  if (!complete) sh.rect(sh.left, sh.y + 2, sh.width, 16, { fill: C.input });
  sh.text(status, sh.left + (complete ? 0 : 5), sh.y - 9, { size: 8.5, bold: !complete, color: complete ? C.muted : C.ink, maxW: sh.width - 10 });
  sh.y -= 22;

  places(sh, tm);
  if (tm.res.played > 0) tm.core.groups.forEach((_, g) => table(sh, tm, g));
  results(doc, sh, tm);

  sh.ensure(60);
  const awards = doc.input.awards?.[tm.tp.cfg.id] ?? {};
  const keeper = hasKeeper(tm.tp.cfg.sport);
  const votedIn = (cat: Vote['cat']) => (doc.input.votes ?? []).some((v) => v.tId === tm.tp.cfg.id && v.cat === cat);
  const cats: Vote['cat'][] = keeper ? ['player', 'keeper'] : ['player'];
  const manual = cats.some((c) => filled(awards[c]));
  // Abstimmung zählt nur dort, wo nichts eingetragen ist
  const voted = cats.some((c) => !filled(awards[c]) && votedIn(c));
  const note = manual && voted ? 'eingetragen und nach der Abstimmung per QR-Code' : manual ? 'eingetragen von der Turnierleitung' : voted ? 'nach der Abstimmung per QR-Code' : undefined;
  sh.subheading('Auszeichnungen', 30, note);
  awardLine(sh, 'Beste Spielerin / bester Spieler', doc.input.votes, tm, 'player', awards.player);
  if (keeper) awardLine(sh, 'Beste Torhüterin / bester Torwart', doc.input.votes, tm, 'keeper', awards.keeper);
  fairPlay(doc, sh, tm);
  sh.y -= 10;
}

function closing(sh: Sheet): void {
  sh.section = 'Vorkommnisse und Unterschriften';
  sh.heading('Besondere Vorkommnisse', 5 * 20 + 90);
  sh.text('Verletzungen, Proteste, Platzverweise, Abweichungen vom Plan', sh.left, sh.y - 7, { size: 7.5, color: C.muted });
  sh.y -= 10;
  for (let i = 0; i < 5; i++) {
    sh.y -= 20;
    sh.hline(sh.left, sh.right, sh.y, C.ink, 0.5);
  }
  sh.y -= 46;
  const w = (sh.width - 24) / 2;
  ['Turnierleitung', 'Schiedsgericht'].forEach((label, i) => {
    const x = sh.left + i * (w + 24);
    sh.hline(x, x + w, sh.y, C.ink, 0.7);
    sh.text(`Ort, Datum, Unterschrift ${label}`, x, sh.y - 9, { size: 7.5, color: C.muted });
  });
  sh.y -= 20;
}

export function drawReport(doc: Doc): void {
  const sh = new Sheet(doc.pdf, doc.regular, doc.bold, false);
  const tours = toursFor(doc);
  const final = reportIsFinal(doc);
  const name = final ? 'Abschlussprotokoll' : 'Turnierverlauf';
  sh.section = name;
  sh.newPage();
  head(doc, sh, final);
  // Hinweise der Turnierleitung: im Verlauf vollständig, damit nichts verloren geht
  const notes = notesFor(doc);
  if (notes.length) {
    const h = drawNotes(sh, notes, sh.left, sh.y, sh.width, 8, 8.5);
    sh.y -= h + 12;
  }
  if (tours.length === 0) {
    sh.text('Es ist noch kein Turnier angelegt.', sh.left, sh.y - 14, { size: 10, color: C.muted });
  } else {
    if (tours.length > 1) overview(sh, tours);
    tours.forEach((tm) => tournament(doc, sh, tm));
  }
  if (final) closing(sh);
  sh.finish(`${runTitle(doc.input.venue)}, ${name}`, footOf(doc));
}

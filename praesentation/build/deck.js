// Vorstellung „Spielstand – Der Turnierplaner“ auf der Master-Vorlage (Stand: sechs Schritte)
const pptxgen = require('pptxgenjs');
const path = require('path');
const { K, THEME, defineLayouts } = require('./brand');
const { fitImage, card } = require('./helpers');
const { applyTheme } = require(process.env.SKILL + '/scripts/apply_theme.js');

const shot = (f) => path.join(__dirname, 'shots', f);
const doc = (f) => path.join(__dirname, 'docs', f);
const B = (text, lvl) => ({ text, options: { bullet: true, breakLine: true, ...(lvl ? { indentLevel: lvl } : {}) } });
const list = (...items) => { const a = items.map((t) => (typeof t === 'string' ? B(t) : t)); delete a[a.length - 1].options.breakLine; return a; };

function caption(s, text, x, y, w, o = {}) {
  s.addText(text, { x, y, w, h: o.h || 0.5, fontSize: o.size || 13, color: o.color || K.SCHIEFER, align: o.align || 'center', valign: 'top', margin: 0, isTextBox: true, bold: !!o.bold });
}

/** Nummer im Quadrat (wie die Kennzeichnung der Schritte) */
function badge(s, x, y, n, fill) {
  s.addShape('roundRect', { x, y, w: 0.5, h: 0.5, rectRadius: 0.08, fill: { color: fill }, line: { color: fill }, objectName: 'Marke ' + n });
  s.addText(String(n), { x, y, w: 0.5, h: 0.5, fontFace: 'Big Shoulders Display', fontSize: 20, bold: true, color: K.NACHT, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
}

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = 'Spielstand – Der Turnierplaner: Vorstellung';
  pres.author = 'Spielstand – Der Turnierplaner';
  pres.company = 'Spielstand';
  defineLayouts(pres);
  let s;

  // ---------- Einstieg ----------
  pres.addSection({ title: 'Einstieg' });
  const E = 'Einstieg';

  s = pres.addSlide({ masterName: 'Titel dunkel', sectionTitle: E });
  s.addText('SPIELSTAND – DER TURNIERPLANER', { placeholder: 'kicker' });
  s.addText([{ text: 'Der ganze Turniertag.', options: { breakLine: true } }, { text: 'Ein Plan.' }], { placeholder: 'title' });
  s.addText('Vorstellung der Idee · [Anlass, Datum]', { placeholder: 'sub' });
  s.addNotes('Begrüßung. Worum es geht: Spielstand ist ein Turnierplaner im Browser. Er plant einen Turniertag, in der Halle oder draußen, begleitet ihn live und liefert am Ende Protokoll und Urkunden. In den nächsten Minuten: das Problem, die Idee, ein Gang durch die sechs Schritte des Planers, der Turniertag selbst, Datenschutz und Technik, und was als Nächstes kommt.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: E });
  s.addText('DAS PROBLEM', { placeholder: 'kicker' });
  s.addText('Am Turniertag wird es eng', { placeholder: 'title' });
  [
    ['Plan auf Papier', 'Zeiten, Felder und Pausen werden von Hand verteilt. Verschiebt sich ein Spiel, zieht das viele Änderungen nach sich.'],
    ['Tabellen von Hand', 'Punkte, Tordifferenz, direkter Vergleich: Die Wertung wird unter Zeitdruck nachgerechnet.'],
    ['Alle fragen nach', 'Mannschaften, Eltern und Publikum wollen wissen, wann und wo gespielt wird und wie es steht.'],
    ['Viel Papier', 'Spielplan, Karten, Schilder, Protokoll und Urkunden entstehen einzeln und passen nicht immer zusammen.'],
  ].forEach(([h, t], i) => card(s, 0.6 + i * 3.1, 2.05, 2.86, 4.3, h, t, { badge: String(i + 1), size: 17 }));
  s.addNotes('Wer schon einmal ein Turnier ausgerichtet hat, kennt das: Der Plan steht auf Papier oder in einer Tabelle. Läuft ein Spiel länger, verschiebt sich alles. Die Tabellen rechnet jemand am Kampfrichtertisch nach, oft mit direktem Vergleich und Sonderregeln. Ständig kommt jemand und fragt, wann die eigene Mannschaft dran ist. Und für Karten, Schilder, Protokoll und Urkunden baut man jedes Mal neue Vorlagen.');

  s = pres.addSlide({ masterName: 'Zitat', sectionTitle: E });
  s.addText('Spielstand plant, leitet und dokumentiert einen ganzen Turniertag – vom Spielplan über den Live-Stand bis zur Urkunde.', { placeholder: 'quote' });
  s.addText('Die Idee in einem Satz', { placeholder: 'author' });
  s.addNotes('Das ist der Kern. Ein Werkzeug statt vieler Zettel und Tabellen. Was vorher geplant wird, ist am Turniertag die Grundlage für die Live-Anzeige, und danach für Protokoll und Urkunden. Alles hängt an denselben Daten.');

  s = pres.addSlide({ masterName: 'Kennwert', sectionTitle: E });
  s.addText('EIN TAG, EIN SPIELORT', { placeholder: 'kicker' });
  s.addText('4 · 8 · 12', { placeholder: 'number' });
  s.addText('Turniere · Felder · Mannschaften je Turnier', { placeholder: 'label' });
  s.addText('Bis zu vier Turniere teilen sich bis zu acht Felder, in der Halle oder draußen. Die App verzahnt die Spiele, damit kein Feld leer steht und keine Mannschaft zweimal zugleich spielt.', { placeholder: 'body' });
  s.addNotes('Diese drei Zahlen sind die Grenzen der App, keine Nutzungszahlen. Ein bis vier Turniere an einem Tag, zum Beispiel Jungen und Mädchen oder zwei Altersklassen. Bis zu acht Felder: Hallendrittel, Rasenplätze oder Beachfelder. Je Turnier zwei bis zwölf Mannschaften.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: E });
  s.addText('FÜR WEN', { placeholder: 'kicker' });
  s.addText('Für alle, die ein Turnier ausrichten', { placeholder: 'title' });
  [
    ['Vereine', 'Hallencups, Sportfeste, Jugendturniere. Regeln je Sportart frei einstellbar, drinnen wie draußen.'],
    ['Schulen', 'Schulturniere und Wettbewerbe. Als Vorlage dabei: „Jugend trainiert für Olympia & Paralympics“, Brandenburg 2026/27.'],
    ['Betrieb und Freizeit', 'Betriebssport, Freizeitligen, Turniere unter Freunden. Ohne Anmeldung, direkt im Browser.'],
  ].forEach(([h, t], i) => card(s, 0.6 + i * 4.13, 2.05, 3.85, 2.75, h, t, { badge: String(i + 1), size: 15 }));
  s.addShape('roundRect', { x: 0.6, y: 5.1, w: 12.1, h: 1.25, rectRadius: 0.1, fill: { color: K.NACHT }, line: { color: K.NACHT }, objectName: 'Rollen' });
  s.addText([
    { text: 'Rollen am Turniertag', options: { bold: true, color: K.TQ, fontSize: 15, breakLine: true } },
    { text: 'Turnierleitung am Laptop · Helfer am Feld · Schiedsrichter · Mannschaften bei der Auslosung · Publikum am Handy und am Beamer', options: { color: K.WEISS, fontSize: 16 } },
  ], { x: 0.9, y: 5.22, w: 11.5, h: 1.0, margin: 0, valign: 'middle', isTextBox: true });
  s.addNotes('Drei Gruppen. Vereine richten Hallencups, Sportfeste und Jugendturniere aus, drinnen wie draußen. Schulen haben Schulturniere; für „Jugend trainiert für Olympia & Paralympics“ in Brandenburg liegt eine Vorlage mit den Werten der Schulsportbroschüre 2026/27 bei. Und alle anderen: Betriebssport, Freizeit. Unten die Rollen, die die App am Tag bedient: Turnierleitung, Helfer, Schiedsrichter, Mannschaften bei der Auslosung und das Publikum.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: E });
  s.addText('DER ABLAUF', { placeholder: 'kicker' });
  s.addText('Sechs Schritte vom Plan bis zur Urkunde', { placeholder: 'title' });
  const STEPS = [
    ['Spielort und Tag', 'Ort, Datum, Zeitrahmen und Felder, drinnen oder draußen.', 'Vorher'],
    ['Sportarten und Mannschaften', 'Regeln und Mannschaften, auf Wunsch per Handy gelost.', 'Vorher'],
    ['Planung und Prüfung', 'Spiele auf die Felder verteilt, der Smart-Check prüft den Plan.', 'Vorher'],
    ['Vorschau und Druck', 'Spielplan, Klemmbrett, Karten, Feld- und Kabinenschilder.', 'Vorher'],
    ['Turnierverlauf', 'Live schalten, Ergebnisse, Tabellen, Zeitplan und Hinweise.', 'Am Tag'],
    ['Urkunden', 'Für jede Platzierung, die Besten und die Fair-Play-Mannschaft.', 'Danach'],
  ];
  STEPS.forEach(([h, t, phase], i) => {
    const x = 0.6 + (i % 3) * 4.13;
    const y = 2.0 + Math.floor(i / 3) * 2.2;
    const fill = phase === 'Vorher' ? K.TQ : phase === 'Am Tag' ? K.OR : K.NEBEL;
    s.addShape('roundRect', { x, y, w: 3.85, h: 1.95, rectRadius: 0.1, fill: { color: K.KREIDE }, line: { color: K.KREIDE }, objectName: 'Schritt ' + (i + 1) });
    badge(s, x + 0.25, y + 0.25, i + 1, fill);
    s.addText(phase.toUpperCase(), { x: x + 2.35, y: y + 0.3, w: 1.25, h: 0.4, fontSize: 11, bold: true, charSpacing: 2, color: phase === 'Am Tag' ? K.ORT : K.SCHIEFER, align: 'right', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: x + 0.25, y: y + 0.85, w: 3.35, h: 0.42, fontFace: 'Big Shoulders Display', fontSize: 22, bold: true, color: K.NACHT, valign: 'top', margin: 0, isTextBox: true, fit: 'shrink' });
    s.addText(t, { x: x + 0.25, y: y + 1.27, w: 3.35, h: 0.6, fontSize: 14, color: K.SCHIEFER, valign: 'top', margin: 0, isTextBox: true });
  });
  s.addNotes('So ist der Planer aufgebaut: sechs Schritte. Die ersten vier liegen vor dem Turnier: Spielort und Tag, Sportarten und Mannschaften, Planung mit Prüfung, und die Unterlagen zum Drucken. Schritt fünf ist der Turniertag selbst: live schalten, Ergebnisse, Tabellen, und wenn sich etwas ändert, Zeitplan und Hinweise. Schritt sechs schließt ab: Urkunden für alle Platzierungen, die Besten und die Fair-Play-Mannschaft. Die nächsten Folien gehen diese Schritte durch.');

  // ---------- Vorher ----------
  pres.addSection({ title: 'Vorher: planen' });
  const V = 'Vorher: planen';
  s = pres.addSlide({ masterName: 'Kapitel', sectionTitle: V });
  s.addText('01', { placeholder: 'chapterNo' });
  s.addText('Vorher: planen', { placeholder: 'title' });
  s.addText('Spielort, Regeln, Mannschaften, Plan und Papier', { placeholder: 'sub' });
  s.addNotes('Erster Teil: die Planung vor dem Turniertag, Schritte eins bis vier.');

  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: V });
  s.addText('SCHRITT 1', { placeholder: 'kicker' });
  s.addText('Spielort und Tag', { placeholder: 'title' });
  s.addText(list(
    'Titel, Datum, Spielort und Zeitrahmen',
    'Bis zu acht Felder, maßstäblich von oben gezeichnet',
    'Drinnen wie draußen: Hallendrittel, Rasenplatz, Beachfeld',
    'Logo des Veranstalters für alle Ausdrucke',
  ), { placeholder: 'body' });
  await fitImage(s, shot('schritt1.png'), { x: 6.75, y: 0.75, w: 5.98, h: 6.0 }, { frame: true, alt: 'Bildschirmfoto: Schritt 1 Spielort und Tag mit zwei Feldern von oben und den Angaben zur Veranstaltung' });
  s.addNotes('Im ersten Schritt trägt man ein, wo und wann gespielt wird: Titel, Datum, Spielort und den Zeitrahmen. Dann die Felder: wie viele nebeneinander bespielt werden, gezeichnet von oben. Ein Feld ist alles, worauf gleichzeitig ein Spiel läuft, ein Hallendrittel genauso wie ein Rasenplatz. Hier kann der Veranstalter auch sein Logo hinterlegen; es erscheint auf allen Ausdrucken.');

  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: V });
  s.addText('SCHRITT 2', { placeholder: 'kicker' });
  s.addText('Sportarten und Mannschaften', { placeholder: 'title' });
  s.addText(list(
    'Sechs Sportarten: Fußball, Handball, Basketball, Volleyball, Badminton, Zweifelderball',
    'Spielzeit, Punkte und Wertung je Sportart frei einstellbar',
    'Vorlage „Jugend trainiert“ Brandenburg 2026/27',
    'Jeder gegen jeden oder zwei Staffeln mit Finalrunde',
  ), { placeholder: 'body' });
  await fitImage(s, shot('schritt2.png'), { x: 6.75, y: 0.75, w: 5.98, h: 6.0 }, { frame: true, alt: 'Bildschirmfoto: Sportarten, Klassen und Mannschaften mit Regelwerk und maßstäblichem Spielfeld' });
  s.addNotes('Im zweiten Schritt wählt man Sportart und Regelwerk. Das allgemeine Regelwerk hat übliche Werte je Sportart, alles lässt sich anpassen. Für „Jugend trainiert für Olympia & Paralympics“ in Brandenburg gibt es eine Vorlage nach der Schulsportbroschüre 2026/27. Dann die Mannschaften und der Spielmodus: jeder gegen jeden oder zwei Staffeln, also Gruppen der Vorrunde, mit Halbfinale und Finale. Rechts das Spielfeld, maßstäblich gezeichnet.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: V });
  s.addText('AUSLOSUNG PER HANDY', { placeholder: 'kicker' });
  s.addText('Jede Mannschaft zieht ihr Los', { placeholder: 'title' });
  await fitImage(s, shot('draw/handy-ziehung.png'), { x: 0.6, y: 1.95, w: 2.25, h: 4.6 }, { frame: true, alt: 'Handy nach der Ziehung: Die Mannschaft sieht ihre Staffel und den Stand beider Staffeln' });
  s.addText([
    { text: 'So geht es', options: { bold: true, fontSize: 20, color: K.NACHT, breakLine: true } },
    { text: '1  QR-Code scannen', options: { fontSize: 16, color: K.NACHT, breakLine: true } },
    { text: '2  Eigene Mannschaft wählen', options: { fontSize: 16, color: K.NACHT, breakLine: true } },
    { text: '3  Los ziehen, die Staffel erscheint', options: { fontSize: 16, color: K.NACHT, breakLine: true } },
    { text: ' ', options: { fontSize: 8, breakLine: true } },
    { text: 'Die Staffeln bleiben gleich groß. Die Turnierleitung sieht jede Ziehung und kann sie zurücknehmen.', options: { fontSize: 14, color: K.SCHIEFER } },
  ], { x: 3.15, y: 1.95, w: 2.6, h: 4.6, valign: 'top', margin: 0, paraSpaceAfter: 6, isTextBox: true });
  await fitImage(s, shot('draw/04-tv-drei.png'), { x: 6.05, y: 1.95, w: 6.65, h: 3.75 }, { frame: true, alt: 'Vollbild: Auslosungstafel mit Staffel A und B, die gerade gezogene Mannschaft ist hervorgehoben' });
  caption(s, 'Auf dem Beamer füllt sich die Auslosungstafel live', 6.05, 5.95, 6.65);
  s.addNotes('Wer mag, lost die Staffeln am Turniertag per Handy aus. Die Turnierleitung öffnet die Auslosung in Schritt 2 und zeigt den QR-Code. Jede Mannschaft scannt, wählt sich aus und drückt einmal auf den Losknopf. Nach einer kurzen Lostrommel steht da: Ihr spielt in Staffel A. Spielstand achtet darauf, dass die Staffeln gleich groß bleiben. Auf dem Beamer füllt sich die Tafel live, die gerade gezogene Mannschaft leuchtet auf. Spielplan, Live-Ansicht und Ausdrucke übernehmen die gelosten Staffeln.');

  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: V });
  s.addText('SCHRITT 3', { placeholder: 'kicker' });
  s.addText('Planung mit Smart-Check', { placeholder: 'title' });
  s.addText(list(
    'Spiele aller Turniere auf die Felder verzahnt',
    'Prüft Zeitrahmen, Pausen je Mannschaft und Doppelbelegungen',
    'Bei Zeitnot: durchgerechnete Vorschläge statt Fehlermeldung',
    'Zeitstrahl, Raster oder Liste',
  ), { placeholder: 'body' });
  await fitImage(s, shot('schritt3.png'), { x: 6.75, y: 0.75, w: 5.98, h: 6.0 }, { frame: true, alt: 'Bildschirmfoto: Planung und Prüfung mit der Meldung „Der Plan passt“' });
  s.addNotes('Schritt drei ist das Herz: Die App verteilt die Spiele aller Turniere auf die Felder und prüft, ob alles in den Zeitrahmen passt, ob jede Mannschaft genug Pause hat und ob niemand doppelt eingeplant ist. Passt es nicht, rechnet der Smart-Check Auswege durch, etwa kürzere Spielzeit oder ein anderer Modus, und zeigt das Ergebnis jedes Vorschlags. Hier: „Der Plan passt“.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: V });
  s.addText('SCHRITT 4', { placeholder: 'kicker' });
  s.addText('Das Papier kommt aus dem Plan', { placeholder: 'title' });
  await fitImage(s, doc('klemmbrett.png'), { x: 0.6, y: 1.95, w: 3.0, h: 4.1 }, { frame: true, pad: 0.05, alt: 'Klemmbrett: Spielplan, Kreuztabelle zum Ausrechnen, Hinweise und QR-Code auf einer A4-Seite' });
  caption(s, 'Klemmbrett mit Kreuztabelle', 0.6, 6.2, 3.0, { bold: true, color: K.NACHT, size: 14 });
  await fitImage(s, doc('karten.png'), { x: 3.9, y: 1.95, w: 3.0, h: 4.1 }, { frame: true, pad: 0.05, alt: 'Vier Schiedsrichterkarten je A4-Blatt mit Fairness, Fair-Play-Mannschaft und QR-Code' });
  caption(s, 'Schiedsrichterkarten', 3.9, 6.2, 3.0, { bold: true, color: K.NACHT, size: 14 });
  const side = [
    ['feldkarte.png', 'Feldkarten', 'Feld 1, Feld 2 … aus der Entfernung lesbar, mit QR-Code.', 'Feldkarte quer: großes „Feld 1“ mit Turnier, Zeitraum und QR-Code'],
    ['kabinenschild.png', 'Kabinenschilder', 'Je Mannschaft ein Schild, auf Wunsch mit Vereinslogo.', 'Kabinenschild quer mit großem Mannschaftsnamen'],
  ];
  for (let i = 0; i < side.length; i++) {
    const [f, head, text, alt] = side[i];
    const y = 1.95 + i * 2.2;
    const r = await fitImage(s, doc(f), { x: 7.3, y, w: 2.95, h: 2.0 }, { frame: true, pad: 0.05, alt });
    s.addText([
      { text: head, options: { bold: true, fontSize: 16, color: K.NACHT, breakLine: true } },
      { text, options: { fontSize: 14, color: K.SCHIEFER } },
    ], { x: r.x + r.w + 0.35, y, w: 12.7 - (r.x + r.w + 0.35), h: 2.0, valign: 'middle', margin: 0, paraSpaceAfter: 4, isTextBox: true });
  }
  s.addText('Absender auf jedem Dokument: Spielstand · jtfo.vercel.app', { x: 7.3, y: 6.2, w: 5.4, h: 0.4, fontSize: 13, color: K.SCHIEFER, valign: 'top', margin: 0, isTextBox: true });
  s.addNotes('Aus demselben Plan entstehen die Unterlagen für den Tag, alle auf dem Gerät erzeugt. Das Klemmbrett: Spielplan, Kreuztabelle zum Ausrechnen von Hand, Hinweise der Turnierleitung, Logo und QR-Code zum Live-Stand, alles auf einer A4-Seite. Die Schiedsrichterkarten, vier je Blatt, mit Fairness-Noten, Fair-Play-Mannschaft und QR-Code für den Spielbericht. Feldkarten markieren Feld 1, Feld 2 und so weiter, Kabinenschilder zeigen, wo welche Mannschaft sitzt. Unten auf jedem Dokument steht klein Spielstand mit der Webadresse als Absender.');

  // ---------- Am Tag ----------
  pres.addSection({ title: 'Am Tag: live leiten' });
  const T = 'Am Tag: live leiten';
  s = pres.addSlide({ masterName: 'Kapitel', sectionTitle: T });
  s.addText('02', { placeholder: 'chapterNo' });
  s.addText('Am Tag: live leiten', { placeholder: 'title' });
  s.addText('Ein Stand für Turnierleitung, Feld, Handy und Beamer', { placeholder: 'sub' });
  s.addNotes('Zweiter Teil: der Turniertag selbst, Schritt fünf, Turnierverlauf.');

  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: T });
  s.addText('SCHRITT 5', { placeholder: 'kicker' });
  s.addText('Ergebnisse und Wertung', { placeholder: 'title' });
  s.addText(list(
    'Ergebnis eintragen, die Tabelle rechnet sofort mit',
    'Fairness-Note und Fair-Play-Mannschaft je Spiel',
    'Wertung nach Sportart, mit direktem Vergleich',
    'Turnierverlauf als PDF, jederzeit als Zwischenstand',
  ), { placeholder: 'body' });
  await fitImage(s, shot('ergebnisse.png'), { x: 6.75, y: 0.75, w: 5.98, h: 6.0 }, { frame: true, alt: 'Bildschirmfoto: Ergebnisse mit Fairness-Noten und Fair-Play-Mannschaft, daneben die Tabellen' });
  s.addNotes('Die Turnierleitung trägt Ergebnisse ein oder übernimmt sie vom Feld. Die Tabellen rechnen sofort, nach der Wertungsreihenfolge der Sportart, also zum Beispiel mit direktem Vergleich. Je Spiel gibt es Fairness-Noten von 1 bis 5 und die Wahl der Fair-Play-Mannschaft. Der Turnierverlauf lässt sich jederzeit als PDF ziehen, als Zwischenstand oder am Ende als Abschlussprotokoll.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: T });
  s.addText('LIVE', { placeholder: 'kicker' });
  s.addText('Alle sehen denselben Stand', { placeholder: 'title' });
  const ph = { y: 1.95, h: 4.35 };
  await fitImage(s, shot('handy-tor-dark.png'), { x: 0.6, y: ph.y, w: 2.1, h: ph.h }, { frame: true, alt: 'Handy-Ansicht: laufendes Spiel 2:1 mit Tor-Hinweis und Hinweis der Turnierleitung' });
  await fitImage(s, shot('handy-livetabelle-dark.png'), { x: 3.05, y: ph.y, w: 2.1, h: ph.h }, { frame: true, alt: 'Handy-Ansicht: Live-Tabelle mit laufenden Spielen' });
  await fitImage(s, shot('vollbild.png'), { x: 5.6, y: ph.y, w: 7.1, h: ph.h }, { frame: true, alt: 'Vollbild für Beamer: Felder, laufendes Spiel 2:1, Spieltag und Hinweis-Band' });
  caption(s, 'Handy: was gerade läuft', 0.4, 6.42, 2.5);
  caption(s, 'Handy: Live-Tabelle', 2.85, 6.42, 2.5);
  caption(s, 'Vollbild für Beamer oder Fernseher am Spielort', 5.6, 6.42, 7.1);
  s.addNotes('Mit einem Klick geht das Turnier live. Ein QR-Code führt Mannschaften und Publikum auf die Handy-Ansicht: was gerade auf welchem Feld läuft, alle Ergebnisse, die Tabellen, auch mit laufenden Zwischenständen. Kein Konto, keine App zum Installieren. Für den Spielort gibt es ein Vollbild für Beamer oder Fernseher. Alle drei Bilder zeigen denselben Moment: Feld 1 steht 2:1, und oben bzw. unten steht der Hinweis der Turnierleitung.');

  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: T });
  s.addText('AM TURNIERTAG', { placeholder: 'kicker' });
  s.addText('Wenn sich etwas ändert', { placeholder: 'title' });
  s.addText(list(
    'Feld oder Uhrzeit je Spiel ändern',
    'Spiele tauschen oder gleichzeitig legen, etwa Spiel um Platz 3 und Finale',
    'Konflikte werden angezeigt, nicht blockiert',
    'Hinweise an alle: auf Handy, Vollbild und Klemmbrett',
  ), { placeholder: 'body' });
  await fitImage(s, shot('zeitplan.png'), { x: 6.75, y: 0.75, w: 5.98, h: 6.0 }, { frame: true, alt: 'Bildschirmfoto: Zeitplan anpassen mit verlegtem Spiel und Konfliktanzeige, daneben Hinweise der Turnierleitung' });
  s.addNotes('Kein Turniertag läuft wie geplant. Wird ein Feld früher frei, legt man ein Spiel dorthin. Verzögert sich etwas, schiebt man die Uhrzeit. Spiel um Platz 3 und Finale können gleichzeitig laufen. Spielstand zeigt Konflikte an, etwa ein doppelt belegtes Feld, blockiert aber nichts, und jede Änderung lässt sich zurücknehmen. Die Spielnummern bleiben, damit Karten und Links passen. Daneben die Hinweise: Ein Satz wie „Das Finale beginnt 15 Minuten später“ steht sofort auf allen Handys und im Vollbild.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: T });
  s.addText('AM FELD', { placeholder: 'kicker' });
  s.addText('Die Stände kommen vom Feld', { placeholder: 'title' });
  await fitImage(s, shot('helfer.png'), { x: 0.6, y: 1.95, w: 2.3, h: 4.6 }, { frame: true, alt: 'Helfer-Ansicht am Handy: Stand 2:1 mit Plus und Minus melden' });
  s.addText([
    { text: 'Helfer am Feld', options: { bold: true, fontSize: 20, color: K.NACHT, breakLine: true } },
    { text: 'Melden Zwischen- und Endstand mit + und −. Zugang mit sechsstelliger PIN.', options: { fontSize: 15, color: K.SCHIEFER, breakLine: true } },
    { text: ' ', options: { fontSize: 8, breakLine: true } },
    { text: 'Spielbericht per Karte', options: { bold: true, fontSize: 20, color: K.NACHT, breakLine: true } },
    { text: 'QR-Code auf der Schiedsrichterkarte: Ergebnis, Fairness, Fair-Play-Mannschaft und Beste per Handy melden.', options: { fontSize: 15, color: K.SCHIEFER, breakLine: true } },
    { text: ' ', options: { fontSize: 8, breakLine: true } },
    { text: 'Die Turnierleitung bleibt maßgeblich', options: { bold: true, fontSize: 20, color: K.TQT, breakLine: true } },
    { text: 'Ein Zwischenstand zählt nicht für die Tabelle, erst der bestätigte Endstand.', options: { fontSize: 15, color: K.SCHIEFER } },
  ], { x: 3.3, y: 1.95, w: 4.6, h: 4.75, valign: 'top', margin: 0, paraSpaceAfter: 4, isTextBox: true });
  await fitImage(s, doc('karte-einzeln.png'), { x: 8.3, y: 1.95, w: 4.4, h: 4.75 }, { frame: true, pad: 0.05, alt: 'Schiedsrichterkarte mit Ergebnisfeldern, Fairness-Note, Fair-Play-Mannschaft und QR-Code für den Spielbericht' });
  s.addNotes('Die Turnierleitung muss nicht jedes Ergebnis selbst erfahren. Helferinnen und Helfer am Feld öffnen ihre Ansicht mit einer PIN und melden den Stand mit Plus und Minus. Alternativ scannt das Schiedsgericht den QR-Code auf der Schiedsrichterkarte und meldet Ergebnis, Fairness-Noten, die Fair-Play-Mannschaft und die besten Spieler. Alles landet in einem Eingangskorb; die App der Turnierleitung übernimmt es. Ein Zwischenstand zählt nicht für die Tabelle, erst der bestätigte Endstand.');

  // ---------- Danach und drumherum ----------
  pres.addSection({ title: 'Danach und drumherum' });
  const P = 'Danach und drumherum';
  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: P });
  s.addText('SCHRITT 6', { placeholder: 'kicker' });
  s.addText('Urkunden für alle', { placeholder: 'title' });
  s.addText(list(
    'Eine Urkunde je Platz für jede Mannschaft',
    'Beste Spielerin oder bester Spieler, Torhüterin oder Torwart',
    'Fair-Play-Mannschaft aus Noten und Wahl der Schiedsrichter',
    'Anlass, Ort, Datum und Unterschriften einstellbar',
  ), { placeholder: 'body' });
  await fitImage(s, shot('schritt6.png'), { x: 6.75, y: 0.75, w: 5.98, h: 6.0 }, { frame: true, alt: 'Bildschirmfoto: Schritt 6 Urkunden mit Auswahl und Vorschau der Urkunde für Platz 1' });
  s.addNotes('Ein Turnier endet mit der Siegerehrung. Schritt sechs macht daraus Urkunden: eine je Platz für jede Mannschaft, dazu beste Spielerin oder bester Spieler, bei Fußball und Handball auch Torhüterin oder Torwart, und die Fair-Play-Mannschaft. Die ergibt sich aus der Wahl der Schiedsrichter je Spiel und den Fairness-Noten. Anlass, Ort, Datum und Unterschriften stellt man ein; was noch nicht feststeht, bleibt als Linie zum Eintragen von Hand.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: P });
  s.addText('STARTSEITE', { placeholder: 'kicker' });
  s.addText('Erklärt, bevor jemand fragt', { placeholder: 'title' });
  await fitImage(s, shot('start.png'), { x: 0.6, y: 1.95, w: 5.9, h: 3.85 }, { frame: true, alt: 'Startseite mit Trailer-Video „Der ganze Turniertag. Ein Plan.“' });
  await fitImage(s, shot('so-funktionierts.png'), { x: 6.8, y: 1.95, w: 5.9, h: 3.85 }, { frame: true, alt: 'Seite „So funktioniert Spielstand“ mit Trailer und Sprungmarken' });
  caption(s, 'Startseite mit Trailer (42 Sekunden, ohne Ton)', 0.6, 6.0, 5.9, { bold: true, color: K.NACHT, size: 14 });
  caption(s, '„So funktioniert Spielstand“: sechs Schritte, Rollen, Unterlagen, 15 Fragen', 6.8, 6.0, 5.9, { bold: true, color: K.NACHT, size: 14 });
  s.addNotes('Wer die Seite öffnet, sieht zuerst einen kurzen Trailer: 42 Sekunden, ohne Ton verständlich, mit echten Bildern aus der App. Von dort führt „So funktioniert Spielstand“ durch alles an einer Stelle: die sechs Schritte, die Rollen am Turniertag, die Unterlagen, Regeln und Vorlagen, was mit den Daten passiert, und 15 häufige Fragen, zum Beispiel ob es auch draußen geht oder was ohne Internet passiert.');

  s = pres.addSlide({ masterName: 'Vergleich', sectionTitle: P });
  s.addText('VERTRAUEN', { placeholder: 'kicker' });
  s.addText('Datenschutz, Technik und Betrieb', { placeholder: 'title' });
  s.addText('Datenschutz', { placeholder: 'leftHead' });
  s.addText(list(
    'Planung bleibt im Browser, ohne Konto',
    'Live überträgt nur Titel, Datum, Spielort, Mannschaften, Spielplan, Ergebnisse und Hinweise',
    'Zufälliger Code, Schreibschlüssel bleibt beim Veranstalter',
    'Live-Einträge verfallen nach 24 Stunden',
    'Logos und Ausrichter bleiben auf dem Gerät',
  ), { placeholder: 'left' });
  s.addText('Technik und Betrieb', { placeholder: 'rightHead' });
  s.addText(list(
    'Web-App: läuft im Browser am Laptop',
    'Live online über Vercel, Region Frankfurt',
    'Ohne Internet: kleiner Server im WLAN vor Ort',
    'Alle PDFs entstehen auf dem Gerät',
    'Automatische Tests für Wertung, Zeitplan, Auslosung und PDF',
  ), { placeholder: 'right' });
  s.addNotes('Zwei Fragen kommen immer. Datenschutz: Die Planung bleibt im Browser, es gibt keine Konten. Für den Live-Modus werden nur Titel, Datum, Spielort, Mannschaftsnamen, Spielplan, Ergebnisse und Hinweise übertragen; jede Übertragung hat einen zufälligen Code, und der Schreibschlüssel verlässt das Gerät der Turnierleitung nicht. Einträge verfallen nach 24 Stunden. Technik: eine Web-App, die am Laptop läuft. Live geht entweder online über Vercel in Frankfurt oder ganz ohne Internet über einen kleinen Server im WLAN vor Ort.');

  s = pres.addSlide({ masterName: 'Zwei Inhalte', sectionTitle: P });
  s.addText('STAND', { placeholder: 'kicker' });
  s.addText('Stand und nächste Schritte', { placeholder: 'title' });
  s.addText([
    { text: 'Heute', options: { bold: true, color: K.TQT, fontSize: 22, breakLine: true } },
    B('Live nutzbar unter jtfo.vercel.app'),
    B('Sechs Schritte vom Plan bis zur Urkunde'),
    B('Auslosung per Handy, Zeitplan am Tag ändern, Hinweise'),
    B('Klemmbrett, Feldkarten, Urkunden, Trailer und Erklärseite'),
    { text: 'Neues Logo gewählt: die Klappziffer', options: { bullet: true } },
  ], { placeholder: 'left' });
  s.addText([
    { text: 'Als Nächstes', options: { bold: true, color: K.ORT, fontSize: 22, breakLine: true } },
    B('Name und Domain festlegen'),
    B('Test an einem echten Turniertag'),
    { text: 'Rückmeldungen von Vereinen und Schulen einarbeiten', options: { bullet: true } },
  ], { placeholder: 'right' });
  s.addNotes('Wo wir stehen: Die App ist live und vollständig nutzbar, vom Spielort bis zur Urkunde. Neu dazugekommen sind die Auslosung per Handy, das Ändern des Zeitplans am Turniertag, Hinweise an alle, das Klemmbrett mit Kreuztabelle, Feldkarten, Urkunden, ein Trailer und die Erklärseite mit häufigen Fragen. Das Logo ist entschieden: die Klappziffer. Als Nächstes stehen Name und Domain an, ein Test an einem echten Turniertag und die Rückmeldungen von Vereinen und Schulen. [Hier eigene Bitte an das Publikum ergänzen, zum Beispiel: Wer richtet als Nächstes ein Turnier aus?]');

  s = pres.addSlide({ masterName: 'Abschluss', sectionTitle: P });
  s.addText('Danke', { placeholder: 'title' });
  s.addText([{ text: '[Name]', options: { breakLine: true } }, { text: '[E-Mail]', options: { breakLine: true } }, { text: 'jtfo.vercel.app' }], { placeholder: 'body' });
  s.addNotes('Dank und Einladung zum Ausprobieren: jtfo.vercel.app im Browser öffnen, ein Beispiel laden, live schalten und mit dem Handy den QR-Code scannen. Name und E-Mail vor dem Vortrag eintragen.');

  await pres.writeFile({ fileName: path.join(__dirname, 'out/deck-raw.pptx') });
  await applyTheme(path.join(__dirname, 'out/deck-raw.pptx'), THEME);
  console.log('ok');
})();

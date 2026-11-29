// Master-Vorlage: alle Layouts mit je einer Beispielfolie, dazu zwei Folien Anleitung
const pptxgen = require('pptxgenjs');
const path = require('path');
const { K, THEME, defineLayouts, SW } = require('./brand');
const { card } = require('./helpers');
const { applyTheme } = require(process.env.SKILL + '/scripts/apply_theme.js');

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = 'Spielstand – Vorlage';
  pres.author = 'Spielstand – Der Turnierplaner';
  pres.company = 'Spielstand';
  defineLayouts(pres);

  pres.addSection({ title: 'Layouts' });
  const sec = 'Layouts';
  let s;
  s = pres.addSlide({ masterName: 'Titel', sectionTitle: sec });
  s.addText('SPIELSTAND – DER TURNIERPLANER', { placeholder: 'kicker' });
  s.addText('Titel der Präsentation', { placeholder: 'title' });
  s.addText('Untertitel, Anlass oder Datum', { placeholder: 'sub' });
  s.addNotes('Layout „Titel“: Startfolie auf hellem Grund. Dachzeile, Titel (bis zwei Zeilen) und Untertitel.');

  s = pres.addSlide({ masterName: 'Titel dunkel', sectionTitle: sec });
  s.addText('SPIELSTAND – DER TURNIERPLANER', { placeholder: 'kicker' });
  s.addText('Titel der Präsentation', { placeholder: 'title' });
  s.addText('Untertitel, Anlass oder Datum', { placeholder: 'sub' });
  s.addNotes('Layout „Titel dunkel“: für Vorträge auf Beamer und große Bildschirme.');

  s = pres.addSlide({ masterName: 'Kapitel', sectionTitle: sec });
  s.addText('01', { placeholder: 'chapterNo' });
  s.addText('Kapitelüberschrift', { placeholder: 'title' });
  s.addText('Worum es in diesem Teil geht', { placeholder: 'sub' });
  s.addNotes('Layout „Kapitel“: trennt Abschnitte. Die große Nummer zählt die Kapitel.');

  s = pres.addSlide({ masterName: 'Titel und Inhalt', sectionTitle: sec });
  s.addText('DACHZEILE', { placeholder: 'kicker' });
  s.addText('Titel und Inhalt', { placeholder: 'title' });
  s.addText([
    { text: 'Aufzählung, Ebene 1: eine Aussage je Punkt', options: { bullet: true, breakLine: true } },
    { text: 'Ebene 2 mit Tab: Detail oder Beispiel', options: { bullet: true, indentLevel: 1, breakLine: true } },
    { text: 'Höchstens fünf Punkte je Folie', options: { bullet: true, breakLine: true } },
    { text: 'Lieber eine Folie mehr als eine Folie voll', options: { bullet: true } },
  ], { placeholder: 'body' });
  s.addNotes('Layout „Titel und Inhalt“: für Text und Aufzählungen. Aufzählungen sind vorbereitet (Tab für Ebene 2).');

  s = pres.addSlide({ masterName: 'Zwei Inhalte', sectionTitle: sec });
  s.addText('DACHZEILE', { placeholder: 'kicker' });
  s.addText('Zwei Inhalte', { placeholder: 'title' });
  s.addText([{ text: 'Linke Spalte, zum Beispiel Text', options: { bullet: true, breakLine: true } }, { text: 'Zweiter Punkt', options: { bullet: true } }], { placeholder: 'left' });
  s.addText([{ text: 'Rechte Spalte, zum Beispiel Tabelle oder Diagramm', options: { bullet: true, breakLine: true } }, { text: 'Zweiter Punkt', options: { bullet: true } }], { placeholder: 'right' });
  s.addNotes('Layout „Zwei Inhalte“: Text neben Text, Bild, Tabelle oder Diagramm.');

  s = pres.addSlide({ masterName: 'Vergleich', sectionTitle: sec });
  s.addText('DACHZEILE', { placeholder: 'kicker' });
  s.addText('Vergleich', { placeholder: 'title' });
  s.addText('Vorher', { placeholder: 'leftHead' });
  s.addText([{ text: 'Zettel und Listen', options: { bullet: true, breakLine: true } }, { text: 'Tabellen von Hand', options: { bullet: true } }], { placeholder: 'left' });
  s.addText('Nachher', { placeholder: 'rightHead' });
  s.addText([{ text: 'Ein Plan für alle', options: { bullet: true, breakLine: true } }, { text: 'Tabellen rechnen mit', options: { bullet: true } }], { placeholder: 'right' });
  s.addNotes('Layout „Vergleich“: zwei Seiten gegenüberstellen. Links Türkis, rechts Orange.');

  s = pres.addSlide({ masterName: 'Bild und Text', sectionTitle: sec });
  s.addText('DACHZEILE', { placeholder: 'kicker' });
  s.addText('Bild und Text', { placeholder: 'title' });
  s.addText('Kurzer Text zum Bild. Das Bild gehört rechts in den Platzhalter; Bildschirmfotos wirken am besten ganz sichtbar.', { placeholder: 'body' });
  s.addImage({ placeholder: 'pic', path: path.join(__dirname, 'shots/start-hell-hoch.jpg'), x: 6.75, y: 0.6, w: 5.98, h: 6.3, altText: 'Beispielbild: Startseite von Spielstand' });
  s.addNotes('Layout „Bild und Text“: rechts der Bildplatzhalter auf heller Fläche.');

  s = pres.addSlide({ masterName: 'Kennwert', sectionTitle: sec });
  s.addText('ANZEIGETAFEL', { placeholder: 'kicker' });
  s.addText('24:19', { placeholder: 'number' });
  s.addText('Ein Wert, groß wie auf der Anzeigetafel', { placeholder: 'label' });
  s.addText('Ein Satz, der die Zahl einordnet.', { placeholder: 'body' });
  s.addNotes('Layout „Kennwert“: eine Zahl oder ein Spielstand als Hauptaussage.');

  s = pres.addSlide({ masterName: 'Zitat', sectionTitle: sec });
  s.addText('Ein kurzer, starker Satz als Zitat', { placeholder: 'quote' });
  s.addText('Name, Rolle', { placeholder: 'author' });
  s.addNotes('Layout „Zitat“: Stimme einer Person oder Kernsatz.');

  s = pres.addSlide({ masterName: 'Agenda', sectionTitle: sec });
  s.addText('Agenda', { placeholder: 'title' });
  s.addText('Anlass, Datum', { placeholder: 'sub' });
  s.addText([
    { text: 'Ausgangslage', options: { bullet: true, breakLine: true } },
    { text: 'Die Idee', options: { bullet: true, breakLine: true } },
    { text: 'So funktioniert es', options: { bullet: true, breakLine: true } },
    { text: 'Nächste Schritte', options: { bullet: true } },
  ], { placeholder: 'body' });
  s.addNotes('Layout „Agenda“: Punkte werden automatisch nummeriert.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: sec });
  s.addText('DACHZEILE', { placeholder: 'kicker' });
  s.addText('Nur Titel – Fläche für eigene Inhalte', { placeholder: 'title' });
  card(s, 0.6, 2.0, 3.85, 2.4, 'Karte', 'Eigene Inhalte frei anordnen: Karten, Bilder, Diagramme.', { badge: '1' });
  card(s, 4.73, 2.0, 3.85, 2.4, 'Karte', 'Abstände 0,3 Zoll zwischen Karten.', { badge: '2' });
  card(s, 8.86, 2.0, 3.85, 2.4, 'Karte', 'Marke mit Ziffer in Türkis.', { badge: '3' });
  s.addNotes('Layout „Nur Titel“: Titel oben, darunter freie Fläche.');

  s = pres.addSlide({ masterName: 'Leer', sectionTitle: sec });
  s.addText('Layout „Leer“ – nur Fußzeile', { x: 0.6, y: 3.3, w: 12.1, h: 0.8, fontFace: 'Big Shoulders Display', fontSize: 32, bold: true, color: K.NEBEL, align: 'center', isTextBox: true });
  s.addNotes('Layout „Leer“: für ganzflächige Bilder oder Bildschirmfotos.');

  s = pres.addSlide({ masterName: 'Abschluss', sectionTitle: sec });
  s.addText('Danke', { placeholder: 'title' });
  s.addText([{ text: '[Name]', options: { breakLine: true } }, { text: '[E-Mail]', options: { breakLine: true } }, { text: 'jtfo.vercel.app' }], { placeholder: 'body' });
  s.addNotes('Layout „Abschluss“: Dank und Kontakt.');

  // Anleitung
  pres.addSection({ title: 'Anleitung' });
  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: 'Anleitung' });
  s.addText('ANLEITUNG 1/2', { placeholder: 'kicker' });
  s.addText('Welches Layout wofür', { placeholder: 'title' });
  const rows = [
    ['Titel / Titel dunkel', 'Erste Folie. Dunkel für Beamer und große Bildschirme.'],
    ['Kapitel', 'Abschnitte trennen, große Kapitelnummer.'],
    ['Titel und Inhalt', 'Text und Aufzählungen (Tab = Ebene 2).'],
    ['Zwei Inhalte', 'Text neben Text, Bild, Tabelle oder Diagramm.'],
    ['Vergleich', 'Vorher und nachher, Option A und B.'],
    ['Bild und Text', 'Bildschirmfoto mit Erklärung.'],
    ['Kennwert', 'Eine Zahl oder ein Spielstand als Kernaussage.'],
    ['Zitat', 'Stimme einer Person, Kernsatz.'],
    ['Agenda', 'Ablauf, wird automatisch nummeriert.'],
    ['Nur Titel / Leer', 'Freie Fläche für eigene Anordnungen.'],
    ['Abschluss', 'Dank und Kontakt.'],
  ];
  s.addTable(
    [[{ text: 'Layout', options: { bold: true, color: K.WEISS, fill: { color: K.NACHT } } }, { text: 'Einsatz', options: { bold: true, color: K.WEISS, fill: { color: K.NACHT } } }],
     ...rows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: j === 0, color: K.NACHT, fill: { color: i % 2 ? K.WEISS : K.KREIDE } } })))],
    { x: 0.6, y: 1.95, w: 12.1, colW: [3.4, 8.7], fontSize: 14, rowH: 0.36, border: { type: 'none' }, margin: [3, 8, 3, 8], valign: 'middle' },
  );
  s.addNotes('Neue Folie: Start > Neue Folie und Layout wählen. Platzhalter nicht löschen, sondern füllen. Logo, Fußzeile und Foliennummer kommen aus dem Layout.');

  s = pres.addSlide({ masterName: 'Nur Titel', sectionTitle: 'Anleitung' });
  s.addText('ANLEITUNG 2/2', { placeholder: 'kicker' });
  s.addText('Farben, Schrift, Regeln', { placeholder: 'title' });
  const sw = [
    ['Nacht', K.NACHT, K.WEISS, 'Text, dunkle Flächen'], ['Kreide', K.KREIDE, K.NACHT, 'helle Flächen'],
    ['Türkis', K.TQ, K.NACHT, 'Marke, Knöpfe'], ['Türkis tief', K.TQT, K.WEISS, 'Türkis als Text auf Weiß'],
    ['Orange', K.OR, K.NACHT, 'Akzent, „läuft“'], ['Orange tief', K.ORT, K.WEISS, 'Orange als Text auf Weiß'],
  ];
  sw.forEach(([n, c, t, d], i) => {
    const x = 0.6 + (i % 3) * 2.05, y = 1.95 + Math.floor(i / 3) * 1.35;
    s.addShape('roundRect', { x, y, w: 1.9, h: 1.2, rectRadius: 0.08, fill: { color: c }, line: { color: c === K.KREIDE ? 'DDE3EA' : c }, objectName: 'Farbe ' + n });
    s.addText([{ text: n, options: { bold: true, breakLine: true } }, { text: '#' + c, options: { fontSize: 11 } }], { x: x + 0.12, y: y + 0.1, w: 1.7, h: 0.65, fontSize: 13, color: t, margin: 0, valign: 'top', isTextBox: true });
    s.addText(d, { x: x + 0.12, y: y + 0.78, w: 1.7, h: 0.35, fontSize: 10, color: t, margin: 0, valign: 'top', isTextBox: true });
  });
  s.addText('Diagrammfarben in dieser Reihenfolge: Türkis tief, Orange, Ozean, Beere, Flieder, Graphit (im Design hinterlegt).', { x: 0.6, y: 4.75, w: 6.1, h: 0.6, fontSize: 12, color: K.SCHIEFER, margin: 0, isTextBox: true });
  s.addText([
    { text: 'Schrift', options: { bold: true, fontSize: 16, color: K.NACHT, breakLine: true } },
    { text: 'Überschriften: Big Shoulders Display. Text: Geist. Beide frei (SIL Open Font License) bei Google Fonts. Ohne installierte Schriften ersetzt PowerPoint sie; dann Zeilenumbrüche prüfen.', options: { fontSize: 13, color: K.SCHIEFER, breakLine: true } },
    { text: ' ', options: { fontSize: 6, breakLine: true } },
    { text: 'So ja', options: { bold: true, fontSize: 16, color: K.TQT, breakLine: true } },
    { text: 'Eine Aussage je Folie · Türkis für die Marke, Orange nur für Hervorhebungen · auf Türkis und Orange immer dunkle Schrift · Bildschirmfotos ganz zeigen', options: { fontSize: 13, color: K.NACHT, breakLine: true } },
    { text: ' ', options: { fontSize: 6, breakLine: true } },
    { text: 'So nicht', options: { bold: true, fontSize: 16, color: K.ORT, breakLine: true } },
    { text: 'Helles Türkis oder Orange als Text auf Weiß · Logo verzerren oder umfärben · fünf Farben nebeneinander als Schmuck · Text unter 14 pt', options: { fontSize: 13, color: K.NACHT } },
  ], { x: 6.95, y: 1.95, w: 5.75, h: 4.7, margin: 0, valign: 'top', paraSpaceAfter: 2, isTextBox: true });
  s.addNotes('Farben und Schriften sind im Design der Vorlage hinterlegt (Entwurf > Varianten). Wer die Schriften nicht installiert hat, sieht Ersatzschriften.');

  await pres.writeFile({ fileName: path.join(__dirname, 'out/master-raw.pptx') });
  await applyTheme(path.join(__dirname, 'out/master-raw.pptx'), THEME);
  console.log('ok');
})();

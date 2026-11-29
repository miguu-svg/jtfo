// Gemeinsame Marke für Vorlage und Präsentation: Farben, Theme, Layouts (Folienlayouts unter einem Master)
// Logos kommen nur aus logos.cjs (eine Stelle; Quelle sind die SVGs in brand/ des Repos)
const { LOGO } = require('./logos.cjs');
// Bildmarke in eine Höhe einpassen (Breite aus dem echten Seitenverhältnis)
const markImg = (x, y, h, dark) => ({ image: { x, y, w: h * LOGO.markRatio, h, path: dark ? LOGO.markDark : LOGO.mark } });
const wideImg = (x, y, h, dark) => ({ image: { x, y, w: h * LOGO.ratio, h, path: dark ? LOGO.horizontalDark : LOGO.horizontal } });

const K = {
  NACHT: '0B1320', TIEF: '060B14', KREIDE: 'F1F4F6', WEISS: 'FFFFFF', SCHIEFER: '46536B', NEBEL: 'A8B5C7',
  TQ: '22DDBE', TQT: '00756A', OR: 'F26A1B', ORT: 'B8400E', OZEAN: '1D5FBF', BEERE: 'B4236B', FLIEDER: '6D4FE0', GRAPHIT: '4B5563',
  LINIE: 'DDE3EA', NACHT2: '141D2E',
};

const THEME = {
  name: 'Spielstand',
  headFontFace: 'Big Shoulders Display',
  bodyFontFace: 'Geist',
  colors: {
    dk1: K.NACHT, lt1: K.WEISS, dk2: K.SCHIEFER, lt2: K.KREIDE,
    accent1: K.TQT, accent2: K.OR, accent3: K.OZEAN, accent4: K.BEERE, accent5: K.FLIEDER, accent6: K.GRAPHIT,
    hlink: K.TQT, folHlink: K.FLIEDER,
  },
};

const SW = 13.333, SH = 7.5;

// Der Doppelpunkt der Anzeigetafel als wiederkehrendes Zeichen vor der Dachzeile
function colon(x, y, s, color) {
  return [
    { rect: { x, y, w: s, h: s, fill: { color }, rectRadius: 0 } },
    { rect: { x, y: y + s * 1.6, w: s, h: s, fill: { color } } },
  ];
}

function footer(dark) {
  const h = 0.24;
  return [
    wideImg(0.6, SH - 0.52, h, dark),
  ];
}
const slideNum = (dark) => ({ x: SW - 1.2, y: SH - 0.58, w: 0.6, h: 0.32, fontFace: 'Geist', fontSize: 10, color: dark ? K.NEBEL : K.SCHIEFER, align: 'right' });

const ph = (name, type, o, text) => ({ placeholder: { options: { name, type, ...o }, text } });

const KICK = (dark) => ({ fontSize: 13, bold: true, charSpacing: 3, color: dark ? K.TQ : K.TQT, valign: 'middle', margin: 0 });
const TITLE = (dark, size = 36) => ({ fontSize: size, bold: true, color: dark ? K.WEISS : K.NACHT, valign: 'top', margin: 0 });
const BODY = (dark, size = 16) => ({ fontSize: size, color: dark ? K.KREIDE : K.NACHT, valign: 'top', margin: [2, 0, 0, 0], paraSpaceAfter: 6 });

function defineLayouts(pres) {
  const L = {};
  const def = (title, bg, objects, num) => {
    pres.defineSlideMaster({ title, background: { color: bg }, objects, slideNumber: num || undefined });
    L[title] = title;
  };

  // 1 Titel (hell)
  def('Titel', K.KREIDE, [
    wideImg(0.8, 0.65, 0.42, false),
    markImg(9.1, 1.55, 3.4, false),
    ...colon(0.8, 2.12, 0.1, K.TQT),
    ph('kicker', 'body', { x: 1.02, y: 2.0, w: 7.2, h: 0.42, ...KICK(false) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.8, y: 2.5, w: 7.8, h: 2.3, ...TITLE(false, 58), valign: 'bottom' }, 'Titel der Präsentation'),
    ph('sub', 'body', { x: 0.8, y: 4.95, w: 7.6, h: 1.1, ...BODY(false, 20), color: K.SCHIEFER }, 'Untertitel, Anlass oder Datum'),
  ]);
  // 2 Titel dunkel
  def('Titel dunkel', K.TIEF, [
    wideImg(0.8, 0.65, 0.42, true),
    markImg(9.1, 1.55, 3.4, true),
    ...colon(0.8, 2.12, 0.1, K.OR),
    ph('kicker', 'body', { x: 1.02, y: 2.0, w: 7.2, h: 0.42, ...KICK(true) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.8, y: 2.5, w: 7.8, h: 2.3, ...TITLE(true, 58), valign: 'bottom' }, 'Titel der Präsentation'),
    ph('sub', 'body', { x: 0.8, y: 4.95, w: 7.6, h: 1.1, ...BODY(true, 20), color: K.NEBEL }, 'Untertitel, Anlass oder Datum'),
  ]);
  // 3 Kapitel
  def('Kapitel', K.NACHT, [
    ...footer(true),
    ph('chapterNo', 'body', { x: 0.8, y: 1.0, w: 5, h: 2.6, fontFace: 'Big Shoulders Display', fontSize: 150, bold: true, color: K.TQ, valign: 'bottom', margin: 0 }, '01'),
    ...colon(0.8, 3.93, 0.1, K.OR),
    ph('title', 'title', { x: 0.8, y: 4.3, w: 10.5, h: 1.2, ...TITLE(true, 50) }, 'Kapitelüberschrift'),
    ph('sub', 'body', { x: 0.8, y: 5.55, w: 9.5, h: 0.9, ...BODY(true, 18), color: K.NEBEL }, 'Worum es in diesem Teil geht'),
  ], slideNum(true));
  // 4 Titel und Inhalt
  def('Titel und Inhalt', K.WEISS, [
    ...footer(false),
    ...colon(0.6, 0.55, 0.08, K.TQT),
    ph('kicker', 'body', { x: 0.8, y: 0.45, w: 9, h: 0.36, ...KICK(false) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.6, y: 0.85, w: 12.1, h: 0.95, ...TITLE(false, 38) }, 'Folientitel'),
    ph('body', 'body', { x: 0.6, y: 2.0, w: 12.1, h: 4.75, ...BODY(false, 18) }, 'Text eingeben'),
  ], slideNum(false));
  // 5 Zwei Inhalte
  def('Zwei Inhalte', K.WEISS, [
    ...footer(false),
    ...colon(0.6, 0.55, 0.08, K.TQT),
    ph('kicker', 'body', { x: 0.8, y: 0.45, w: 9, h: 0.36, ...KICK(false) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.6, y: 0.85, w: 12.1, h: 0.95, ...TITLE(false, 38) }, 'Folientitel'),
    ph('left', 'body', { x: 0.6, y: 2.0, w: 5.85, h: 4.75, ...BODY(false, 16) }, 'Linke Spalte'),
    ph('right', 'body', { x: 6.85, y: 2.0, w: 5.85, h: 4.75, ...BODY(false, 16) }, 'Rechte Spalte'),
  ], slideNum(false));
  // 6 Vergleich
  def('Vergleich', K.WEISS, [
    ...footer(false),
    ...colon(0.6, 0.55, 0.08, K.TQT),
    ph('kicker', 'body', { x: 0.8, y: 0.45, w: 9, h: 0.36, ...KICK(false) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.6, y: 0.85, w: 12.1, h: 0.95, ...TITLE(false, 38) }, 'Folientitel'),
    { rect: { x: 0.6, y: 2.0, w: 5.85, h: 4.75, fill: { color: K.KREIDE } } },
    { rect: { x: 6.85, y: 2.0, w: 5.85, h: 4.75, fill: { color: K.KREIDE } } },
    ph('leftHead', 'body', { x: 0.9, y: 2.2, w: 5.25, h: 0.55, fontFace: 'Big Shoulders Display', fontSize: 26, bold: true, color: K.TQT, margin: 0 }, 'Vorher'),
    ph('left', 'body', { x: 0.9, y: 2.85, w: 5.25, h: 3.7, ...BODY(false, 16) }, 'Punkte der linken Seite'),
    ph('rightHead', 'body', { x: 7.15, y: 2.2, w: 5.25, h: 0.55, fontFace: 'Big Shoulders Display', fontSize: 26, bold: true, color: K.ORT, margin: 0 }, 'Nachher'),
    ph('right', 'body', { x: 7.15, y: 2.85, w: 5.25, h: 3.7, ...BODY(false, 16) }, 'Punkte der rechten Seite'),
  ], slideNum(false));
  // 7 Bild und Text
  def('Bild und Text', K.WEISS, [
    ...footer(false),
    { rect: { x: 6.35, y: 0, w: SW - 6.35, h: SH, fill: { color: K.KREIDE } } },
    ...colon(0.6, 0.55, 0.08, K.TQT),
    ph('kicker', 'body', { x: 0.8, y: 0.45, w: 5.2, h: 0.36, ...KICK(false) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.6, y: 0.85, w: 5.4, h: 1.5, ...TITLE(false, 36) }, 'Folientitel'),
    ph('body', 'body', { x: 0.6, y: 2.5, w: 5.4, h: 4.25, ...BODY(false, 16) }, 'Text eingeben'),
    ph('pic', 'pic', { x: 6.75, y: 0.6, w: 5.98, h: 6.3, color: K.SCHIEFER }, 'Bild einfügen'),
  ], slideNum(false));
  // 8 Kennwert (Anzeigetafel)
  def('Kennwert', K.TIEF, [
    ...footer(true),
    ...colon(0.8, 0.95, 0.09, K.OR),
    ph('kicker', 'body', { x: 1.02, y: 0.85, w: 9, h: 0.38, ...KICK(true) }, 'DACHZEILE'),
    ph('number', 'body', { x: 0.8, y: 1.35, w: 11.7, h: 3.3, fontFace: 'Big Shoulders Display', fontSize: 190, bold: true, color: K.WEISS, valign: 'middle', margin: 0 }, '24:19'),
    ph('label', 'body', { x: 0.8, y: 4.75, w: 11.7, h: 0.6, fontFace: 'Big Shoulders Display', fontSize: 30, bold: true, color: K.TQ, margin: 0 }, 'Was die Zahl bedeutet'),
    ph('body', 'body', { x: 0.8, y: 5.4, w: 8.5, h: 1.2, ...BODY(true, 16), color: K.NEBEL }, 'Ein Satz Einordnung'),
  ], slideNum(true));
  // 9 Zitat
  def('Zitat', K.KREIDE, [
    ...footer(false),
    { rect: { x: 0.8, y: 1.35, w: 0.22, h: 0.22, fill: { color: K.TQT } } },
    { rect: { x: 0.8, y: 1.75, w: 0.22, h: 0.22, fill: { color: K.TQT } } },
    ph('quote', 'body', { x: 0.8, y: 2.3, w: 11.4, h: 2.9, fontFace: 'Big Shoulders Display', fontSize: 44, bold: true, color: K.NACHT, valign: 'top', margin: 0 }, 'Ein kurzer, starker Satz als Zitat'),
    ph('author', 'body', { x: 0.8, y: 5.4, w: 9, h: 0.5, ...BODY(false, 16), color: K.SCHIEFER }, 'Name, Rolle'),
  ], slideNum(false));
  // 10 Agenda
  def('Agenda', K.WEISS, [
    ...footer(false),
    { rect: { x: 0, y: 0, w: 4.6, h: SH, fill: { color: K.NACHT } } },
    markImg(0.6, 0.6, 0.9, true),
    ph('title', 'title', { x: 0.6, y: 2.0, w: 3.6, h: 1.4, ...TITLE(true, 48) }, 'Agenda'),
    ph('sub', 'body', { x: 0.6, y: 3.5, w: 3.6, h: 1.4, ...BODY(true, 16), color: K.NEBEL }, 'Anlass, Datum'),
    ph('body', 'body', { x: 5.3, y: 0.9, w: 7.4, h: 5.8, ...BODY(false, 22), paraSpaceAfter: 14 }, 'Punkt eins'),
  ], slideNum(false));
  // 11 Nur Titel
  def('Nur Titel', K.WEISS, [
    ...footer(false),
    ...colon(0.6, 0.55, 0.08, K.TQT),
    ph('kicker', 'body', { x: 0.8, y: 0.45, w: 9, h: 0.36, ...KICK(false) }, 'DACHZEILE'),
    ph('title', 'title', { x: 0.6, y: 0.85, w: 12.1, h: 0.95, ...TITLE(false, 38) }, 'Folientitel'),
  ], slideNum(false));
  // 12 Leer
  def('Leer', K.WEISS, [...footer(false)], slideNum(false));
  // 13 Abschluss
  def('Abschluss', K.TIEF, [
    markImg(0.8, 0.8, 1.3, true),
    ph('title', 'title', { x: 0.8, y: 2.5, w: 10, h: 1.6, ...TITLE(true, 60), valign: 'bottom' }, 'Danke'),
    ...colon(0.8, 4.47, 0.09, K.OR),
    ph('body', 'body', { x: 1.02, y: 4.35, w: 8, h: 1.8, ...BODY(true, 20), color: K.KREIDE }, 'Name · E-Mail · Webseite'),
    wideImg(0.8, SH - 0.85, 0.34, true),
  ]);
  return L;
}

module.exports = { K, THEME, SW, SH, defineLayouts, LOGO };

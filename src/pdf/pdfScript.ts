/**
 * JavaScript des interaktiven PDFs.
 *
 * Aufbau des Dokument-Skripts:
 *   1. Wertungs-Kern – der Quelltext von engine/core/standings-core.js (nur Kommentare
 *      und das Schlüsselwort "export" entfernt). App und PDF rechnen mit demselben Code.
 *   2. JT_CFG – je Turnier die kompakte Beschreibung (Teams, Staffeln, Spiele, Plätze).
 *   3. Glue – liest die Eingabefelder, rechnet und liefert Werte an die berechneten Felder.
 *
 * Feldnamen:
 *   r_<mk>_<i>        Ergebnis-Eingabe (mk = Spielschlüssel "m12", i = Index im Rohergebnis)
 *   e_t<ti>_<team>    Entscheid bei Gleichstand (Rang aus Siebenmeterwerfen, Los …)
 *   o_<key>           berechnetes Feld; key stammt aus jtCells(T, res, "t<ti>_")
 */
import coreSrc from '../engine/core/standings-core.js?raw';
import type { CoreTournament } from '../engine/core/standings-core';

/** Kern-Beschreibung plus Anzahl der Eingabefelder je Spiel. */
export interface PdfCoreTournament extends CoreTournament {
  nf: number;
}

export const inputName = (mk: string, i: number) => `r_${mk}_${i}`;
export const manualName = (ti: number, team: number) => `e_t${ti}_${team}`;
export const calcName = (key: string) => `o_${key}`;

/** Nur Ziffern zulassen (läuft bei jedem Tastendruck; greift in Acrobat und Firefox). */
export const KEYSTROKE_JS = 'if(!event.willCommit){event.rc=/^[0-9]*$/.test(event.change);}';
/**
 * Beim Bestätigen einer Eingabe: Nicht-Ziffern abweisen, sonst neu rechnen lassen.
 * Die PDF-Ansicht von Chrome führt die Tastatur-Aktion zwar aus, übergeht aber deren Ablehnung –
 * dort fängt erst diese Prüfung Buchstaben ab (das Feld springt auf den alten Wert zurück).
 */
export const VALIDATE_JS = 'if(/[^0-9]/.test(""+event.value)){event.rc=false;try{app.alert("Bitte nur Ziffern eintragen.");}catch(e){}}else{JT_dirty=true;}';
export const calcJs = (key: string) => `event.value=JT_v("${key}");`;

/** Kern für das PDF: Kommentare, "export" und Einrückung entfernen – die Logik bleibt unverändert. */
export function coreForPdf(src: string = coreSrc): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^export\s+/gm, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .join('\n');
}

/** Nicht-ASCII als \uXXXX schreiben, damit jeder Viewer das Skript gleich liest. */
export function asciiJs(s: string): string {
  return s.replace(/[^\x20-\x7e\n]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

const GLUE = `
var JT_DOC = this;
var JT_cache = null;
var JT_time = 0;
var JT_dirty = true;
function JT_num(name) {
var f = JT_DOC.getField(name);
if (!f) return null;
var s = f.valueAsString;
if (s === undefined || s === null) s = f.value;
if (s === undefined || s === null) return null;
s = ('' + s).replace(/\\s+/g, '');
if (s === '') return null;
var n = Number(s);
return n === n ? n : null;
}
function JT_reader(n) {
return function (k) {
var a = [], i;
for (i = 0; i < n; i++) a.push(JT_num('r_' + k + '_' + i));
return a;
};
}
function JT_man(ti, T) {
var m = {}, i, v;
for (i = 0; i < T.tn.length; i++) {
v = JT_num('e_t' + ti + '_' + i);
if (v !== null && v > 0) m[i] = v;
}
return m;
}
function JT_compute() {
var c = {}, ti, T, res, part, k;
for (ti = 0; ti < JT_CFG.length; ti++) {
T = JT_CFG[ti];
res = jtResolve(T, JT_reader(T.nf), JT_man(ti, T));
part = jtCells(T, res, 't' + ti + '_');
for (k in part) { if (part.hasOwnProperty(k)) c[k] = part[k]; }
}
return c;
}
function JT_v(key) {
var now = (new Date()).getTime();
if (!JT_cache || JT_dirty || now - JT_time > 250 || now < JT_time) {
JT_cache = JT_compute();
JT_time = (new Date()).getTime();
JT_dirty = false;
}
var v = JT_cache[key];
return v === undefined || v === null ? '' : v;
}
`;

export function buildDocScript(cfgs: PdfCoreTournament[]): string {
  return asciiJs(`${coreForPdf()}\nvar JT_CFG = ${JSON.stringify(cfgs)};\n${GLUE.trim()}\n`);
}

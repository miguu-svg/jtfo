# Spielstand – Der Turnierplaner

Turniere anlegen, planen und leiten – für Vereine, Schulen, Betriebs- und Freizeitturniere.
Ein bis vier Turniere an einem Tag in einer Halle: Die App verzahnt die Spiele auf den Feldern,
prüft Zeitfenster und Pausen, rechnet Auswege bei Zeitnot durch, zeigt Ergebnisse live auf Handys
und Bildschirmen und erzeugt Spielpläne, Schiedsrichterkarten, Kabinenschilder und Protokolle.

Regeln je Sportart sind frei einstellbar. Als Vorlage liegt „Jugend trainiert für Olympia &
Paralympics, Brandenburg 2026/27" bei: Werte, Klassen und Wertung nach der Broschüre
*Schulsport im Land Brandenburg, Schuljahr 2026/2027* (Stand 18.09.2026,
[bildungsserver.berlin-brandenburg.de/jtfo](https://bildungsserver.berlin-brandenburg.de/jtfo)).

Alles läuft im Browser. Es gibt keinen Server und keine Datenübertragung; Schriften liegen im Bundle.

## Starten

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

`dist/` ist eine statische Seite mit relativen Pfaden. Sie läuft von jedem Webspace, von einem
Schulserver oder direkt von einem Laptop in der Halle.

## Ablauf in vier Schritten

1. **Halle und Tagesrahmen** – Datum, Halle, Felder, Hallenzeit, Aufbau, Eröffnung, Siegerehrung,
   Abbau, Puffer; ein bis vier Turniere anlegen. Beim ersten Besuch erklärt eine kurze Einführung
   in Slides die App; Beispiele und Vorlagen stehen auf der letzten Slide und im Menü „Beispiel laden".
2. **Sportarten, Klassen, Teams** – Regelwerk wählen (Standard oder Vorlage), Mannschaften eintragen
   oder auslosen, Spielmodus wählen, Regelwerte prüfen und anpassen.
3. **Planung und Konfliktprüfung** – Zeitstrahl, Raster, Liste; Smart-Check mit durchgerechneten
   Vorschlägen; Pausen je Mannschaft.
4. **Vorschau und PDF** – Ergebnisse eintragen oder simulieren, Tabellen live, interaktives PDF
   oder Druck-PDF, Live-Modus mit QR-Code fürs Handy.

## Architektur

```
src/
  engine/
    types.ts            gemeinsames Datenmodell
    rules/standard.ts   allgemeines Regelwerk: übliche Werte je Sportart, freie Klassen
    rules/jtfo.ts       Vorlage Jugend trainiert (Brandenburg 2026/27): Module, Klassen, Fundstellen
    rules/rulesets.ts   Verzeichnis der Regelwerke
    rules/index.ts      Regeln auflösen: Regelwerk + Sportart + Klasse + eigene Anpassungen
    formats.ts          Spielmodus -> Staffeln, Spiele, Platzierungen
    core/standings-core.js   Wertungs-Kern in ES5 (App UND PDF nutzen dieselbe Datei)
    plan.ts             verbindet Eingaben, Regeln, Struktur und Kern
    scheduler.ts        Belegung der Halle für 1-4 Turniere
    smartcheck.ts       Prüfungen und durchgerechnete Vorschläge
    simulate.ts         plausible Zufallsergebnisse zum Testen
    presets.ts          Beispiele
  pdf/                  PDF-Erzeugung mit pdf-lib (Formularfelder + eingebettetes JavaScript)
  state/store.tsx       Zustand, Speichern im Browser, Rückgängig und Wiederholen
  ui/                   vier Schritte, Zeitstrahl, Tabellen
tests/                  Wertung, Spielmodi, Zeitplanung, PDF, Live-Abgleich, Rückgängig
```

**Stack:** TypeScript, React 19, Vite, Tailwind CSS 4, pdf-lib, Vitest. Schriften (Geist, Big Shoulders Display) liegen im Bundle.

### Regelwerke: Standard und Vorlagen

Jedes Turnier hat ein Regelwerk (`TournamentCfg.ruleset`). Ein Regelwerk enthält je Sportart
Spielzeit, Pausen, Punkte, Wertungsreihenfolge, Hinweise und – bei Vorlagen – Klassen und den
Rahmen der Ausschreibung. Jeder Wert trägt seine Herkunft:

- `standard` – üblicher Wert der Sportart im allgemeinen Regelwerk, anpassbar.
- `broschuere` – steht so in der Ausschreibung einer Vorlage, mit Abschnitt.
- `pruefbar` – die Ausschreibung legt nichts fest; die App setzt einen üblichen Wert und markiert
  ihn mit „vor Ort prüfen".

| Regelwerk | Datei | Klassen | Herkunft |
|---|---|---|---|
| Allgemein (Standard für neue Turniere) | `rules/standard.ts` | frei, mit Vorschlägen | `standard` |
| Jugend trainiert für Olympia & Paralympics, Brandenburg 2026/27 | `rules/jtfo.ts` | laut Broschüre, mit Jahrgängen | `broschuere` / `pruefbar` |

Jeder Wert lässt sich je Turnier überschreiben (Schritt 2). Geänderte Werte erscheinen als
„geändert" samt Ausgangswert und lassen sich einzeln zurücksetzen. Ein neues Regelwerk (anderes
Bundesland, ein Verband, ein Vereinspokal) ist eine weitere Datei nach dem Muster von
`standard.ts` oder `jtfo.ts` plus ein Eintrag in `rulesets.ts`.

Gespeicherte Pläne und Live-Stände aus der Zeit vor den Regelwerken haben kein Regelwerk; sie
werden beim Laden der Vorlage Jugend trainiert zugeordnet, nach der sie geplant wurden.

### Wertungs-Kern

`core/standings-core.js` ist bewusst in ES5 geschrieben. Die App importiert die Datei, und das
interaktive PDF bettet sie unverändert als Dokument-JavaScript ein. Tabellen in App und PDF kommen
so aus derselben Logik; ein Test führt das PDF-JavaScript in einer nachgebauten Acrobat-Umgebung aus
und vergleicht Feld für Feld.

Die Wertungsreihenfolge ist eine Liste von Kriterien. Jedes Kriterium teilt nur die Teams weiter
auf, die nach allen vorherigen gleichauf liegen. Kriterien des direkten Vergleichs rechnen nur mit
den Spielen dieser Teams untereinander. Bleibt am Ende ein Gleichstand, verlangt die App den
Entscheid der Turnierleitung (Siebenmeterwerfen, Entscheidungsschießen, Los) als Eingabe.

### Zeitplanung

Gierige Listenplanung: Es wird immer das Spiel eingeplant, das am frühesten beginnen kann. Harte
Bedingungen sind Feldbelegung (auch über mehrere Felder), Mindestpause je Mannschaft,
Rundenreihenfolge je Staffel und die Abhängigkeiten der Finalrunde. Bei Gleichstand entscheiden
Rundentreue, Wartezeit und Abwechslung der Turniere. „Reihenfolge optimieren" probiert einige
hundert Varianten dieser Gewichte und nimmt die beste.

### Smart-Check

Der Smart-Check ist ein Regelwerk plus Suche, kein Sprachmodell. Er erzeugt Kandidaten (Querfelder,
kürzere Wechselzeit, kürzere Spielzeit, anderer Modus, früherer Beginn …), plant jeden Kandidaten
wirklich durch und zeigt nur Vorschläge mit belegter Wirkung: neues Ende, gesparte Minuten, passt
oder passt nicht. Vorschläge, die einen Regelwert ändern, sind gekennzeichnet.

## Gestaltung: „Hallenlicht"

Die App plant Hallen, also ist die Halle das Gestaltungsprinzip: Spielfelder mit den echten Linien je
Sportart, davor weiches Flutlicht in den fünf olympischen Farben. Ringe und offizielle Logos kommen
nicht vor, nur die Farben.

- **Farbe:** Weiß bzw. Nachtblau als Grund, fein abgestufte Neutraltöne. Gelb ist der einzige Akzent und
  markiert die nächste Aktion. Blau, Rot, Grün und Schwarz sind die Leibchenfarben der bis zu vier
  Turniere, also Datenfarben. Helles und dunkles Schema, umschaltbar oder nach System.
- **Schrift:** Big Shoulders Display für Überschriften und Zahlen (Anzeigetafel), Geist für Text.
- **Ebenen:** Glas mit Hintergrundunschärfe nur für Schwebendes (Kopfleiste, Fußleiste, Aufklappmenüs,
  Befehlspalette). Formulare und Tabellen liegen auf deckenden Flächen.
- **Bewegung:** feste Dauer- und Federwerte, animiert werden nur `transform` und `opacity`.
  Schrittwechsel laufen über die View Transitions API (das Leibchen wandert mit), Inhalte gleiten beim
  Scrollen ein, „Bewegung reduzieren" schaltet alles ab.
- **Bausteine** (`src/ui/kit.tsx`, `src/ui/fx.tsx`): Aufklappmenü mit Tastaturbedienung, Regler,
  Umschalter mit gleitendem Griff, Schalter, Karten mit Lichtkegel, Fortschrittsring, Häkchen, Konfetti.
- **Spielfelder** (`src/ui/Courts.tsx`): maßstäbliche Zeichnungen für alle sechs Sportarten, in der
  Hallenansicht, je Turnier und in „Halle live" mit Zeitregler.
- **Befehlspalette:** Strg/Cmd+K springt zu Schritten, Turnieren, Beispielen und zum Export.
- **Rückgängig und Wiederholen:** Jede Änderung am Turnier ist ein eigener Schritt (Tippen im selben
  Feld zählt als einer). Zurück mit Strg/Cmd+Z oder dem Knopf in der Fußleiste, wieder vor mit
  Strg+Y bzw. Umschalt+Cmd+Z. Der Knopf nennt, was er zurücknimmt („Rückgängig: Ergebnis").

Alle Farben, Radien, Schatten und Bewegungswerte stehen als CSS-Variablen in `index.html`.

## Live-Modus: Ergebnisse aufs Handy

Zuschauerinnen, Zuschauer und Mannschaften scannen einen QR-Code und sehen auf dem eigenen Handy,
was gerade läuft, alle Ergebnisse und die Tabellen. Eine reine Browser-Seite kann ihren Stand nicht
an andere Geräte weitergeben; dafür gibt es zwei Wege.

### Online über Vercel

Das Repository ist für Vercel eingerichtet (`vercel.json`): Vercel baut die App mit `npm run build`
und stellt die Live-API als Function unter `/api/live/:code` bereit (`api/live/[code].js`, Region
Frankfurt). Der Stand liegt im Vercel Runtime Cache; es braucht keine Datenbank und keine Schlüssel.
Handys brauchen nur Internet, nicht das WLAN der Halle.

- Der Runtime Cache ist flüchtig. Die App der Turnierleitung sendet deshalb alle zwei Minuten ein
  Lebenszeichen, das einen verlorenen Eintrag wiederherstellt. Das Gerät muss dafür mit offener
  Seite online bleiben.
- Gleiche Leseanfragen beantwortet das CDN vier Sekunden lang selbst; das schont die Function bei
  vielen Handys.
- Jeder Push auf `main` wird automatisch neu veröffentlicht.

### Im Hallen-WLAN ohne Internet

Dafür liegt ein kleiner Server ohne Abhängigkeiten bei.

```bash
npm run build
```

```bash
npm run live
```

Der Server liefert die App aus und nennt beim Start die Adresse im WLAN. Die Turnierleitung öffnet
diese Adresse am Laptop, schaltet in Schritt 4 „Live" ein und zeigt den QR-Code (groß am Bildschirm
oder als Aushang-PDF). Handys im selben WLAN oder Hotspot rufen den Stand alle zehn Sekunden ab.

- Übertragen werden Titel, Datum, Halle, Mannschaftsnamen, Spielplan und Ergebnisse. Das Feld
  „Ausrichter" bleibt auf dem Gerät.
- Jede Übertragung hat einen zufälligen sechsstelligen Code und einen Schreibschlüssel, der das
  Gerät der Turnierleitung nicht verlässt. Einträge verfallen nach 24 Stunden.
- Die Handy-Ansicht rechnet Tabellen und Platzierungen mit demselben Wertungs-Kern wie die App.
- Ohne Live-Server (zum Beispiel als eingebettete Seite) zeigt die App eine Vorschau der
  Handy-Ansicht und erklärt die Einrichtung.

Dateien: `server/live-server.mjs`, `server/live-api.mjs`, `api/live/[code].js`, `src/live/`.

## Dokumente zum Drucken

Schritt 4 erzeugt neben dem Turnierplan-PDF vier Dokumente (`src/pdf/docs/`), alle auf dem Gerät:

| Dokument | Inhalt |
| --- | --- |
| Spielplan auf einer Seite | Alle Spiele mit Zeit, Feld und Ergebniskästchen, eingepasst auf ein A4-Blatt (hoch oder quer). Spalten und Schriftgröße wählt das Programm; erst ab sehr vielen Spielen gibt es eine zweite Seite. |
| Schiedsrichterkarten | Vier Karten je Blatt, eine je Spiel: Ergebnisfelder passend zur Sportart, Sieger, Unterschrift, Felder für Schule und Rückennummer der besten Spielerin / des besten Spielers (bei Handball und Fußball auch Torwart). Läuft der Live-Modus, steht ein QR-Code zur Abstimmung auf jeder Karte. |
| Kabinenschilder | Ein Blatt quer je Mannschaft mit großem Schulnamen und, falls hochgeladen, dem Logo der Schule. Logos bleiben im Browser (`src/ui/logos.ts`). |
| Abschlussprotokoll | Endplatzierung, Abschlusstabellen, alle Ergebnisse, Auszeichnungen aus der Abstimmung, besondere Vorkommnisse, Unterschriften. Unvollständige Turniere sind gekennzeichnet. |

## Vollbild, Helfer am Feld, Abstimmung

Alle drei hängen am Live-Modus (siehe oben) und kommen über die Adresse:

| Adresse | Ansicht |
| --- | --- |
| `?screen=local` | Vollbild für Beamer oder Fernseher am selben Rechner. Liest den Stand direkt aus dem Browser, braucht keinen Server und kein Internet. Öffnet sich als eigenes Fenster für den zweiten Bildschirm. |
| `?screen=CODE` | Dasselbe auf einem anderen Gerät, gespeist vom Live-Server. |
| `?helfer=CODE` | Helferinnen und Helfer melden Zwischen- und Endstände ihres Feldes. Zugang mit der sechsstelligen PIN aus dem Live-Kasten. |
| `?vote=CODE&m=12` | Abstimmung: Schule und Rückennummer für die beste Spielerin / den besten Spieler und den Torwart. Eine Stimme je Gerät und Spiel, änderbar. |
| `?live=CODE` | Handy-Ansicht für Zuschauer (wie bisher), zeigt jetzt auch laufende Zwischenstände. |

Spielstände und Stimmen landen in einem Eingangskorb auf dem Live-Server; die App der Turnierleitung
holt ihn alle fünf Sekunden ab und übernimmt die Einträge. Sie bleibt damit die einzige Quelle für
Tabellen und Platzierungen – und muss dafür geöffnet und online sein. Ein Zwischenstand zählt nicht
für die Tabelle; erst der bestätigte Endstand wird zum Ergebnis.

## Startseite

`#start` zeigt die Startseite mit Erklärfilm und Scroll-Erzählung (`src/ui/Landing.tsx`,
`src/ui/landing/`), `#planer` den Planer. Ohne Zusatz sehen neue Geräte die Startseite; wer den
Planer schon benutzt hat, landet direkt darin.

## Vorlage Jugend trainiert: Regel- und Wertungsmatrix

Gilt für Turniere mit dem Regelwerk „Jugend trainiert für Olympia (Brandenburg 2026/27)".

| Sportart | Abschnitt | Spielzeit | Punkte | Wertungsreihenfolge |
|---|---|---|---|---|
| Badminton | 2.1 | 2 Gewinnsätze; Vorrunde bis 15, sonst bis 21 (B) · Dauer je Begegnung geschätzt (P) | gewonnene Begegnungen (B) | Punkte, Spieldifferenz, Satzdifferenz, Spielpunktdifferenz, direkter Vergleich (B) |
| Basketball | 2.2.2 | 2 x 10 min, Pause 2 min, Verlängerung 3 min (B) | Sieg 2, Niederlage 0 (P) | Wertungspunkte, weniger Spiele, Punkte direkt, Korbdifferenz direkt, Korbdifferenz gesamt, erhaltene bzw. erzielte Körbe (B, § 42 DBB-SO) |
| Handball | 2.8 | Vorrunde 2 x 10 min, Finalrunde 2 x 15 min, Pause 2 min (B) | 2 / 1 / 0 (P) | Punkte, Punkte direkt, Tordifferenz direkt, Tore direkt, Tordifferenz gesamt, Tore gesamt, Siebenmeterwerfen (B) |
| Zweifelderball | 2.18 | bis alle abgeworfen sind (B) · Zeitlimit 8 min zur Planung (P) | 2 / 1 / 0 (P) | Punkte, direkter Vergleich, Differenz kleine Punkte direkt, erneuter direkter Vergleich, kleine Punkte direkt, Los (B) |
| Fußball U17/U15 | 2.4.2 | nicht festgelegt · 2 x 10 min (P) | 3 / 1 / 0 (P) | Punkte, direkter Vergleich, Tordifferenz, Tore, Entscheidungsschießen (B) |
| Fußball U13 | 2.4.3 | nicht festgelegt (P) | 3 / 1 / 0 (P) | Punkte, direkter Vergleich, Tordifferenz direkt, Tore direkt, Technikteil / Torschuss / Neunmeter / Los (B) |
| Volleyball | 2.17 | 2 Gewinnsätze bis 25, 3. Satz bis 15; Vorrunde um 5 Punkte kürzbar (B) · Dauer geschätzt (P) | Sieg 2:0 (P) | Punktverhältnis, Satzdifferenz, gewonnene Sätze, Balldifferenz, gewonnene Bälle, Direktvergleich (B) |

(B) = Broschüre, (P) = prüfbar. Für alle Sportarten gilt: Mindestpause und Wechselzeit nennt die
Broschüre nicht (P). Ab sechs Mannschaften sieht Abschnitt 2 zwei Staffeln mit Halbfinals vor;
für Kreisfinals entscheiden die Koordinatorinnen und Koordinatoren über den Modus (1.3.1), deshalb
sind alle Modi wählbar.

Klassen, die die Broschüre für eine Sportart nicht ausschreibt (zum Beispiel U12), lassen sich frei
benennen. Sie bekommen die Werte der Sportart aus der Vorlage und einen Hinweis.

## PDF

- **Zum Ausfüllen am Gerät:** Formularfelder für jedes Ergebnis. Tabellen, Finalrunden-Paarungen und
  Endplatzierung rechnen in Adobe Acrobat Reader sowie in den PDF-Ansichten von Chrome, Edge und
  Firefox automatisch. Andere Programme (Vorschau am Mac, viele Tablet-Apps) zeigen die Felder,
  rechnen aber nicht; der Ausgangsstand steht trotzdem korrekt im Dokument.
- **Zum Drucken:** Kästchen für Ergebnisse, leere Rangtabellen, Kreuztabellen, Finalrunde,
  Endplatzierung, Regel- und Wertungshinweise.

## Grenzen

- Die Rangfolge ist für Gruppen mit einfacher Runde und Rückrunde geprüft; bei Rückrunden zählt der
  direkte Vergleich über beide Spiele.
- Badminton wird als Begegnung mit Summen erfasst (Spiele, Sätze, Spielpunkte), nicht Spiel für
  Spiel. Fußball U13: Das Endergebnis wird einschließlich des Startstands aus dem Technikteil
  eingetragen.
- Wartezeiten der Finalrunde sind nicht je Mannschaft ausgewiesen, weil die Gegner erst nach den
  Tabellen feststehen.
- Schiedsgericht und Kampfgericht werden nicht eingeteilt.

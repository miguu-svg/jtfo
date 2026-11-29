# Marke „Spielstand – Der Turnierplaner"

Arbeitsstand, der Name ist noch nicht endgültig. Die Bildmarke kommt ohne Namen aus und bleibt
gleich, falls die Seite am Ende nur „Der Turnierplaner" heißt.

Spielstand ist ein Werkzeug für alle, die Turniere anlegen, planen und leiten: Vereine, Schulen,
Firmen, Freizeitrunden, in der Halle und draußen. Die Marke ist an keinen Wettbewerb und keinen
Verband gebunden. Vorlagen für bestimmte Wettbewerbe (zum Beispiel „Jugend trainiert") sind Spielmodi
in der Anwendung und tauchen weder im Logo noch in den Markenfarben auf.

## Das Zeichen: „Klappziffer"

Ein großes S als Fallblatt-Ziffer, wie auf einer Anzeigetafel: Das Blatt ist an der Klappkante geteilt,
die obere Hälfte etwas heller, links und rechts sitzen die Achsen in Orange. Das S steht für Spielstand,
die Klappe für den Moment, in dem ein Stand umspringt.

Warum dieses Zeichen:

- **Keine Hantel-Form.** Das bisherige Zeichen („Die Tafel": zwei Felder mit Doppelpunkt) wirkte klein
  wie eine Hantel. Die Klappziffer ist ein geschlossener Körper ohne schwere Enden.
- **Passt zu jeder Sportart.** Kein Ball, kein Spielfeld einer bestimmten Sportart.
- **Greift die Anwendung auf.** Die Live-Ansicht lässt Ziffern bei jedem Tor umklappen; das Zeichen ist
  genau so eine Ziffer.
- **Steht nicht in Konkurrenz zu Vereinswappen.** Auf Urkunden und Aushängen bleibt das Wappen des
  Ausrichters das Hauptzeichen.

Es gibt zwei Formen:

| Form | Einsatz |
| --- | --- |
| **Kachel** (quadratisch, Achsen als Stege am Rand) | App-Symbol, Favicon, Handy- und Vollbild-Ansichten, Fußzeilen der Dokumente, Profilbild, alles unter 48 px |
| **Fallblatt** (frei stehend, Achsen stehen über) | neben der Wortmarke (Kopfleisten, Quer- und Hochformat), große Darstellungen |

## Dateien

| Datei | Einsatz |
| --- | --- |
| `logo-horizontal.svg` | Standard: Fallblatt mit Wortmarke, Kopfleiste, Dokumente, heller Grund |
| `logo-horizontal-dark.svg` | dunkler Grund (Vollbild-Anzeige, dunkles Design) |
| `logo-stacked.svg`, `logo-stacked-dark.svg` | hohe Formate: Aushang, Titelfolie, Titelseite |
| `logo-fallblatt.svg`, `logo-fallblatt-dark.svg` | Fallblatt allein, frei stehend |
| `logo-mark.svg`, `logo-mark-dark.svg` | Kachel allein: App-Symbol, Profilbild, enge Stellen |
| `logo-mono.svg` | einfarbig schwarz: Stempel, Fax, Schwarzweißdruck |
| `favicon.svg` | Browser-Tab; wechselt im dunklen Schema auf die türkise Kachel |
| `png/` | Rasterfassungen mit transparentem Grund (Kachel 512/1024, Fallblatt 1024, quer 1600, hoch 1200) für Programme ohne SVG, zum Beispiel PowerPoint |

Alle Dateien sind reine Vektoren; die Schrift ist in Pfade umgewandelt (Big Shoulders Display 800 für
das S und den Namen, Geist 600 für die Zusatzzeile). Die Geometrie der Bildmarke steht zusätzlich in
`src/brandMarkShape.ts`; App (`src/ui/kit.tsx`) und Druck (`src/pdf/brandMark.ts`) zeichnen daraus
dieselbe Marke. Neu erzeugt werden alle Fassungen gemeinsam aus einem Skript, nicht einzeln von Hand.

## Farben

Nacht und Kreide tragen die Fläche, Türkis ist die Markenfarbe, Orange der Akzent für Live, Hinweise und
die Achsen der Klappziffer. Werte wie in `index.html`.

| Name | Wert | Einsatz | Kontrast |
| --- | --- | --- | --- |
| Nacht | `#0B1320` | Karte der Bildmarke (hell), Text, dunkle Flächen | auf Weiß 18,6:1 |
| Tiefnacht | `#060B14` | Seitengrund im dunklen Design | Kreide darauf 17,8:1 |
| Kreide / Papier | `#F1F4F6` / `#FFFFFF` | Ziffer der Bildmarke (hell), helle Flächen, Seitengrund | |
| Türkis | `#22DDBE` | Markenfarbe, Hauptaktion, Karte der Bildmarke (dunkel); auf hell nur als Fläche mit Nacht darauf | Nacht darauf 10,8:1 |
| Türkis tief | `#00756A` | Text und Linien in Türkis auf hellem Grund, „läuft", „gewertet" | auf Weiß 5,6:1 |
| Orange | `#F26A1B` | Achsen der Bildmarke, Live-Markierung, Akzentflächen | Nacht darauf 6,1:1 |
| Orange tief / hell | `#B8400E` / `#FF7A33` | Text in Orange auf hellem bzw. dunklem Grund | auf Weiß 5,6:1 / auf Tiefnacht 7,6:1 |
| Schiefer | `#46536B` | Zusatzzeile, Nebentext auf hell | auf Weiß 7,8:1 |
| Nebel | `#A8B5C7` | Zusatzzeile, Nebentext auf dunkel | auf Tiefnacht 9,5:1 |
| Konflikt | `#C4313F` / `#FF8B93` | Konflikt, Fehler; immer mit Wort oder Zeichen | 5,4:1 / 8,8:1 |

Bildmarke im Einzelnen: hell Karte Nacht, obere Blatthälfte `#1A2840`, Ziffer Kreide; dunkel Karte
Türkis, obere Blatthälfte `#5BE9D1`, Ziffer Nacht; Achsen in beiden Fällen Orange.

Kennfarben für bis zu vier Turniere (nur zum Unterscheiden, nie im Logo; jedes Turnier trägt zusätzlich
seine Nummer): Ozean `#1D5FBF` / `#7FB2FF`, Beere `#B4236B` / `#FF7EB6`, Flieder `#6D4FE0` / `#B8ABFF`,
Graphit `#4B5563` / `#C5CEDB` (hell / dunkel).

Orange trägt keinen kleinen Text auf Weiß; dafür gilt Orange tief.

## Schutzzone und Mindestgröße

- Schutzzone: rundum ein Viertel der Kartenbreite. Dort steht nichts.
- Kachel: mindestens 16 px am Bildschirm, 4 mm im Druck. Darunter keine Bildmarke.
- Fallblatt allein: mindestens 24 px hoch am Bildschirm, 6 mm im Druck; kleiner die Kachel nehmen.
- Mit Wortmarke: mindestens 120 px Breite am Bildschirm, 30 mm im Druck. Darunter entfällt die
  Zusatzzeile, darunter die Wortmarke.

## Richtig

- Auf dunklem Grund die `-dark`-Fassung nehmen (Karte in Türkis), sonst verschwindet die Karte.
- Auf Fotos und farbigen Flächen die Standardfassung mit dunkler Karte.
- Einfarbig nur schwarz oder weiß (`logo-mono.svg`).

## Falsch

- Karte und Schrift verzerren, drehen, neigen oder mit Schatten und Verläufen versehen.
- Das S durch eine Zahl oder einen anderen Buchstaben ersetzen, den Spalt schließen oder die Achsen
  umfärben.
- Die Wortmarke in einer anderen Schrift nachbauen.
- Das Zeichen mit Logos oder Farbreihen von Verbänden und Wettbewerben kombinieren (olympische Ringe,
  „Jugend trainiert" und andere). Der Bezug zu einem Wettbewerb steht im Text, nicht im Logo.

## Maße

Raster 512. Kachel: 512 × 512, Radius 112; Spalt 26 hoch auf Mitte 256; S 380 hoch, mittig; Achsen
64 × 26 an beiden Rändern. Fallblatt: Karte 340 × 444 bei x = 86, y = 34, Radius 54; Spalt 16 auf
Mitte 256; S 318 hoch; Achsen 44 × 22, Radius 11, stehen 18 über die Karte hinaus.

# Marke „Spielstand – Der Turnierplaner"

Arbeitsstand, der Name ist noch nicht endgültig. Die Bildmarke kommt ohne Namen aus und bleibt
gleich, falls die Seite am Ende nur „Der Turnierplaner" heißt.

Spielstand ist ein Werkzeug für alle, die Turniere anlegen, planen und leiten: Vereine, Schulen,
Firmen, Freizeitrunden. Die Marke ist an keinen Wettbewerb und keinen Verband gebunden. Vorlagen für
bestimmte Wettbewerbe (zum Beispiel „Jugend trainiert") sind Spielmodi in der Anwendung und tauchen
weder im Logo noch in den Markenfarben auf.

## Das Zeichen

Eine Kachel mit zwei Anzeigefeldern und dem Doppelpunkt dazwischen: ein Spielstand, wie er auf jeder
Anzeigetafel steht. Die Felder sind leer, weil das Ergebnis erst im Turnier entsteht.

## Dateien

| Datei | Einsatz |
| --- | --- |
| `logo-horizontal.svg` | Standard: Kopfleiste, Dokumente, heller Grund |
| `logo-horizontal-dark.svg` | dunkler Grund (Vollbild-Anzeige, dunkles Design) |
| `logo-stacked.svg`, `logo-stacked-dark.svg` | hohe Formate: Aushang, Kabinenschild, Titelseite |
| `logo-mark.svg`, `logo-mark-dark.svg` | Bildmarke allein: App-Symbol, Profilbild, enge Stellen |
| `logo-mono.svg` | einfarbig schwarz: Stempel, Fax, Schwarzweißdruck |
| `favicon.svg` | Browser-Tab; kräftigere Punkte, wechselt im dunklen Schema auf die Kachel in Anstoß |

Alle Dateien sind reine Vektoren; die Schrift ist in Pfade umgewandelt (Big Shoulders Display 800 für
den Namen, Geist 600 für die Zusatzzeile).

## Farben

Hauptakzent ist ein warmes Gelb-Orange, „Anstoß": die Farbe von Anzeigetafel und Flutlicht. Es ist
ein eigener Ton, wärmer als das olympische `#FCB131`, und tritt nie in einer fünfteiligen Farbreihe
auf. Türkis ist die Zweitfarbe und steht für alles, was gerade live ist.

| Name | Wert | Einsatz | Kontrast |
| --- | --- | --- | --- |
| Anstoß | `#FFB224` | Doppelpunkt, Hauptaktion, Flächen mit Text in Nacht; im Dunklen auch als Text | Nacht darauf 10,3:1 |
| Anstoß tief | `#8F5200` | Text und Linien in Anstoß auf hellem Grund | auf Weiß 6,2:1 |
| Türkis tief | `#00756A` | „läuft", Live, auf hell | auf Weiß 5,6:1 |
| Türkis hell | `#22DDBE` | „läuft", Live, auf dunkel | auf Tiefnacht 11,4:1 |
| Nacht | `#0B1320` | Kachel, Text, dunkle Flächen | auf Weiß 18,6:1 |
| Tiefnacht | `#060B14` | Seitengrund im dunklen Design | Kreide darauf 17,8:1 |
| Papier / Kreide | `#FFFFFF` / `#F1F4F6` | Anzeigefelder, helle Flächen, Seitengrund | |
| Schiefer | `#46536B` | Zusatzzeile, Nebentext auf hell | auf Weiß 7,8:1 |
| Nebel | `#A8B5C7` | Zusatzzeile, Nebentext auf dunkel | auf Tiefnacht 9,5:1 |
| Konflikt | `#C4313F` / `#FF8B93` | Konflikt, Fehler; immer mit Wort oder Zeichen | 5,4:1 / 8,8:1 |

Zustände: „läuft" Türkis mit Punkt, „gewertet" Schiefer bzw. Nebel mit Haken, „Konflikt" Rot mit
Ausrufezeichen.

Kennfarben für bis zu vier Turniere (nur zum Unterscheiden, nie im Logo; jedes Turnier trägt zusätzlich
seine Nummer): Ozean `#1D5FBF` / `#7FB2FF`, Beere `#B4236B` / `#FF7EB6`, Türkis `#0F766E` / `#3FE0C5`,
Graphit `#4B5563` / `#C5CEDB` (hell / dunkel).

Anstoß trägt nie Text auf Weiß (1,8:1); dafür gilt Anstoß tief. Auf Anstoß steht immer Nacht.

## Schutzzone und Mindestgröße

- Schutzzone: rundum die Breite eines Anzeigefelds (ein Viertel der Kachel). Dort steht nichts.
- Bildmarke: mindestens 16 px am Bildschirm, 5 mm im Druck. Unter 24 px `favicon.svg` verwenden.
- Mit Wortmarke: mindestens 120 px Breite am Bildschirm, 30 mm im Druck. Darunter entfällt die
  Zusatzzeile, darunter die Wortmarke.

## Richtig

- Auf dunklem Grund die `-dark`-Fassung nehmen (Kachel in Anstoß), sonst verschwindet die Kachel.
- Auf Anstoß und auf Fotos die Standardfassung mit dunkler Kachel.
- Einfarbig nur schwarz oder weiß.

## Falsch

- Kachel und Schrift verzerren, drehen, neigen oder mit Schatten und Verläufen versehen.
- Die Felder mit Zahlen füllen oder den Doppelpunkt umfärben.
- Die Wortmarke in einer anderen Schrift nachbauen.
- Das Zeichen mit Logos oder Farbreihen von Verbänden und Wettbewerben kombinieren (olympische Ringe,
  „Jugend trainiert" und andere). Der Bezug zu einem Wettbewerb steht im Text, nicht im Logo.

## Maße

Bildmarke im Raster 512: Kachel Radius 112; Felder 132 × 288 bei x = 64 und x = 316, Radius 30;
Punkte 68 × 68, Abstand 48, Radius 16 (Favicon: 80 × 80, Abstand 44).

## Noch offen

Die Anwendung selbst nutzt heute noch ein anderes Farbschema und ein anderes Zeichen in der
Kopfleiste. Die Umstellung auf diese Palette ist der nächste Schritt.

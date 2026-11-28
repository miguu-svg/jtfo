# Marke „Spielstand – Der Turnierplaner"

Arbeitsstand, der Name ist noch nicht endgültig. Die Bildmarke kommt ohne Namen aus und bleibt
gleich, falls die Seite am Ende nur „Der Turnierplaner" heißt.

## Das Zeichen

Eine Kachel mit zwei Anzeigefeldern und dem Doppelpunkt dazwischen: ein Spielstand, wie er auf jeder
Hallentafel steht. Die Felder sind leer, weil das Ergebnis erst im Turnier entsteht.

## Dateien

| Datei | Einsatz |
| --- | --- |
| `logo-horizontal.svg` | Standard: Kopfleiste, Dokumente, heller Grund |
| `logo-horizontal-dark.svg` | dunkler Grund (Vollbild-Anzeige, dunkles Design) |
| `logo-stacked.svg`, `logo-stacked-dark.svg` | hohe Formate: Aushang, Kabinenschild, Titelseite |
| `logo-mark.svg`, `logo-mark-dark.svg` | Bildmarke allein: App-Symbol, Profilbild, enge Stellen |
| `logo-mono.svg` | einfarbig schwarz: Stempel, Fax, Schwarzweißdruck |
| `favicon.svg` | Browser-Tab; kräftigere Punkte, wechselt im dunklen Schema auf die gelbe Kachel |

Alle Dateien sind reine Vektoren; die Schrift ist in Pfade umgewandelt (Big Shoulders Display 800 für
den Namen, Geist 600 für die Zusatzzeile).

## Farben

| Name | Wert | Einsatz |
| --- | --- | --- |
| Nachtblau | `#0A0F1A` | Kachel, Text, dunkle Flächen (dunkles Design: `#060A12`) |
| Tafelgelb | `#FCB131` | Doppelpunkt, eine Hauptaktion je Ansicht, Hervorhebung |
| Papier | `#FFFFFF` / `#F3F5F9` | Anzeigefelder, helle Flächen |
| Schiefer | `#434E65` | Zusatzzeile, Nebentext auf hell |
| Nebel | `#A9B4C8` | Zusatzzeile, Nebentext auf dunkel |
| Turnierfarben | `#0072B5`, `#D91E3C`, `#00843F` | nur zur Unterscheidung der Turniere, nie im Logo |

Kontraste: Nachtblau auf Weiß 19,2:1, Gelb auf Nachtblau 10,5:1, Schiefer auf Weiß 8,4:1.
Gelb auf Weiß hat nur 1,8:1 und trägt deshalb nie Text; für gelben Text auf hell gilt `#855600` (6,3:1).

## Schutzzone und Mindestgröße

- Schutzzone: rundum die Breite eines Anzeigefelds (ein Viertel der Kachel). Dort steht nichts.
- Bildmarke: mindestens 16 px am Bildschirm, 5 mm im Druck. Unter 24 px `favicon.svg` verwenden.
- Mit Wortmarke: mindestens 120 px Breite am Bildschirm, 30 mm im Druck. Darunter entfällt die
  Zusatzzeile, darunter die Wortmarke.

## Richtig

- Auf dunklem Grund die `-dark`-Fassung nehmen (gelbe Kachel), sonst verschwindet die Kachel.
- Auf Gelb und auf Fotos die Standardfassung mit dunkler Kachel.
- Einfarbig nur schwarz oder weiß.

## Falsch

- Kachel und Schrift verzerren, drehen, neigen oder mit Schatten und Verläufen versehen.
- Die Felder mit Zahlen füllen oder den Doppelpunkt umfärben.
- Die Wortmarke in einer anderen Schrift nachbauen.
- Das Zeichen mit den olympischen Ringen oder dem Logo von „Jugend trainiert" kombinieren. Die Marke
  ist eigenständig; der Bezug zum Wettbewerb steht im Text, nicht im Logo.

## Neu erzeugen

Die Dateien entstehen aus den Schriften im Projekt (fontTools). Maße der Bildmarke im Raster 512:
Kachel Radius 112; Felder 132 × 288 bei x = 64 und x = 316, Radius 30; Punkte 68 × 68, Abstand 48,
Radius 16 (Favicon: 80 × 80, Abstand 44).

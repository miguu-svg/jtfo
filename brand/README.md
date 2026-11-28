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
| `favicon.svg` | Browser-Tab; kräftigere Punkte, wechselt im dunklen Schema auf die türkise Kachel |

Alle Dateien sind reine Vektoren; die Schrift ist in Pfade umgewandelt (Big Shoulders Display 800 für
den Namen, Geist 600 für die Zusatzzeile).

## Farben

Eine Hauptfarbe, die in keiner Verbands- oder Wettbewerbsreihe vorkommt: Türkis, wie es als
Hallenboden und als Leuchtanzeige vertraut ist.

| Name | Wert | Einsatz | Kontrast |
| --- | --- | --- | --- |
| Nacht | `#0B1320` | Kachel, Text, dunkle Flächen | auf Weiß 18,6:1 |
| Tiefnacht | `#060B14` | Seitengrund im dunklen Design | Kreide darauf 17,8:1 |
| Türkis hell | `#22DDBE` | Doppelpunkt, Akzent auf dunkel, Flächen mit Text in Nacht | auf Nacht 10,8:1 |
| Türkis tief | `#00756A` | Akzent auf hell: Schaltflächen mit weißer Schrift, Links | auf Weiß 5,6:1 |
| Papier / Kreide | `#FFFFFF` / `#F1F4F6` | Anzeigefelder, helle Flächen, Seitengrund | |
| Schiefer | `#46536B` | Zusatzzeile, Nebentext auf hell | auf Weiß 7,8:1 |
| Nebel | `#A8B5C7` | Zusatzzeile, Nebentext auf dunkel | auf Tiefnacht 9,5:1 |
| Flieder | `#6D4FE0` / hell `#B8ABFF` | Zweitfarbe: Hinweise „bitte prüfen", Finalrunde, Auszeichnungen | 5,5:1 / 9,7:1 |

Zustände: „läuft" Türkis mit Punkt, „gewertet" Schiefer mit Haken, „Konflikt" `#C4313F`
(hell, 5,4:1) bzw. `#FF8B93` (dunkel, 8,8:1), immer mit Wort oder Zeichen.

Kennfarben für bis zu vier Turniere (nur zum Unterscheiden, nie im Logo; weiße Schrift darauf):
Orange `#C2410C` (5,2:1), Beere `#B4236B` (6,2:1), Ozean `#1D5FBF` (6,1:1), Graphit `#4B5563` (7,6:1).
Im dunklen Design: `#FF9A5C`, `#FF7EB6`, `#7FB2FF`, `#C5CEDB`.

Türkis hell trägt keinen Text auf Weiß (1,7:1); dafür gilt Türkis tief.

## Schutzzone und Mindestgröße

- Schutzzone: rundum die Breite eines Anzeigefelds (ein Viertel der Kachel). Dort steht nichts.
- Bildmarke: mindestens 16 px am Bildschirm, 5 mm im Druck. Unter 24 px `favicon.svg` verwenden.
- Mit Wortmarke: mindestens 120 px Breite am Bildschirm, 30 mm im Druck. Darunter entfällt die
  Zusatzzeile, darunter die Wortmarke.

## Richtig

- Auf dunklem Grund die `-dark`-Fassung nehmen (türkise Kachel), sonst verschwindet die Kachel.
- Auf Türkis und auf Fotos die Standardfassung mit dunkler Kachel.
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

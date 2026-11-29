# Präsentation: Vorlage und Vorstellung

| Datei | Inhalt |
| --- | --- |
| `Spielstand_Master.potx` | PowerPoint-Vorlage. Doppelklick öffnet eine neue Präsentation mit allen Layouts. |
| `Spielstand_Master.pptx` | Dieselbe Vorlage als Präsentation: je Layout eine Beispielfolie, am Ende zwei Folien Anleitung. |
| `Spielstand_Vorstellung.pptx` | Vorstellung der Idee, 22 Folien mit Sprechernotizen auf jeder Folie: Problem und Idee, die sechs Schritte des Planers, Auslosung per Handy, Live-Stand, Zeitplan am Turniertag, Urkunden, Startseite, Datenschutz, Stand. |
| `Spielstand_Vorstellung.pdf` | PDF-Ansicht der Vorstellung (mit LibreOffice erzeugt). |
| `vorschau/` | Vorschaubilder: Titel, Ablauf in sechs Schritten, Live-Folie, Anleitung im Master. |

## Schriften installieren

Die Vorlage nutzt zwei freie Schriften (SIL Open Font License), beide bei Google Fonts:

- **Big Shoulders Display** für Überschriften: <https://fonts.google.com/specimen/Big+Shoulders+Display>
- **Geist** für Text: <https://fonts.google.com/specimen/Geist>

Herunterladen, die Schriftdateien installieren (Windows: Rechtsklick > Installieren; macOS:
Doppelklick > Installieren) und PowerPoint neu starten. Ohne die Schriften ersetzt PowerPoint sie
durch Standardschriften; Titel laufen dann breiter. Die Schriften sind nicht in die Dateien
eingebettet.

## Layouts der Vorlage

Titel · Titel dunkel · Kapitel · Titel und Inhalt · Zwei Inhalte · Vergleich · Bild und Text ·
Kennwert · Zitat · Agenda · Nur Titel · Leer · Abschluss

Neue Folie: Start > Neue Folie > Layout wählen. Logo, Fußzeile und Foliennummer kommen aus dem
Layout. Farben (Nacht, Türkis, Orange und die Diagrammfarben) und Schriften stehen im Design der
Vorlage. Mehr dazu auf den zwei Anleitungsfolien am Ende von `Spielstand_Master.pptx`.

## Vor dem Vortrag

- Titelfolie: `[Anlass, Datum]` ersetzen.
- Abschlussfolie: `[Name]` und `[E-Mail]` eintragen.
- Die Bildschirmfotos zeigen das Beispiel „Hallencup Fußball" aus der App, die Dokumente stammen aus
  `beispiele/`. Bilder auf einer Folie zeigen jeweils denselben Moment (z. B. Live-Stand 2:1 mit Hinweis).

## Neu bauen

Master und Vorstellung entstehen aus den Skripten in `build/` (pptxgenjs, sharp, jszip). Der Bau liest
die Logos aus `brand/`, nimmt Bildschirmfotos aus der laufenden App auf, holt Seiten aus `beispiele/`,
baut, prüft und rendert beide Dateien und kopiert sie hierher.

```bash
cd praesentation/build && npm install
```

```bash
MASTER=1 ./praesentation/build/all.sh
```

Ohne `MASTER=1` bleibt die Vorlage unverändert; `SHOTS=0` behält vorhandene Bildschirmfotos. Prüfen
und Rendern nutzen die Werkzeuge des pptx-Skills (`validate.py`, LibreOffice); deren Ort steht in
`SKILL`. Ein neues Logo: SVGs in `brand/` unter denselben Namen ersetzen und mit `MASTER=1` neu bauen.

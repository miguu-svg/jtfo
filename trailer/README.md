# Trailer

Quellen des Trailers auf der Startseite (`public/trailer/spielstand-trailer.mp4`, `.webm`, `.jpg`; 42 s,
1920 × 1080, ohne Ton). Die Szenen sind eine HTML-Bühne (`stage.html`), die zu jedem Zeitpunkt `t`
gezeichnet und Bild für Bild aufgenommen wird.

## Neu bauen

```bash
./trailer/build.sh
```

Der Bau

1. kopiert die Bildmarke aus `brand/logo-fallblatt-dark.svg`,
2. schneidet die Schiedsrichterkarte zu Spiel 1 aus `beispiele/Hallencup-Fussball_Schiedsrichterkarten.pdf`
   (`card.py`, misst dabei den QR-Code für den Scanrahmen),
3. startet die App und nimmt die Live-Bilder auf (`capture-live.cjs`): Handy, Vollbild und Spielbericht
   zeigen alle denselben Moment, Spiel 1 (10:10, Feld 1, SV Grün-Weiß gegen TuS Wiesengrund) beim Tor
   zum 2:1, Uhr fest auf 10:16,
4. misst die Ausschnitte für die Nahaufnahme am Handy (`phone_boxes.py`),
5. rendert die Einzelbilder (`render.cjs`, 30 fps) und das Vorschaubild (`poster.cjs`),
6. kodiert MP4 (H.264) und WebM (VP9) und kopiert alles nach `public/trailer/`.

`SHOTS=0` behält die vorhandenen Live-Bilder. `node stills.cjs 12.5 26` nimmt einzelne Zeitpunkte zur
Kontrolle auf (Bühne muss laufen, siehe `build.sh`).

Braucht Node mit Playwright (Chromium), Python 3 mit Pillow, ffmpeg und pdftoppm.

## Szenen

| Zeit | Szene | Bilder |
| --- | --- | --- |
| 0–5,2 s | Anzeigetafel springt auf 1:0 | – |
| 5,2–9 s | Marke | `assets/logo-fallblatt-dark.svg` |
| 9–15,4 s | Planen | `assets/courts.png`, `assets/plan-ok.png` |
| 15,4–20,4 s | Felder im Tagesverlauf (10:10) | `assets/field-live.png` |
| 20,4–29,4 s | Tor auf Feld 1, Handy und Beamer | `assets/phone-before.png`, `phone-after.png`, `tv.png` |
| 29,4–34,8 s | Spielbericht per QR-Code | `assets/card.png`, `report.png` |
| 34,8–38,8 s | Siegerehrung | `assets/podium.png` |
| 38,8–42,4 s | Abschluss mit Adresse | Logo |

`courts.png`, `plan-ok.png`, `field-live.png` und `podium.png` sind eingecheckte Bildschirmfotos des
Planers (Beispiel „Hallencup Fußball“, dunkles Schema). Alles andere entsteht beim Bau.

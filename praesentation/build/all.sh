#!/usr/bin/env bash
# Ein Befehl für alles: Logos aus brand/, Bildschirmfotos aus der laufenden App, Seiten aus beispiele/,
# Master und Vorstellung bauen, prüfen, rendern und ins Repo kopieren.
#
#   REPO=/pfad/zum/repo ./all.sh            # Vorstellung neu (Master bleibt im Repo, wie er ist)
#   REPO=/pfad/zum/repo MASTER=1 ./all.sh   # auch Master-Vorlage (.potx/.pptx) ins Repo kopieren
#   SHOTS=0 ./all.sh                        # vorhandene Bildschirmfotos behalten (schneller)
#
# Neues Logo: SVGs in REPO/brand/ austauschen (gleiche Dateinamen), dann dieser Befehl mit MASTER=1.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=${REPO:-$(cd "$(dirname "$0")/../.." && pwd)}
PORT=${PORT:-5407}
export PORT
export SKILL=${SKILL:-$(ls -d /root/.claude/skills/synced/*/pptx | head -1)}
# eigene Module (pptxgenjs, sharp) zuerst, vorinstalliertes Playwright bleibt erreichbar
export NODE_PATH="$HERE/node_modules:/opt/node-tools/node_modules${NODE_PATH:+:$NODE_PATH}"
cd "$HERE"
mkdir -p out cache shots docs img

echo "== Logos aus $REPO/brand"
BRAND_DIR="$REPO/brand" node logos.cjs render

if [ "${SHOTS:-1}" = "1" ]; then
  echo "== Dev-Server auf Port $PORT"
  (cd "$REPO" && exec npx vite --port "$PORT" --strictPort) > "$HERE/vite.log" 2>&1 &
  VITE=$!
  trap 'kill $VITE 2>/dev/null || true' EXIT
  for _ in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done
  echo "== Bildschirmfotos"
  mkdir -p shots/draw
  node shots3.cjs
  node draw.cjs
  # drittes Handy nach der Ziehung, auf Bildschirmhöhe (passt zum Stand der Tafel: 3 von 8)
  python3 -c "
from PIL import Image
im = Image.open('shots/draw/14-handy-ergebnis-2-light.png')
im.crop((0, 0, im.size[0], min(im.size[1], 2532))).save('shots/draw/handy-ziehung.png')
"
  # Beispielbild im Master („Bild und Text“): linker Teil der Startseite im Seitenverhältnis des Platzhalters
  python3 -c "
from PIL import Image
im = Image.open('shots/start.png').convert('RGB'); w, h = im.size
cw = round(h * 5.98 / 6.3)
im.crop((0, 0, cw, h)).resize((1139, 1200)).save('shots/start-hell-hoch.jpg', quality=85)
"
  kill $VITE 2>/dev/null || true
fi

echo "== Seiten aus $REPO/beispiele"
REPO="$REPO" bash docs.sh > /dev/null

echo "== Bauen"
rm -rf cache
bash build.sh

echo "== Ins Repo kopieren"
mkdir -p "$REPO/praesentation/vorschau"
cp out/Spielstand_Vorstellung.pptx "$REPO/praesentation/"
cp out/r/Spielstand_Vorstellung.pdf "$REPO/praesentation/"
if [ "${MASTER:-0}" = "1" ]; then
  cp out/Spielstand_Master.pptx out/Spielstand_Master.potx "$REPO/praesentation/"
fi
# Vorschaubilder: Titel, Ablauf, Live-Folie, Anleitung im Master
V="$REPO/praesentation/vorschau"
rm -f "$V"/vorstellung-*.png
pdftoppm -png -r 110 -f 1 -l 1 -singlefile out/r/Spielstand_Vorstellung.pdf "$V/vorstellung-01-titel"
pdftoppm -png -r 110 -f 6 -l 6 -singlefile out/r/Spielstand_Vorstellung.pdf "$V/vorstellung-06-ablauf"
pdftoppm -png -r 110 -f 15 -l 15 -singlefile out/r/Spielstand_Vorstellung.pdf "$V/vorstellung-15-live"
if [ "${MASTER:-0}" = "1" ]; then
  pdftoppm -png -r 110 -f 15 -l 15 -singlefile out/r/Spielstand_Master.pdf "$V/master-15-anleitung"
fi
ls -la "$REPO/praesentation"

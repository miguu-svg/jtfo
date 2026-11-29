#!/usr/bin/env bash
# Trailer neu bauen: Logo aus brand/, Schiedsrichterkarte aus beispiele/, Live-Bilder aus der laufenden App,
# dann 42 s Einzelbilder rendern und als MP4, WebM und Vorschaubild nach public/trailer/ schreiben.
#
#   ./trailer/build.sh            # alles
#   SHOTS=0 ./trailer/build.sh    # vorhandene Live-Bilder in assets/ behalten
#
# Braucht: Node mit Playwright (Chromium), Python 3 mit Pillow, ffmpeg, pdftoppm.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/.." && pwd)
APP_PORT=${APP_PORT:-5419}
STAGE_PORT=${STAGE_PORT:-5405}
export STAGE_PORT
cd "$HERE"

# Nur die eigenen Hintergrundprozesse beenden. Ein leerer Wert darf nicht zu „kill 0“ werden,
# das träfe die ganze Prozessgruppe einschließlich dieses Skripts.
VITE=""
STAGE=""
cleanup() {
  if [ -n "$STAGE" ]; then kill "$STAGE" 2>/dev/null || true; fi
  if [ -n "$VITE" ]; then kill "$VITE" 2>/dev/null || true; fi
}
trap cleanup EXIT

echo "== Logo und Schiedsrichterkarte"
cp "$REPO/brand/logo-fallblatt-dark.svg" assets/
python3 card.py

if [ "${SHOTS:-1}" = "1" ]; then
  echo "== Live-Bilder aus der App (Port $APP_PORT)"
  (cd "$REPO" && exec npx vite --port "$APP_PORT" --strictPort) > work-vite.log 2>&1 &
  VITE=$!
  for _ in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$APP_PORT/" && break; sleep 1; done
  PORT=$APP_PORT node capture-live.cjs
  kill "$VITE" 2>/dev/null || true
  VITE=""
fi
python3 phone_boxes.py

echo "== Einzelbilder (Bühne auf Port $STAGE_PORT)"
python3 -m http.server "$STAGE_PORT" --bind 127.0.0.1 --directory "$HERE" > /dev/null 2>&1 &
STAGE=$!
for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$STAGE_PORT/stage.html" && break; sleep 0.5; done
node render.cjs
node poster.cjs

echo "== Kodieren"
mkdir -p work
ffmpeg -y -loglevel error -framerate 30 -i work/frames/%05d.jpg -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p -movflags +faststart work/spielstand-trailer.mp4
ffmpeg -y -loglevel error -framerate 30 -i work/frames/%05d.jpg -c:v libvpx-vp9 -crf 46 -b:v 0 -row-mt 1 -pix_fmt yuv420p work/spielstand-trailer.webm
python3 -c "from PIL import Image; Image.open('work/poster.png').convert('RGB').save('work/spielstand-trailer.jpg', quality=80, optimize=True, progressive=True)"
mkdir -p "$REPO/public/trailer"
cp work/spielstand-trailer.mp4 work/spielstand-trailer.webm work/spielstand-trailer.jpg "$REPO/public/trailer/"
ls -la "$REPO/public/trailer/"

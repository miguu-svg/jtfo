#!/usr/bin/env bash
# Seiten der Beispiel-PDFs (REPO/beispiele) als Bilder für die Folien
set -e
REPO=${REPO:-$(cd "$(dirname "$0")/../.." && pwd)}
D=$(cd "$(dirname "$0")" && pwd)/docs
mkdir -p "$D"
P="$REPO/beispiele/Hallencup-Fussball"
pdftoppm -png -r 150 -f 1 -l 1 -singlefile "${P}_Klemmbrett.pdf" "$D/klemmbrett"
pdftoppm -png -r 110 -f 1 -l 1 -singlefile "${P}_Feldkarten.pdf" "$D/feldkarte"
pdftoppm -png -r 110 -f 1 -l 1 -singlefile "${P}_Kabinenschilder.pdf" "$D/kabinenschild"
pdftoppm -png -r 130 -f 1 -l 1 -singlefile "${P}_Urkunden.pdf" "$D/urkunde"
pdftoppm -png -r 130 -f 1 -l 1 -singlefile "${P}_Turnierverlauf-Zwischenstand.pdf" "$D/turnierverlauf"
pdftoppm -png -r 220 -f 1 -l 1 -singlefile "${P}_Schiedsrichterkarten.pdf" "$D/karten"
# eine Karte (oben links, A6) aus dem Kartenblatt
python3 -c "
from PIL import Image
im = Image.open('$D/karten.png'); w, h = im.size
im.crop((0, 0, w // 2, h // 2)).save('$D/karte-einzeln.png')
"
ls "$D"

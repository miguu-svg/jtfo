"""Schiedsrichterkarte für Szene 6: die erste Karte (Spiel 1) aus dem Beispiel-PDF, als assets/card.png.

Die Karte ist das linke obere Viertel des A4-Blatts. Gerendert mit pdftoppm in 220 dpi und auf das
Seitenverhältnis des Kartenrahmens in stage.html (600 x 836) zugeschnitten, ohne Schnittlinien.
"""
import json
import pathlib
import subprocess
import tempfile

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
PDF = HERE.parent / 'beispiele' / 'Hallencup-Fussball_Schiedsrichterkarten.pdf'
OUT = HERE / 'assets' / 'card.png'

with tempfile.TemporaryDirectory() as tmp:
    base = pathlib.Path(tmp) / 'p'
    subprocess.run(['pdftoppm', '-r', '220', '-png', '-f', '1', '-l', '1', str(PDF), str(base)], check=True)
    page = Image.open(next(pathlib.Path(tmp).glob('p*.png'))).convert('RGB')

w, h = page.size
quarter = page.crop((0, 0, w // 2, h // 2))
# 2 px Rand weg (Schnittlinie rechts und unten), dann mittig auf 600:836 zuschneiden
qw, qh = quarter.size
quarter = quarter.crop((0, 0, qw - 4, qh - 4))
qw, qh = quarter.size
target = 600 / 836
if qw / qh > target:
    nw = round(qh * target)
    x0 = (qw - nw) // 2
    quarter = quarter.crop((x0, 0, x0 + nw, qh))
else:
    nh = round(qw / target)
    y0 = (qh - nh) // 2
    quarter = quarter.crop((0, y0, qw, y0 + nh))
quarter.save(OUT, optimize=True)


def runs(vals, gap):
    out, start, prev = [], None, None
    for v in vals:
        if start is None:
            start = prev = v
        elif v > prev + gap:
            out.append((start, prev))
            start = v
        prev = v
    if start is not None:
        out.append((start, prev))
    return out


# QR-Code finden (für den Scanrahmen in Szene 6): längster dunkler Zeilenblock rechts unten
g = quarter.convert('L')
W, H = g.size
x0 = int(W * 0.68)
rows = [y for y in range(int(H * 0.6), int(H * 0.92)) if sum(1 for x in range(x0, W - 5) if g.getpixel((x, y)) < 90) > 40]
ry = max(runs(rows, 3), key=lambda r: r[1] - r[0])
cols = [x for x in range(x0, W - 5) if any(g.getpixel((x, y)) < 90 for y in range(ry[0], ry[1] + 1))]
rx = max(runs(cols, 12), key=lambda r: r[1] - r[0])
qr = {'x': rx[0], 'y': ry[0], 'w': rx[1] - rx[0] + 1, 'h': ry[1] - ry[0] + 1, 'W': W, 'H': H}
(HERE / 'assets' / 'card-box.js').write_text('window.CARD_QR = ' + json.dumps(qr) + ';\n')
print(OUT, quarter.size, qr)

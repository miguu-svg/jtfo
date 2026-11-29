"""Schreibt assets/phone-boxes.js für stage.html aus den Messwerten von capture-live.cjs.

Dazu kommt die Grundfarbe unter der umklappenden Ziffer vor und nach dem Tor; sie wird an der linken
oberen Ecke des Ziffern-Ausschnitts aus den Bildschirmfotos gelesen.
"""
import json
import pathlib

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
A = HERE / 'assets'
data = json.loads((A / 'phone-boxes.json').read_text())
out = data['out']


def bg(name):
    im = Image.open(A / name).convert('RGB')
    d = out['dig']
    # Mittel aus einem kleinen Feld in der Ecke des Ausschnitts (dort liegt nur Grund)
    pts = [im.getpixel((d['x'] + 2 + i, d['y'] + 2 + j)) for i in range(4) for j in range(4)]
    return [round(sum(p[k] for p in pts) / len(pts)) for k in range(3)]


out['bgBefore'] = bg('phone-before.png')
out['bgAfter'] = bg('phone-after.png')
(A / 'phone-boxes.js').write_text('window.PHONE_BOXES = ' + json.dumps(out) + ';\n')
print(json.dumps(out))

// Die EINE Stelle für Logos in Vorlage und Präsentation.
// Quelle: die SVGs im Repo (brand/); `node logos.cjs render` macht daraus die PNGs in img/.
// brand.js (Master-Layouts, Titel- und Abschlussfolie) liest nur LOGO aus dieser Datei.
// Neues Logo: SVGs in brand/ tauschen (gleiche Dateinamen), dann ./all.sh – fertig.
const fs = require('fs');
const path = require('path');

const IMG = path.join(__dirname, 'img');
const BRAND_DIR = process.env.BRAND_DIR || require('path').resolve(__dirname, '../../brand');

// Dateiname im Repo (ohne .svg) -> Breite der PNG in Pixeln
const FILES = {
  horizontal: ['logo-horizontal', 2000],
  horizontalDark: ['logo-horizontal-dark', 2000],
  mark: ['logo-mark', 1024],
  markDark: ['logo-mark-dark', 1024],
  mono: ['logo-mono', 1024],
};

/** Breite/Höhe aus dem PNG-Kopf (synchron, ohne Abhängigkeit). */
function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const LOGO = {};
for (const [k, [name]] of Object.entries(FILES)) LOGO[k] = path.join(IMG, name + '.png');
// Seitenverhältnis der Querfassung: daraus rechnen die Layouts die Logobreite
Object.defineProperty(LOGO, 'ratio', {
  enumerable: true,
  get() {
    const { w, h } = pngSize(LOGO.horizontal);
    return w / h;
  },
});
// Seitenverhältnis der Bildmarke (bisher quadratisch; ein neues Zeichen darf es anders haben)
Object.defineProperty(LOGO, 'markRatio', {
  enumerable: true,
  get() {
    const { w, h } = pngSize(LOGO.mark);
    return w / h;
  },
});

async function render() {
  const sharp = require('sharp');
  fs.mkdirSync(IMG, { recursive: true });
  for (const [name, width] of Object.values(FILES)) {
    const src = path.join(BRAND_DIR, name + '.svg');
    if (!fs.existsSync(src)) throw new Error('Logo fehlt: ' + src);
    const out = path.join(IMG, name + '.png');
    await sharp(src, { density: 600 }).resize({ width }).png().toFile(out);
    const s = pngSize(out);
    console.log('Logo', name, s.w + '×' + s.h);
  }
}

module.exports = { LOGO, BRAND_DIR };
if (require.main === module && process.argv[2] === 'render') render().catch((e) => { console.error(e.message); process.exit(1); });

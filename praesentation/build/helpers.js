const sharp = require('sharp');
const { K } = require('./brand');

/** Bild in eine Fläche einpassen (ganz sichtbar), mittig; optional mit Rahmen und Schatten. */
const fs = require('fs');
const path = require('path');
/** Große Bildschirmfotos verkleinern (max. 2000 px), als JPEG q90: hält die Datei klein. */
async function prep(file) {
  const m = await sharp(file).metadata();
  if (Math.max(m.width, m.height) <= 1600 && fs.statSync(file).size < 200000) return file;
  const dir = path.join(__dirname, 'cache');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, path.basename(file).replace(/\.png$/, '.jpg'));
  if (!fs.existsSync(out)) await sharp(file).resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 80, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(out);
  return out;
}

async function fitImage(slide, file, box, o = {}) {
  file = await prep(file);
  const m = await sharp(file).metadata();
  const r = m.width / m.height;
  let w = box.w, h = box.w / r;
  if (h > box.h) { h = box.h; w = box.h * r; }
  const x = box.x + (box.w - w) / 2;
  const y = o.top ? box.y : box.y + (box.h - h) / 2;
  if (o.frame) {
    const pad = o.pad ?? 0.08;
    slide.addShape('roundRect', {
      x: x - pad, y: y - pad, w: w + 2 * pad, h: h + 2 * pad, rectRadius: 0.12,
      fill: { color: o.frameColor || K.WEISS }, line: { color: o.lineColor || 'DDE3EA', width: 0.75 },
      shadow: { type: 'outer', color: '0B1320', opacity: 0.18, blur: 12, offset: 3, angle: 90 },
      objectName: (o.name || 'Bild') + ' Rahmen',
    });
  }
  slide.addImage({ path: file, x, y, w, h, altText: o.alt || '', objectName: o.name || 'Bild' });
  return { x, y, w, h };
}

/** Kleine Karte: Überschrift + Text auf getönter Fläche. */
function card(slide, x, y, w, h, head, text, o = {}) {
  slide.addShape('roundRect', { x, y, w, h, rectRadius: 0.1, fill: { color: o.fill || K.KREIDE }, line: { color: o.fill || K.KREIDE }, objectName: 'Karte ' + head });
  if (o.badge) {
    slide.addShape('roundRect', { x: x + 0.25, y: y + 0.25, w: 0.5, h: 0.5, rectRadius: 0.08, fill: { color: o.badgeFill || K.TQ }, line: { color: o.badgeFill || K.TQ }, objectName: 'Marke ' + head });
    slide.addText(o.badge, { x: x + 0.25, y: y + 0.25, w: 0.5, h: 0.5, fontFace: 'Big Shoulders Display', fontSize: 20, bold: true, color: K.NACHT, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  }
  const top = o.badge ? y + 0.9 : y + 0.25;
  slide.addText(head, { x: x + 0.25, y: top, w: w - 0.5, h: 0.45, fontFace: 'Big Shoulders Display', fontSize: o.headSize || 22, bold: true, color: o.dark ? K.WEISS : K.NACHT, margin: 0, valign: 'top', isTextBox: true });
  slide.addText(text, { x: x + 0.25, y: top + 0.5, w: w - 0.5, h: h - (top - y) - 0.7, fontSize: o.size || 14, color: o.dark ? K.KREIDE : K.SCHIEFER, margin: 0, valign: 'top', paraSpaceAfter: 4, isTextBox: true });
}

module.exports = { fitImage, card, prep };

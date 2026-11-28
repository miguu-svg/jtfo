/**
 * Die PDF-Standardschriften (Helvetica) kennen nur den WinAnsi-Zeichensatz.
 * Alles andere – Emoji, kyrillische Schulnamen, Pfeile – würde pdf-lib beim
 * Zeichnen mit einer Ausnahme quittieren. Diese Funktion macht jeden Text
 * druckbar: bekannte Zeichen werden ersetzt, Akzente abgelöst, der Rest entfällt.
 */

/** WinAnsi-Zeichen außerhalb von Latin-1 (0x80–0x9F belegt Windows-1252 mit diesen). */
const EXTRA = new Set([
  0x152, 0x153, 0x160, 0x161, 0x178, 0x17d, 0x17e, 0x192, 0x2c6, 0x2dc, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e,
  0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a, 0x20ac, 0x2122,
]);

const MAP: Record<string, string> = {
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '≥': '>=',
  '≤': '<=',
  '≠': '!=',
  '−': '-',
  '‐': '-',
  '‑': '-',
  '‒': '-',
  '―': '-',
  '′': "'",
  '″': '"',
  'ł': 'l',
  'Ł': 'L',
  'đ': 'd',
  'Đ': 'D',
  'ı': 'i',
  'İ': 'I',
  'ẞ': 'SS',
  '✓': 'x',
  '✔': 'x',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '\t': ' ',
  '\n': ' ',
  '\r': ' ',
};

export function isWinAnsi(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa1 && cp <= 0xff && cp !== 0xad) || EXTRA.has(cp);
}

/** Text so umformen, dass ihn Helvetica darstellen kann. Leerraum wird zusammengezogen. */
export function winAnsi(input: unknown): string {
  const s = input === null || input === undefined ? '' : String(input);
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (isWinAnsi(cp)) {
      out += ch;
      continue;
    }
    const mapped = MAP[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const base = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    if (base !== ch) {
      for (const c2 of base) {
        const m2 = MAP[c2];
        if (isWinAnsi(c2.codePointAt(0) as number)) out += c2;
        else if (m2 !== undefined) out += m2;
      }
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Dateinamen-tauglich: nur A–Z, a–z, 0–9 und Bindestrich. */
export function slug(input: string, fallback = 'Turnierplan'): string {
  const s = String(input ?? '')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return s || fallback;
}

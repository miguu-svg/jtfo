/**
 * Zeichenhilfen: Seiten, Schreibmarke, Text mit Einpassen/Umbruch, Linien, Flächen.
 * y ist immer die Oberkante des nächsten Inhalts (PDF-Koordinaten, nach unten abnehmend).
 */
import { PDFDocument, PDFFont, PDFPage, rgb } from 'pdf-lib';
import type { RGB } from 'pdf-lib';
import { winAnsi } from './winansi';
import { CREDIT, drawBrandMark } from './brandMark';

export const hex = (h: string): RGB => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

/**
 * Druckfarben der Marke „Spielstand“ (brand/README.md): Nacht, Schiefer, Türkis als Marke, Orange für Hervorhebungen.
 * Die Namen petrol/yellow bleiben aus Rücksicht auf bestehende Aufrufe; sie tragen jetzt Nacht und Türkis.
 */
export const C = {
  /** Nacht: Überschriften, Linien unter Tabellenköpfen, Kopfband */
  petrol: hex('#0B1320'),
  /** Türkis (Marke): Kopfband und Markierungen; nie als Text auf Weiß */
  yellow: hex('#22DDBE'),
  /** Türkis tief als Text auf Weiß (5,6:1) */
  accentInk: hex('#00756A'),
  /** Orange: Hervorhebungen, „vor Ort prüfen“ */
  hot: hex('#F26A1B'),
  /** Orange tief als Text auf Weiß (5,6:1) */
  hotInk: hex('#B8400E'),
  /** „läuft“, Live: Orange tief */
  live: hex('#B8400E'),
  ink: hex('#0B1320'),
  muted: hex('#46536B'),
  line: hex('#AEB6C4'),
  hair: hex('#D5DAE3'),
  zebra: hex('#F1F4F6'),
  shade: hex('#DFE5EA'),
  /** Grund der Eingabefelder und Hinweisbänder: ein Hauch Orange */
  input: hex('#FEEDE2'),
  white: rgb(1, 1, 1),
  /** Kennfarben der Turniere wie in der App (helle Fassung): Ozean, Beere, Flieder, Graphit. */
  t: [hex('#1D5FBF'), hex('#B4236B'), hex('#6D4FE0'), hex('#4B5563')],
};

export const A4 = { w: 595.28, h: 841.89 };

export interface TextOpts {
  size?: number;
  bold?: boolean;
  color?: RGB;
  align?: 'l' | 'c' | 'r';
  /** Verfügbare Breite: Text wird erst verkleinert, dann mit … gekürzt. */
  maxW?: number;
  minSize?: number;
}

export class Sheet {
  page!: PDFPage;
  y = 0;
  readonly pages: PDFPage[] = [];
  /** Abschnittsname je Seite für die Kopfzeile. */
  readonly pageSections: string[] = [];
  readonly W: number;
  readonly H: number;
  readonly ml = 34;
  readonly mr = 34;
  readonly mt = 30;
  readonly mb = 38;
  section = '';

  constructor(
    readonly pdf: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
    landscape: boolean,
  ) {
    this.W = landscape ? A4.h : A4.w;
    this.H = landscape ? A4.w : A4.h;
  }

  get left(): number {
    return this.ml;
  }
  get right(): number {
    return this.W - this.mr;
  }
  get width(): number {
    return this.W - this.ml - this.mr;
  }
  get bottom(): number {
    return this.mb;
  }
  /** Nutzbare Höhe einer Folgeseite. */
  get pageSpace(): number {
    return this.H - this.mt - 20 - this.mb;
  }

  newPage(): void {
    this.page = this.pdf.addPage([this.W, this.H]);
    this.pages.push(this.page);
    this.pageSections.push(this.section);
    // Folgeseiten bekommen eine schmale Kopfzeile (wird in finish() gezeichnet)
    this.y = this.H - this.mt - (this.pages.length > 1 ? 20 : 0);
  }

  /** Sorgt für h Punkte Platz; bricht sonst um. true = neue Seite begonnen. */
  ensure(h: number): boolean {
    if (this.y - h < this.bottom) {
      this.newPage();
      return true;
    }
    return false;
  }

  font(bold?: boolean): PDFFont {
    return bold ? this.bold : this.regular;
  }

  widthOf(s: string, size: number, bold?: boolean): number {
    return this.font(bold).widthOfTextAtSize(winAnsi(s), size);
  }

  fit(s: string, maxW: number, size: number, bold = false, minSize = 6): { text: string; size: number } {
    const f = this.font(bold);
    let t = winAnsi(s);
    let sz = size;
    while (sz > minSize && f.widthOfTextAtSize(t, sz) > maxW) sz -= 0.5;
    if (f.widthOfTextAtSize(t, sz) > maxW) {
      while (t.length > 1 && f.widthOfTextAtSize(t + '…', sz) > maxW) t = t.slice(0, -1);
      t = t.replace(/\s+$/, '') + '…';
    }
    return { text: t, size: sz };
  }

  /** Zeichnet Text; y ist die Grundlinie. Gibt die gezeichnete Breite zurück. */
  text(s: string, x: number, y: number, o: TextOpts = {}): number {
    const bold = !!o.bold;
    let size = o.size ?? 8.5;
    let t = winAnsi(s);
    if (!t) return 0;
    if (o.maxW !== undefined) {
      const f = this.fit(t, o.maxW, size, bold, o.minSize ?? 6);
      t = f.text;
      size = f.size;
    }
    const w = this.font(bold).widthOfTextAtSize(t, size);
    const dx = o.align === 'c' ? (o.maxW !== undefined ? (o.maxW - w) / 2 : -w / 2) : o.align === 'r' ? (o.maxW !== undefined ? o.maxW - w : -w) : 0;
    this.page.drawText(t, { x: x + dx, y, size, font: this.font(bold), color: o.color ?? C.ink });
    return w;
  }

  /** Wortumbruch auf eine Breite. */
  wrap(s: string, maxW: number, size: number, bold = false): string[] {
    const f = this.font(bold);
    const words = winAnsi(s).split(' ').filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    const push = () => {
      if (cur) lines.push(cur);
      cur = '';
    };
    for (let word of words) {
      // überlange Wörter hart teilen
      while (f.widthOfTextAtSize(word, size) > maxW && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && f.widthOfTextAtSize(word.slice(0, cut), size) > maxW) cut--;
        if (cur) push();
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const probe = cur ? `${cur} ${word}` : word;
      if (f.widthOfTextAtSize(probe, size) <= maxW) cur = probe;
      else {
        push();
        cur = word;
      }
    }
    push();
    return lines;
  }

  /** Absatz mit Umbruch; top = Oberkante. Gibt die verbrauchte Höhe zurück. */
  paragraph(s: string, x: number, top: number, maxW: number, o: TextOpts & { leading?: number } = {}): number {
    const size = o.size ?? 8;
    const leading = o.leading ?? size * 1.32;
    const lines = this.wrap(s, maxW, size, o.bold);
    lines.forEach((l, i) => this.text(l, x, top - size * 0.82 - i * leading, { size, bold: o.bold, color: o.color }));
    return lines.length * leading;
  }

  /** Rechteck; top = Oberkante. */
  rect(x: number, top: number, w: number, h: number, o: { fill?: RGB; stroke?: RGB; lw?: number } = {}): void {
    this.page.drawRectangle({
      x,
      y: top - h,
      width: w,
      height: h,
      color: o.fill,
      borderColor: o.stroke,
      borderWidth: o.stroke ? (o.lw ?? 0.6) : 0,
    });
  }

  hline(x1: number, x2: number, y: number, color: RGB = C.hair, lw = 0.5): void {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: lw, color });
  }

  vline(x: number, y1: number, y2: number, color: RGB = C.hair, lw = 0.5): void {
    this.page.drawLine({ start: { x, y: y1 }, end: { x, y: y2 }, thickness: lw, color });
  }

  /** Abschnittsüberschrift mit Linie. keep = Platz, der mit der Überschrift zusammenbleiben soll. */
  heading(title: string, keep = 60): void {
    this.ensure(22 + keep);
    this.text(title, this.left, this.y - 11, { size: 12, bold: true, color: C.petrol });
    this.hline(this.left, this.right, this.y - 16, C.petrol, 1);
    this.y -= 23;
  }

  /** Kleinere Zwischenüberschrift. */
  subheading(title: string, keep = 40, note?: string): void {
    this.ensure(16 + keep);
    const w = this.text(title, this.left, this.y - 9, { size: 9.5, bold: true });
    if (note) this.text(note, this.left + w + 8, this.y - 9, { size: 7, color: C.muted, maxW: this.width - w - 8 });
    this.y -= 14;
  }

  /** Breite der Absenderzeile (siehe credit). */
  creditWidth(size = 6.2, short = false): number {
    const mark = size * 1.3;
    const gap = size * 0.4;
    return this.widthOf(CREDIT.lead, size) + gap + mark + gap + this.widthOf(CREDIT.name, size, true) + size * 0.28 + this.widthOf(short ? CREDIT.short : CREDIT.rest, size);
  }

  /**
   * Absenderzeile „Erstellt mit [Bildmarke] Spielstand – Der Turnierplaner · adresse“ auf der Grundlinie base.
   * align 'r': x ist der rechte Rand, 'c': die Mitte. Gibt die Breite zurück.
   */
  credit(x: number, base: number, o: { size?: number; align?: 'l' | 'c' | 'r'; short?: boolean; color?: RGB } = {}): number {
    const size = o.size ?? 6.2;
    const w = this.creditWidth(size, o.short);
    let cx = o.align === 'r' ? x - w : o.align === 'c' ? x - w / 2 : x;
    const color = o.color ?? C.muted;
    const gap = size * 0.4;
    cx += this.text(CREDIT.lead, cx, base, { size, color }) + gap;
    const mark = size * 1.3;
    drawBrandMark(this.page, cx, base + mark * 0.8, mark);
    cx += mark + gap;
    cx += this.text(CREDIT.name, cx, base, { size, bold: true, color: o.color ?? C.ink }) + size * 0.28;
    this.text(o.short ? CREDIT.short : CREDIT.rest, cx, base, { size, color });
    return w;
  }

  /** Fußzeile einer Seite: links Veranstaltung und Wertungsgrundlage, rechts Absender und Seitenzahl. */
  footer(left: string, i: number, n: number): void {
    const fy = this.mb - 16;
    this.hline(this.left, this.right, fy + 9, C.hair, 0.5);
    const pageText = `Seite ${i + 1} von ${n}`;
    const pw = this.widthOf(pageText, 6.5);
    this.text(pageText, this.right, fy, { size: 6.5, color: C.muted, align: 'r' });
    const right = this.right - pw - 14;
    // Platz für den linken Text: mindestens 40 % der Breite, sonst die kurze Absenderzeile
    const short = right - this.left - this.creditWidth() - 18 < this.width * 0.4;
    const cw = this.credit(right, fy, { align: 'r', short });
    this.text(left, this.left, fy, { size: 6.5, color: C.muted, maxW: right - cw - 18 - this.left });
  }

  /** Kopf- und Fußzeilen nachtragen, sobald die Seitenzahl feststeht. */
  finish(runTitle: string, footLeft: string): void {
    const n = this.pages.length;
    this.pages.forEach((p, i) => {
      this.page = p;
      if (i > 0) {
        const top = this.H - this.mt;
        this.text(runTitle, this.left, top - 8, { size: 7.5, bold: true, color: C.petrol, maxW: this.width * 0.55 });
        this.text(this.pageSections[i] ?? '', this.right, top - 8, { size: 7.5, color: C.muted, align: 'r' });
        this.hline(this.left, this.right, top - 12, C.petrol, 0.75);
      }
      this.footer(footLeft, i, n);
    });
  }
}

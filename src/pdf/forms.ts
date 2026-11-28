/**
 * AcroForm-Felder des interaktiven PDFs.
 *
 * pdf-lib kennt keine Feld-Aktionen; sie werden direkt in die Feld-Dictionaries geschrieben:
 *   /AA << /K Keystroke /V Validate /C Calculate >>  und  /AcroForm << /CO [berechnete Felder] >>
 */
import { PDFDocument, PDFFont, PDFName, PDFPage, PDFRef, PDFString, PDFTextField, TextAlignment } from 'pdf-lib';
import type { RGB } from 'pdf-lib';
import { C } from './sheet';
import { KEYSTROKE_JS, VALIDATE_JS, calcJs, calcName } from './pdfScript';
import { winAnsi } from './winansi';

/** Literal-String nach PDF-Syntax maskieren. */
const pdfLiteral = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export interface Box {
  page: PDFPage;
  x: number;
  /** Oberkante. */
  top: number;
  w: number;
  h: number;
}

export class FormKit {
  private readonly fields = new Map<string, PDFTextField>();
  private readonly calcRefs: PDFRef[] = [];
  private readonly keystrokeRef: PDFRef;
  private readonly validateRef: PDFRef;
  inputWidgets = 0;
  calcWidgets = 0;

  constructor(
    private readonly pdf: PDFDocument,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
  ) {
    this.keystrokeRef = this.action(KEYSTROKE_JS);
    this.validateRef = this.action(VALIDATE_JS);
  }

  private action(js: string): PDFRef {
    const ctx = this.pdf.context;
    return ctx.register(ctx.obj({ Type: 'Action', S: 'JavaScript', JS: PDFString.of(pdfLiteral(js)) }));
  }

  private create(name: string, size: number, bold: boolean, color: RGB): PDFTextField {
    const f = this.pdf.getForm().createTextField(name);
    // Schriftgröße über /DA vorgeben; pdf-lib übernimmt sie beim Zeichnen der Darstellung
    const c = color as unknown as { red: number; green: number; blue: number };
    f.acroField.setDefaultAppearance(`/${(bold ? this.bold : this.regular).name} ${size} Tf\n${c.red} ${c.green} ${c.blue} rg`);
    return f;
  }

  /**
   * Zahlenfeld für ein Ergebnis. Wird derselbe Name ein zweites Mal platziert, entsteht ein
   * weiteres Widget desselben Feldes – der Viewer hält beide Stellen synchron.
   */
  input(name: string, value: number | null | undefined, b: Box, size = 10): void {
    let f = this.fields.get(name);
    if (!f) {
      f = this.create(name, size, true, C.ink);
      f.setAlignment(TextAlignment.Center);
      f.setMaxLength(3);
      if (typeof value === 'number' && value >= 0 && value <= 999) f.setText(String(Math.round(value)));
      const ctx = this.pdf.context;
      f.acroField.dict.set(PDFName.of('AA'), ctx.obj({ K: this.keystrokeRef, V: this.validateRef }));
      this.fields.set(name, f);
    }
    f.addToPage(b.page, {
      x: b.x,
      y: b.top - b.h,
      width: b.w,
      height: b.h,
      font: this.bold,
      textColor: C.ink,
      backgroundColor: C.input,
      borderColor: C.petrol,
      borderWidth: 0.6,
    });
    this.inputWidgets++;
  }

  /** Berechnetes, schreibgeschütztes Feld ohne Rahmen. value = Anfangswert (auch ohne JavaScript sichtbar). */
  calc(key: string, value: string, b: Box, o: { align?: 'l' | 'c' | 'r'; size?: number; bold?: boolean } = {}): void {
    const name = calcName(key);
    const font = o.bold ? this.bold : this.regular;
    let f = this.fields.get(name);
    if (!f) {
      f = this.create(name, o.size ?? 8.5, !!o.bold, C.ink);
      f.setAlignment(o.align === 'c' ? TextAlignment.Center : o.align === 'r' ? TextAlignment.Right : TextAlignment.Left);
      const text = winAnsi(value);
      if (text) f.setText(text);
      f.enableReadOnly();
      const ctx = this.pdf.context;
      const c = ctx.register(ctx.obj({ Type: 'Action', S: 'JavaScript', JS: PDFString.of(pdfLiteral(calcJs(key))) }));
      f.acroField.dict.set(PDFName.of('AA'), ctx.obj({ C: c }));
      this.calcRefs.push(f.ref);
      this.fields.set(name, f);
    }
    f.addToPage(b.page, {
      x: b.x,
      y: b.top - b.h,
      width: b.w,
      height: b.h,
      font,
      textColor: C.ink,
      backgroundColor: undefined,
      borderColor: undefined,
      borderWidth: 0,
    });
    this.calcWidgets++;
  }

  get fieldCount(): number {
    return this.fields.size;
  }

  /** Berechnungsreihenfolge und Schrift-Ressourcen eintragen. */
  finish(): void {
    const ctx = this.pdf.context;
    const acro = this.pdf.getForm().acroForm.dict;
    acro.set(PDFName.of('CO'), ctx.obj(this.calcRefs));
    // Viewer zeichnen geänderte Felder neu und suchen die Schrift aus /DA in /DR
    acro.set(PDFName.of('DR'), ctx.obj({ Font: { [this.regular.name]: this.regular.ref, [this.bold.name]: this.bold.ref } }));
    acro.set(PDFName.of('DA'), PDFString.of(`/${this.regular.name} 0 Tf 0 g`));
  }
}

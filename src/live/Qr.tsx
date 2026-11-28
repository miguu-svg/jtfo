import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/**
 * QR-Code als SVG. Immer dunkel auf weiß mit Ruhezone, unabhängig vom Farbschema:
 * Kameras brauchen den Kontrast, und ein Aushang wird meist schwarzweiß gedruckt.
 */
export function Qr({ value, size = 220, label }: { value: string; size?: number | string; label: string }) {
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < count; r++) {
      let run = 0;
      for (let c = 0; c <= count; c++) {
        const dark = c < count && qr.isDark(r, c);
        if (dark) run++;
        else if (run) {
          d += `M${c - run} ${r}h${run}v1h-${run}z`;
          run = 0;
        }
      }
    }
    return { path: d, n: count };
  }, [value]);
  const quiet = 4;
  const total = n + quiet * 2;
  return (
    <svg role="img" aria-label={label} viewBox={`${-quiet} ${-quiet} ${total} ${total}`} width={size} height={size} shapeRendering="crispEdges" style={{ display: 'block', background: '#ffffff', borderRadius: 14, maxWidth: '100%', height: 'auto', aspectRatio: '1 / 1' }}>
      <rect x={-quiet} y={-quiet} width={total} height={total} fill="#ffffff" />
      <path d={path} fill="#0b1320" />
    </svg>
  );
}

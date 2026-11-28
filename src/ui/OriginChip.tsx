/**
 * Herkunft eines Regelwerts als Marke: „Standard“ (allgemeines Regelwerk), „Broschüre 2.8“ (steht so in der
 * Ausschreibung einer Vorlage), „vor Ort prüfen“ (Vorlage lässt es offen) oder „geändert“.
 */
import type { ParamMeta } from '../engine/types';
import { sourceLabel } from '../engine/rules';

export function OriginChip({ meta, changed }: { meta: ParamMeta; changed?: boolean }) {
  if (changed) return <span className="chip chip-changed">geändert</span>;
  if (meta.source === 'pruefbar') return <span className="chip chip-check">vor Ort prüfen</span>;
  return <span className="chip chip-src">{sourceLabel(meta)}</span>;
}

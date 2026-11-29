/**
 * Schritt 6: Urkunden. Platzhalter – das eigentliche Modul (Urkunden für alle Platzierungen, beste
 * Spielerin / bester Spieler, Fair-Play-Mannschaft) kommt aus dem Arbeitspaket Druck.
 */
import { Icon, Panel, StepHead } from './kit';

export function StepCertificates({ notify: _notify }: { notify: (msg: string) => void }) {
  return (
    <>
      <StepHead title="Urkunden" lead="Aus der Endplatzierung entstehen Urkunden für alle Mannschaften, für die beste Spielerin oder den besten Spieler und für die Fair-Play-Mannschaft." />
      <Panel id="step-export" i={1}>
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-2">
            <Icon name="award" size={22} />
          </span>
          <p className="text-ink-2">Die Urkunden folgen hier.</p>
        </div>
      </Panel>
    </>
  );
}

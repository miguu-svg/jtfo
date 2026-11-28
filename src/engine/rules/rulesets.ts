/**
 * Alle Regelwerke. Ein neues Regelwerk (anderes Bundesland, ein Verband, ein Vereinspokal) ist eine
 * weitere Datei nach dem Muster von standard.ts oder jtfo.ts plus ein Eintrag hier.
 */
import type { Ruleset, RulesetId } from '../types';
import { JTFO_BB_2026 } from './jtfo';
import { STANDARD } from './standard';

export const RULESETS: Record<RulesetId, Ruleset> = { standard: STANDARD, 'jtfo-bb-2026': JTFO_BB_2026 };
export const RULESET_ORDER: RulesetId[] = ['standard', 'jtfo-bb-2026'];
/** Regelwerk neuer Turniere. */
export const DEFAULT_RULESET: RulesetId = 'standard';
/** Stände ohne Angabe stammen aus der Zeit, als es nur die JTFO-Regeln gab. */
export const LEGACY_RULESET: RulesetId = 'jtfo-bb-2026';

export const isRulesetId = (x: unknown): x is RulesetId => typeof x === 'string' && x in RULESETS;
export function rulesetOf(id: RulesetId | undefined | null): Ruleset {
  return RULESETS[id && id in RULESETS ? id : LEGACY_RULESET];
}

import type { ClassDef, Deviation, Gender, ParamKey, ParamMeta, ResolvedRules, RuleParams, Ruleset, RulesetId, SportId, SportModule, TiebreakKey, TournamentCfg } from '../types';
import type { CoreScoring } from '../core/standings-core';
import { DEFAULT_RULESET, RULESETS, rulesetOf } from './rulesets';

export { BROCHURE } from './jtfo';
export { RULESETS, RULESET_ORDER, DEFAULT_RULESET, LEGACY_RULESET, isRulesetId, rulesetOf } from './rulesets';

/** Name der Anwendung, z. B. in PDF-Eigenschaften. */
export const APP_NAME = 'Spielstand – Der Turnierplaner';

/**
 * Grundlage mehrerer Turniere für Kopf- und Fußzeilen: Laufen alle nach derselben Vorlage, steht deren
 * Name in der Kopfzeile; die Fußzeile nennt jede Wertungsgrundlage einmal.
 */
export function basisOf(rules: { ruleset: Ruleset }[]): { header: string; footer: string; rulesets: Ruleset[] } {
  const rulesets: Ruleset[] = [];
  rules.forEach((r) => {
    if (!rulesets.includes(r.ruleset)) rulesets.push(r.ruleset);
  });
  const only = rulesets.length === 1 ? rulesets[0] : null;
  return {
    header: only?.document ? only.long : APP_NAME,
    footer: rulesets.length ? rulesets.map((r) => r.basis).join(' · ') : RULESETS[DEFAULT_RULESET].basis,
    rulesets,
  };
}

/** Reihenfolge der Sportarten in Auswahllisten. */
export const SPORT_ORDER: SportId[] = ['fussball', 'handball', 'basketball', 'volleyball', 'badminton', 'zweifelderball'];

/** Sportarten eines Regelwerks; ohne Angabe die des allgemeinen Regelwerks. */
export function sportsOf(ruleset: RulesetId | undefined | null = DEFAULT_RULESET) {
  return rulesetOf(ruleset).sports;
}
/** Sportmodul eines Turniers bzw. eines Regelwerks. */
export function sportOf(sport: SportId, ruleset?: RulesetId | null): SportModule {
  return rulesetOf(ruleset ?? DEFAULT_RULESET).sports[sport];
}
/** Sportarten des allgemeinen Regelwerks (für Anzeigen ohne Turnierbezug). */
export const SPORTS = RULESETS[DEFAULT_RULESET].sports;
/** Name einer Sportart (gleich in allen Regelwerken). */
export const sportName = (sport: SportId): string => RULESETS[DEFAULT_RULESET].sports[sport].name;

export const PARAM_LABELS: Record<ParamKey, string> = {
  periods: 'Spielabschnitte',
  periodMin: 'Minuten je Abschnitt (Vorrunde)',
  koPeriodMin: 'Minuten je Abschnitt (Finalrunde)',
  breakMin: 'Halbzeitpause',
  estMatchMin: 'Geschätzte Spieldauer (Vorrunde)',
  estKoMatchMin: 'Geschätzte Spieldauer (Finalrunde)',
  changeoverMin: 'Wechselzeit zwischen zwei Spielen',
  minRestMin: 'Mindestpause je Mannschaft',
  setsToWin: 'Gewinnsätze',
  setPoints: 'Punkte je Satz',
  decidingSetPoints: 'Punkte im Entscheidungssatz',
  ptsWin: 'Punkte für einen Sieg',
  ptsDraw: 'Punkte für ein Unentschieden',
  ptsLoss: 'Punkte für eine Niederlage',
  allowDraw: 'Unentschieden in der Vorrunde',
  tiebreakers: 'Reihenfolge bei Punktgleichheit',
  courtSpan: 'Felder, die ein Spiel belegt',
};

/** Allgemeine Bezeichnungen; das Regelmodul einer Vorlage kann sie mit dem Wortlaut der Ausschreibung überschreiben. */
const GENERIC_TB: Record<TiebreakKey, string> = {
  pts: 'Punkte',
  fewer: 'geringere Anzahl an Spielen',
  wins: 'Anzahl der Siege',
  h2hPts: 'direkter Vergleich (Punkte)',
  h2hDiff0: 'Differenz im direkten Vergleich',
  h2hFor0: 'erzielte Zähler im direkten Vergleich',
  diff0: 'Differenz',
  diff1: 'Differenz (2. Ebene)',
  diff2: 'Differenz (3. Ebene)',
  for0: 'erzielte Zähler',
  for1: 'erzielte Zähler (2. Ebene)',
  for2: 'erzielte Zähler (3. Ebene)',
  quot0: 'Quotient',
  quot1: 'Quotient (2. Ebene)',
  bbConc: 'erhaltene bzw. erzielte Korbpunkte',
  manual: 'Entscheid der Turnierleitung',
};

export function tiebreakLabel(sport: SportModule, key: TiebreakKey): string {
  const own = sport.tbLabels[key];
  if (own) return own;
  const lvl = Number(key.slice(-1));
  const level = Number.isFinite(lvl) ? sport.levels[lvl] : undefined;
  if (level) {
    if (key.startsWith('diff')) return level.diffName;
    if (key.startsWith('for')) return `erzielte ${level.name}`;
    if (key.startsWith('quot')) return `Quotient der ${level.name}`;
    if (key.startsWith('h2hDiff')) return `${level.diffName} im direkten Vergleich`;
    if (key.startsWith('h2hFor')) return `erzielte ${level.name} im direkten Vergleich`;
  }
  return GENERIC_TB[key];
}

/** Kriterien, die sich in der Regelansicht hinzufügen lassen. */
export function availableTiebreakers(sport: SportModule): TiebreakKey[] {
  const keys: TiebreakKey[] = ['pts', 'fewer', 'wins', 'h2hPts', 'h2hDiff0', 'h2hFor0'];
  sport.levels.forEach((_, i) => {
    keys.push(`diff${i}` as TiebreakKey, `for${i}` as TiebreakKey);
    if (i < 2) keys.push(`quot${i}` as TiebreakKey);
  });
  if (sport.id === 'basketball') keys.push('bbConc');
  keys.push('manual');
  return keys;
}

export function findClass(sport: SportModule, classId: string): ClassDef | null {
  return sport.classes.find((c) => c.id.toLowerCase() === classId.trim().toLowerCase()) ?? null;
}

function fmtValue(key: ParamKey, v: RuleParams[ParamKey], sport: SportModule): string {
  if (key === 'tiebreakers') return (v as TiebreakKey[]).map((k) => tiebreakLabel(sport, k)).join(' > ');
  if (typeof v === 'boolean') return v ? 'ja' : 'nein';
  return String(v);
}

function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}

/** Regelwerk + Sportart + Klasse + eigene Anpassungen -> gültige Regeln eines Turniers. */
export function resolveRules(sportId: SportId, classId: string, overrides: Partial<RuleParams> = {}, rulesetId: RulesetId = DEFAULT_RULESET): ResolvedRules {
  const ruleset = rulesetOf(rulesetId);
  const sport = ruleset.sports[sportId];
  const cls = ruleset.freeClasses ? null : findClass(sport, classId);
  const baseParams: RuleParams = { ...sport.defaults, ...(cls?.overrides ?? {}) };
  const params: RuleParams = { ...baseParams };
  const deviations: Deviation[] = [];
  (Object.keys(overrides) as ParamKey[]).forEach((key) => {
    const v = overrides[key];
    if (v === undefined || same(v, baseParams[key])) return;
    (params as unknown as Record<string, unknown>)[key] = v;
    deviations.push({ key, label: PARAM_LABELS[key], from: fmtValue(key, baseParams[key], sport), to: fmtValue(key, v as RuleParams[ParamKey], sport) });
  });
  const meta = {} as Record<ParamKey, ParamMeta>;
  (Object.keys(PARAM_LABELS) as ParamKey[]).forEach((key) => {
    meta[key] = cls?.metaOverrides?.[key] ?? sport.meta[key] ?? (ruleset.freeClasses ? { source: 'standard' } : { source: 'pruefbar', note: 'Kein Wert in der Ausschreibung; Standard des Planers.' });
  });
  return { ruleset, sport, cls, customClass: !cls, params, meta, deviations };
}

export function rulesFor(cfg: TournamentCfg): ResolvedRules {
  return resolveRules(cfg.sport, cfg.classId, cfg.overrides, rulesetOf(cfg.ruleset).id);
}

/** Erlaubte Wettbewerbe einer Klasse; bei freien Klassen alle, "offen" zuerst. */
export function gendersFor(r: Pick<ResolvedRules, 'cls' | 'ruleset'>): Gender[] {
  if (r.cls) return r.cls.genders;
  return r.ruleset.freeClasses ? ['open', 'm', 'w', 'mixed'] : ['m', 'w', 'mixed'];
}

/** "Fußball Herren", "Basketball U14 männlich". */
export function tournamentLabel(sportName: string, classId: string, gender: Gender): string {
  return [sportName, classId.trim(), GENDER_LABEL[gender]].filter(Boolean).join(' ');
}
/** "Herren", "U14 m". */
export function tournamentShort(classId: string, gender: Gender, fallback: string): string {
  const s = [classId.trim(), GENDER_SHORT[gender]].filter(Boolean).join(' ');
  return s || fallback;
}

/** Kurzform der Herkunft eines Werts, z. B. für Chips. */
export function sourceLabel(meta: ParamMeta): string {
  if (meta.source === 'broschuere') return `Broschüre${meta.ref ? ` ${meta.ref}` : ''}`;
  if (meta.source === 'pruefbar') return 'vor Ort prüfen';
  return 'Standard';
}

/** Wertungskonfiguration für den ES5-Kern. */
export function coreScoring(r: ResolvedRules): CoreScoring {
  return {
    type: r.sport.scoring,
    win: r.params.ptsWin,
    draw: r.params.ptsDraw,
    loss: r.params.ptsLoss,
    allowDraw: r.params.allowDraw,
    setsToWin: Math.max(1, r.params.setsToWin),
    ratio: r.sport.pointsAsRatio,
    tb: r.params.tiebreakers,
  };
}

/** Reine Spielzeit bzw. geschätzte Dauer eines Spiels in Minuten (ohne Wechselzeit). */
export function matchMinutes(p: RuleParams, ko: boolean): number {
  if (p.periods > 0) {
    const per = ko ? p.koPeriodMin : p.periodMin;
    return p.periods * per + (p.periods - 1) * p.breakMin;
  }
  return ko ? p.estKoMatchMin : p.estMatchMin;
}

/** "2 x 10 min" bzw. "2 Gewinnsätze bis 25". */
export function playTimeLabel(r: ResolvedRules, ko = false): string {
  const p = r.params;
  if (p.periods > 0) {
    const per = ko ? p.koPeriodMin : p.periodMin;
    return p.periods === 1 ? `${per} min` : `${p.periods} x ${per} min`;
  }
  const sets = p.setsToWin === 1 ? '1 Gewinnsatz' : `${p.setsToWin} Gewinnsätze`;
  return `${sets} bis ${p.setPoints} (ca. ${ko ? p.estKoMatchMin : p.estMatchMin} min)`;
}

export const GENDER_LABEL: Record<Gender, string> = { m: 'männlich', w: 'weiblich', mixed: 'gemischt', open: '' };
export const GENDER_SHORT: Record<Gender, string> = { m: 'm', w: 'w', mixed: 'mix', open: '' };
/** Beschriftung in Auswahlfeldern. */
export const GENDER_CHOICE: Record<Gender, string> = { m: 'männlich', w: 'weiblich', mixed: 'gemischt', open: 'offen' };

export function pointsLabel(r: ResolvedRules): string {
  const p = r.params;
  return p.allowDraw ? `Sieg ${p.ptsWin}, Unentschieden ${p.ptsDraw}, Niederlage ${p.ptsLoss}` : `Sieg ${p.ptsWin}, Niederlage ${p.ptsLoss}`;
}

import type { ClassDef, Deviation, Gender, ParamKey, ParamMeta, ResolvedRules, RuleParams, SportId, SportModule, TiebreakKey, TournamentCfg } from '../types';
import type { CoreScoring } from '../core/standings-core';
import { SPORTS } from './modules';

export { SPORTS, SPORT_ORDER, BROCHURE } from './modules';

export const PARAM_LABELS: Record<ParamKey, string> = {
  periods: 'Spielabschnitte',
  periodMin: 'Minuten je Abschnitt (Vorrunde)',
  koPeriodMin: 'Minuten je Abschnitt (Finalrunde)',
  breakMin: 'Halbzeitpause',
  estMatchMin: 'Geschätzte Spieldauer (Vorrunde)',
  estKoMatchMin: 'Geschätzte Spieldauer (Finalrunde)',
  changeoverMin: 'Wechselzeit nach dem Spiel',
  minRestMin: 'Mindestpause je Mannschaft',
  setsToWin: 'Gewinnsätze',
  setPoints: 'Punkte je Satz',
  decidingSetPoints: 'Punkte im Entscheidungssatz',
  ptsWin: 'Punkte für einen Sieg',
  ptsDraw: 'Punkte für ein Unentschieden',
  ptsLoss: 'Punkte für eine Niederlage',
  allowDraw: 'Unentschieden in der Vorrunde',
  tiebreakers: 'Wertungsreihenfolge',
  courtSpan: 'Felder je Spiel',
};

/** Allgemeine Bezeichnungen; das Regelmodul kann sie mit dem Wortlaut der Broschüre überschreiben. */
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

/** Regelmodul + Klasse + Anpassungen der Lehrkraft -> gültige Regeln eines Turniers. */
export function resolveRules(sportId: SportId, classId: string, overrides: Partial<RuleParams> = {}): ResolvedRules {
  const sport = SPORTS[sportId];
  const cls = findClass(sport, classId);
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
    meta[key] = cls?.metaOverrides?.[key] ?? sport.meta[key] ?? { source: 'pruefbar', note: 'Kein Wert in der Broschüre; Standard des Planers.' };
  });
  return { sport, cls, customClass: !cls, params, meta, deviations };
}

export function rulesFor(cfg: TournamentCfg): ResolvedRules {
  return resolveRules(cfg.sport, cfg.classId, cfg.overrides);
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

export const GENDER_LABEL: Record<Gender, string> = { m: 'männlich', w: 'weiblich', mixed: 'gemischt' };
export const GENDER_SHORT: Record<Gender, string> = { m: 'm', w: 'w', mixed: 'mix' };

export function pointsLabel(r: ResolvedRules): string {
  const p = r.params;
  return p.allowDraw ? `Sieg ${p.ptsWin}, Unentschieden ${p.ptsDraw}, Niederlage ${p.ptsLoss}` : `Sieg ${p.ptsWin}, Niederlage ${p.ptsLoss}`;
}

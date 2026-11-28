/**
 * Spielfelder von oben – maßstäblich in Metern gezeichnet (1 m = 10 Einheiten im viewBox).
 * Reines SVG ohne Abhängigkeit zu anderen UI-Bausteinen; alle Farben kommen aus den Tokens.
 *
 * Maße: Handball, Basketball, Badminton, Fußball nach den Regeln der Fachverbände;
 * Volleyball-Kleinfelder und Zweifelderball wie in der JTFO-Vorlage (Schulsportbroschüre 2026/27, 2.17, 2.18).
 */
import { memo, useId, type ReactNode, type SVGProps } from 'react';
import type { Gender, SportId } from '../engine/types';

const S = 10;

export interface CourtSpec {
  sport: SportId;
  lengthM: number;
  widthM: number;
  /** Maße in Worten, z. B. "40 x 20 m". */
  dims: string;
  /** Spielerinnen und Spieler je Team auf dem Feld. */
  players: number;
  /** "Handballfeld", "Kleinfeld 3 gegen 3" … */
  label: string;
  note?: string;
}

type Variant = 'handball' | 'basketball' | 'badminton' | 'zweifelderball' | 'volley6' | 'volley4' | 'volley3' | 'fussballGross' | 'fussballKlein';

interface Geo {
  variant: Variant;
  /** Spielfeld in Metern. */
  L: number;
  B: number;
  /** Auslauf um das Spielfeld. */
  mx: number;
  my: number;
  lenLabel: string;
  widLabel: string;
  /** Grundaufstellung des linken Teams (Meter); das rechte Team steht gespiegelt. */
  team: [number, number][];
  /** Zusätzliche Figur außerhalb des eigenen Feldes (Strohpuppe). */
  extra?: [number, number];
}

function classNumber(classId?: string): number | null {
  const m = /(\d{1,2})/.exec(classId ?? '');
  return m ? Number(m[1]) : null;
}
const isOver = (classId?: string) => /^\s*ü/i.test(classId ?? '');

function variantOf(sport: SportId, classId?: string, gender?: Gender): Variant {
  const n = classNumber(classId);
  const over = isOver(classId);
  if (sport === 'volleyball') {
    if (!over && n !== null && n <= 14) return 'volley3';
    if (!over && n !== null && n <= 16) return 'volley4';
    return 'volley6';
  }
  if (sport === 'fussball') {
    const young = !over && n !== null && n <= 13;
    return young || gender === 'w' || gender === 'mixed' ? 'fussballKlein' : 'fussballGross';
  }
  return sport;
}

const GEO: Record<Variant, Geo> = {
  handball: {
    variant: 'handball', L: 40, B: 20, mx: 2.4, my: 1.6, lenLabel: '40 m', widLabel: '20 m',
    team: [[1.2, 10], [6.6, 2.8], [6.6, 17.2], [9.6, 6], [10.6, 10], [9.6, 14], [14.2, 10]],
  },
  basketball: {
    variant: 'basketball', L: 28, B: 15, mx: 1.8, my: 1.5, lenLabel: '28 m', widLabel: '15 m',
    team: [[2.8, 7.5], [5.4, 3.1], [5.4, 11.9], [9.2, 4.9], [9.8, 10]],
  },
  badminton: {
    variant: 'badminton', L: 13.4, B: 6.1, mx: 0.9, my: 0.8, lenLabel: '13,40 m', widLabel: '6,10 m',
    team: [[2.5, 1.75], [4.3, 4.35]],
  },
  zweifelderball: {
    variant: 'zweifelderball', L: 14, B: 9, mx: 2.9, my: 0.9, lenLabel: '2 x 7 m', widLabel: '9 m',
    team: [[1.4, 1.8], [1.4, 4.5], [1.4, 7.2], [3.5, 1.8], [3.5, 4.5], [3.5, 7.2], [5.6, 1.8], [5.6, 4.5], [5.6, 7.2]],
    extra: [15.2, 4.5],
  },
  volley6: {
    variant: 'volley6', L: 18, B: 9, mx: 1.8, my: 1.5, lenLabel: '18 m', widLabel: '9 m',
    team: [[2.8, 1.6], [2.8, 4.5], [2.8, 7.4], [7.1, 1.6], [7.1, 4.5], [7.1, 7.4]],
  },
  volley4: {
    variant: 'volley4', L: 14, B: 7, mx: 1.4, my: 1.2, lenLabel: '2 x 7 m', widLabel: '7 m',
    team: [[1.6, 3.5], [3.8, 1.5], [3.8, 5.5], [5.6, 3.5]],
  },
  volley3: {
    variant: 'volley3', L: 12, B: 6, mx: 1.2, my: 1, lenLabel: '2 x 6 m', widLabel: '6 m',
    team: [[1.8, 1.5], [1.8, 4.5], [4.3, 3]],
  },
  fussballGross: {
    variant: 'fussballGross', L: 105, B: 68, mx: 5, my: 4, lenLabel: '105 m', widLabel: '68 m',
    team: [[4, 34], [20, 9], [17.5, 26], [17.5, 42], [20, 59], [36, 9], [33, 26], [33, 42], [36, 59], [47, 27], [47, 41]],
  },
  fussballKlein: {
    variant: 'fussballKlein', L: 70, B: 50, mx: 3.6, my: 3, lenLabel: 'ca. 70 m', widLabel: 'ca. 50 m',
    team: [[3, 25], [15, 14], [15, 36], [25, 8], [23.5, 25], [25, 42], [31, 25]],
  },
};

export function courtSpec(sport: SportId, classId?: string, gender?: Gender): CourtSpec {
  const v = variantOf(sport, classId, gender);
  const g = GEO[v];
  const base = { sport, lengthM: g.L, widthM: g.B };
  switch (v) {
    case 'handball':
      return { ...base, dims: '40 x 20 m', players: 7, label: 'Handballfeld' };
    case 'basketball':
      return { ...base, dims: '28 x 15 m', players: 5, label: 'Basketballfeld' };
    case 'badminton':
      return { ...base, dims: '13,40 x 6,10 m', players: 2, label: 'Badmintonfeld', note: 'Gezeichnet ist das Doppelfeld; im Einzel gelten die inneren Seitenlinien.' };
    case 'zweifelderball':
      return { ...base, dims: '2 x 7 m lang, 9 m breit', players: 10, label: 'Zweifelderballfeld', note: 'Übliche Feldgröße. Die Strohpuppe beginnt hinter der gegnerischen Grundlinie.' };
    case 'volley3':
      return { ...base, dims: '6 x 6 m', players: 3, label: 'Kleinfeld 3 gegen 3', note: 'Kleinfeld für Nachwuchsvolleyball, gezeichnet als zwei Hälften mit Netz.' };
    case 'volley4':
      return { ...base, dims: '7 x 7 m', players: 4, label: 'Kleinfeld 4 gegen 4', note: 'Kleinfeld für Nachwuchsvolleyball, gezeichnet als zwei Hälften mit Netz.' };
    case 'volley6':
      return { ...base, dims: '18 x 9 m', players: 6, label: 'Volleyballfeld' };
    case 'fussballGross':
      return { ...base, dims: '105 x 68 m', players: 11, label: 'Großfeld 11 gegen 11', note: 'Richtmaß; zulässig sind 90 bis 120 m Länge und 45 bis 90 m Breite.' };
    default:
      return { ...base, dims: 'ca. 70 x 50 m', players: 7, label: 'Kleinfeld 7 gegen 7', note: 'Maße je nach Platz; Tore 5 x 2 m.' };
  }
}

/* ------------------------------------------------------------------ */
/* Linien                                                              */
/* ------------------------------------------------------------------ */

/** Strichstärke bleibt in Bildschirmpixeln, egal wie groß das Feld dargestellt wird. */
const NS = { vectorEffect: 'non-scaling-stroke' } as const;
const DASH = '5 5';

function Mirror({ L, children }: { L: number; children: ReactNode }) {
  return (
    <>
      <g>{children}</g>
      <g transform={`translate(${L} 0) scale(-1 1)`}>{children}</g>
    </>
  );
}

const Net = ({ x, B, over, w }: { x: number; B: number; over: number; w: number }) => (
  <>
    <line {...NS} x1={x} y1={-over} x2={x} y2={B + over} strokeWidth={w * 2.1} />
    <circle {...NS} cx={x} cy={-over} r={B * 0.014} fill="currentColor" stroke="none" />
    <circle {...NS} cx={x} cy={B + over} r={B * 0.014} fill="currentColor" stroke="none" />
  </>
);

function lines(g: Geo, w: number): ReactNode {
  const { L, B } = g;
  const outer = <rect {...NS} x={0} y={0} width={L} height={B} />;
  const mid = <line {...NS} x1={L / 2} y1={0} x2={L / 2} y2={B} />;
  switch (g.variant) {
    case 'handball': {
      const x9 = Math.sqrt(81 - 8.5 * 8.5);
      return (
        <>
          {outer}
          {mid}
          <Mirror L={L}>
            {/* Torraumlinie: Viertelkreise um die Pfosten, dazwischen 3 m Gerade */}
            <path {...NS} d="M0,2.5 A6,6 0 0 1 6,8.5 L6,11.5 A6,6 0 0 1 0,17.5" />
            {/* Freiwurflinie 9 m */}
            <path {...NS} d={`M${x9},0 A9,9 0 0 1 9,8.5 L9,11.5 A9,9 0 0 1 ${x9},20`} strokeDasharray={DASH} />
            {/* 7-m-Linie und Torwartgrenzlinie */}
            <line {...NS} x1={7} y1={9.5} x2={7} y2={10.5} />
            <line {...NS} x1={4} y1={9.75} x2={4} y2={10.25} />
            {/* Tor 3 m */}
            <rect {...NS} x={-1} y={8.5} width={1} height={3} />
          </Mirror>
        </>
      );
    }
    case 'basketball':
      return (
        <>
          {outer}
          {mid}
          <circle {...NS} cx={14} cy={7.5} r={1.8} />
          <Mirror L={L}>
            {/* Zone 5,8 x 4,9 m mit Freiwurfhalbkreis */}
            <rect {...NS} x={0} y={5.05} width={5.8} height={4.9} />
            <path {...NS} d="M5.8,5.7 A1.8,1.8 0 0 1 5.8,9.3" />
            <path {...NS} d="M5.8,5.7 A1.8,1.8 0 0 0 5.8,9.3" strokeDasharray="4 4" />
            {/* Dreipunktelinie: Radius 6,75 m, in den Ecken 0,9 m von der Seitenlinie */}
            <path {...NS} d="M0,0.9 L2.99,0.9 A6.75,6.75 0 0 1 2.99,14.1 L0,14.1" />
            {/* No-Charge-Halbkreis, Brett und Ring */}
            <path {...NS} d="M1.575,6.25 A1.25,1.25 0 0 1 1.575,8.75" />
            <line {...NS} x1={1.2} y1={6.6} x2={1.2} y2={8.4} strokeWidth={w * 1.6} />
            <circle {...NS} cx={1.575} cy={7.5} r={0.225} />
          </Mirror>
        </>
      );
    case 'badminton':
      return (
        <>
          {outer}
          {/* Seitenlinien Einzel */}
          <line {...NS} x1={0} y1={0.46} x2={L} y2={0.46} />
          <line {...NS} x1={0} y1={B - 0.46} x2={L} y2={B - 0.46} />
          <Mirror L={L}>
            {/* vordere Aufschlaglinie 1,98 m vom Netz, hintere Aufschlaglinie Doppel 0,76 m */}
            <line {...NS} x1={6.7 - 1.98} y1={0} x2={6.7 - 1.98} y2={B} />
            <line {...NS} x1={0.76} y1={0} x2={0.76} y2={B} />
            <line {...NS} x1={0} y1={B / 2} x2={6.7 - 1.98} y2={B / 2} />
          </Mirror>
          <Net x={L / 2} B={B} over={0.3} w={w} />
        </>
      );
    case 'zweifelderball':
      return (
        <>
          {outer}
          {mid}
          <Mirror L={L}>
            {/* Hinter der Grundlinie stehen die Abgeworfenen */}
            <path {...NS} d={`M0,0 L-2,0 L-2,${B} L0,${B}`} strokeDasharray={DASH} />
          </Mirror>
        </>
      );
    case 'volley6':
      return (
        <>
          {outer}
          <line {...NS} x1={6} y1={0} x2={6} y2={B} />
          <line {...NS} x1={12} y1={0} x2={12} y2={B} />
          <Net x={9} B={B} over={1} w={w} />
        </>
      );
    case 'volley4':
    case 'volley3':
      return (
        <>
          {outer}
          <Net x={L / 2} B={B} over={0.7} w={w} />
        </>
      );
    case 'fussballGross':
      return (
        <>
          {outer}
          {mid}
          <circle {...NS} cx={52.5} cy={34} r={9.15} />
          <circle cx={52.5} cy={34} r={0.5} fill="currentColor" stroke="none" />
          <Mirror L={L}>
            <rect {...NS} x={0} y={13.84} width={16.5} height={40.32} />
            <rect {...NS} x={0} y={24.84} width={5.5} height={18.32} />
            <circle cx={11} cy={34} r={0.5} fill="currentColor" stroke="none" />
            <path {...NS} d="M16.5,26.688 A9.15,9.15 0 0 1 16.5,41.312" />
            <path {...NS} d="M0,1 A1,1 0 0 0 1,0" />
            <path {...NS} d="M0,67 A1,1 0 0 1 1,68" />
            <rect {...NS} x={-2} y={30.34} width={2} height={7.32} />
          </Mirror>
        </>
      );
    default:
      return (
        <>
          {outer}
          {mid}
          <circle {...NS} cx={35} cy={25} r={6} />
          <circle cx={35} cy={25} r={0.4} fill="currentColor" stroke="none" />
          <Mirror L={L}>
            <rect {...NS} x={0} y={12} width={12} height={26} />
            <rect {...NS} x={0} y={19} width={4} height={12} />
            <circle cx={9} cy={25} r={0.4} fill="currentColor" stroke="none" />
            <path {...NS} d="M12,19.804 A6,6 0 0 1 12,30.196" />
            <path {...NS} d="M0,1 A1,1 0 0 0 1,0" />
            <path {...NS} d="M0,49 A1,1 0 0 1 1,50" />
            {/* Tor 5 x 2 m */}
            <rect {...NS} x={-1.5} y={22.5} width={1.5} height={5} />
          </Mirror>
        </>
      );
  }
}

/* ------------------------------------------------------------------ */
/* Spielfeld                                                           */
/* ------------------------------------------------------------------ */

export interface CourtProps {
  sport: SportId;
  classId?: string;
  gender?: Gender;
  /** Feld hochkant (Standard: quer). */
  vertical?: boolean;
  /** Standard: var(--court-line). */
  lineColor?: string;
  /** Standard: var(--court). 'none' = nur Linien, zum Überlagern mehrerer Sportarten. */
  surface?: string | 'none';
  /** Grundaufstellung beider Teams zeigen. */
  players?: boolean;
  /** Standard: var(--ink) und var(--accent). */
  teamColors?: [string, string];
  /** Maßangaben am Rand. */
  dims?: boolean;
  /** Strichstärke in Pixeln (Standard 1.5). */
  stroke?: number;
  className?: string;
  title?: string;
}

function CourtImpl({ sport, classId, gender, vertical = false, lineColor = 'var(--court-line)', surface = 'var(--court)', players = false, teamColors = ['var(--ink)', 'var(--accent)'], dims = false, stroke = 1.5, className, title }: CourtProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = GEO[variantOf(sport, classId, gender)];
  const spec = courtSpec(sport, classId, gender);
  // Fläche einschließlich Auslauf, im Querformat
  const W = (g.L + 2 * g.mx) * S;
  const H = (g.B + 2 * g.my) * S;
  // Bildschirmmaße nach Ausrichtung
  const vw = vertical ? H : W;
  const vh = vertical ? W : H;
  const fs = Math.max(vw, vh) * 0.034;
  const pad = dims ? fs * 2.3 : 0;
  const hasSurface = surface !== 'none';
  const dot = Math.max(W, H) * 0.0135;
  const bands = 8;

  // Spielfeldkante auf dem Bildschirm (für die Maßlinien)
  const fx = (vertical ? g.my : g.mx) * S;
  const fy = (vertical ? g.mx : g.my) * S;
  const fw = (vertical ? g.B : g.L) * S;
  const fh = (vertical ? g.L : g.B) * S;
  const bottomLabel = vertical ? g.widLabel : g.lenLabel;
  const sideLabel = vertical ? g.lenLabel : g.widLabel;

  const marker = (x: number, y: number, team: 0 | 1, key: string, puppet = false) => {
    const cx = (team === 0 ? x : g.L - x) * S;
    const cy = y * S;
    const color = teamColors[team];
    return (
      <g key={key}>
        {puppet && <circle cx={cx} cy={cy} r={dot * 1.75} fill="none" stroke={color} strokeWidth={dot * 0.32} strokeDasharray={`${dot * 0.7} ${dot * 0.55}`} />}
        {team === 0 ? (
          <circle cx={cx} cy={cy} r={dot} fill={color} stroke={hasSurface ? surface : 'none'} strokeWidth={dot * 0.3} />
        ) : (
          // Team 2 als Ring: unterscheidbar auch ohne Farbe; die dunkle Kontur hält helle Farben auf hellem Feld lesbar
          <>
            <circle cx={cx} cy={cy} r={dot * 0.8} fill={hasSurface ? surface : 'none'} stroke="var(--ink)" strokeOpacity={0.55} strokeWidth={dot * 0.78} />
            <circle cx={cx} cy={cy} r={dot * 0.8} fill="none" stroke={color} strokeWidth={dot * 0.5} />
          </>
        )}
      </g>
    );
  };

  return (
    <svg
      viewBox={`${-pad} 0 ${vw + pad} ${vh + pad}`}
      className={className}
      style={{ display: 'block', width: '100%', height: 'auto', aspectRatio: `${vw + pad} / ${vh + pad}`, overflow: 'visible' }}
      role="img"
      aria-label={title ?? `${spec.label}, ${spec.dims}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <g transform={vertical ? `rotate(90) translate(0 ${-H})` : undefined}>
        {hasSurface && (
          <>
            <clipPath id={`c${uid}`}>
              <rect x={0} y={0} width={W} height={H} rx={Math.min(W, H) * 0.045} />
            </clipPath>
            <g clipPath={`url(#c${uid})`}>
              <rect x={0} y={0} width={W} height={H} fill={surface} />
              {surface === 'var(--court)' &&
                Array.from({ length: bands / 2 }, (_, i) => <rect key={i} x={((i * 2 + 1) * W) / bands} y={0} width={W / bands} height={H} fill="var(--court-2)" />)}
            </g>
          </>
        )}
        {/* Feine dunkle Kontur unter hellen Linien: hält sie auch auf hellem Hallenboden lesbar */}
        {hasSurface && lineColor === 'var(--court-line)' && (
          <g transform={`translate(${g.mx * S} ${g.my * S}) scale(${S})`} fill="none" stroke="var(--ink)" strokeOpacity={0.13} strokeWidth={stroke + 1.8} strokeLinecap="round" strokeLinejoin="round" style={{ color: 'transparent' }} aria-hidden="true">
            {lines(g, stroke + 1.8)}
          </g>
        )}
        <g transform={`translate(${g.mx * S} ${g.my * S}) scale(${S})`} fill="none" stroke={lineColor} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={{ color: lineColor }}>
          {lines(g, stroke)}
        </g>
        {players && (
          <g transform={`translate(${g.mx * S} ${g.my * S})`}>
            {g.team.map(([x, y], i) => marker(x, y, 0, `a${i}`))}
            {g.team.map(([x, y], i) => marker(x, y, 1, `b${i}`))}
            {g.extra && marker(g.extra[0], g.extra[1], 0, 'ax', true)}
            {g.extra && marker(g.extra[0], g.extra[1], 1, 'bx', true)}
          </g>
        )}
      </g>
      {dims && (
        <g stroke="var(--ink-3)" strokeWidth={1} fill="var(--ink-3)" style={{ fontFamily: 'var(--font-text)', fontSize: fs, fontWeight: 500 }}>
          {/* unten: waagerechte Ausdehnung */}
          <path {...NS} fill="none" d={`M${fx},${vh + fs * 0.35} v${fs * 0.5} M${fx + fw},${vh + fs * 0.35} v${fs * 0.5} M${fx},${vh + fs * 0.6} h${fw}`} />
          <text x={fx + fw / 2} y={vh + fs * 1.85} textAnchor="middle" stroke="none">
            {bottomLabel}
          </text>
          {/* links: senkrechte Ausdehnung */}
          <path {...NS} fill="none" d={`M${-fs * 0.35},${fy} h${-fs * 0.5} M${-fs * 0.35},${fy + fh} h${-fs * 0.5} M${-fs * 0.6},${fy} v${fh}`} />
          <text transform={`translate(${-fs * 1.15} ${fy + fh / 2}) rotate(-90)`} textAnchor="middle" stroke="none">
            {sideLabel}
          </text>
        </g>
      )}
    </svg>
  );
}

export const Court = memo(CourtImpl);

/* ------------------------------------------------------------------ */
/* Symbol                                                              */
/* ------------------------------------------------------------------ */

const GLYPH: Record<SportId, ReactNode> = {
  handball: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="1.6" />
      <path d="M12 5.5v13M2.5 8.6a3.4 3.4 0 0 1 0 6.8M21.5 8.6a3.4 3.4 0 0 0 0 6.8" />
    </>
  ),
  basketball: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="1.6" />
      <path d="M12 5.5v13M2.5 7.4a4.7 4.7 0 0 1 0 9.2M21.5 7.4a4.7 4.7 0 0 0 0 9.2" />
      <circle cx="12" cy="12" r="1.9" />
    </>
  ),
  volleyball: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="1.6" />
      <path d="M8.6 6v12M15.4 6v12" />
      <path d="M12 3.8v16.4" strokeWidth="2.4" />
    </>
  ),
  badminton: (
    <>
      <rect x="3" y="6.5" width="18" height="11" rx="1.4" />
      <path d="M3 12h5.2M15.8 12H21M8.2 6.5v11M15.8 6.5v11" />
      <path d="M12 4.4v15.2" strokeWidth="2.4" />
    </>
  ),
  fussball: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="1.6" />
      <path d="M12 5.5v13M2.5 8.7h3.6v6.6H2.5M21.5 8.7h-3.6v6.6h3.6" />
      <circle cx="12" cy="12" r="2.3" />
    </>
  ),
  zweifelderball: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="1.6" />
      <path d="M12 5.5v13" />
      <circle cx="7.2" cy="12" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="16.8" cy="9.4" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="16.8" cy="14.6" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
};

/** Stark vereinfachtes Feldsymbol für Auswahllisten und Marken. */
export function CourtGlyph({ sport, size = 24, className, ...rest }: { sport: SportId; size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, 'ref'>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} {...rest}>
      {GLYPH[sport]}
    </svg>
  );
}

/**
 * The ridge along the bottom edge of every page hero (Harun 2026-11-21: "for the rest of the pages use the similar
 * style of mountain silhouette like what we did before this revamp"). These are the pre-revamp page-head bands
 * (`headBands.ts` at 979ee88), one ridge per page, drawn full width in a `0 0 1100 52` box with
 * `preserveAspectRatio="none"`, so the ridge always sits ON the hero's bottom edge at every width.
 * The Dashboard and Goals draw their goal range instead.
 */
import { EVEREST_OUTLINE } from './peakShapes';

export interface HeroBand { d: string; opacity: number; base?: { d: string; opacity: number } }

export const HERO_BAND_W = 1100;
export const HERO_BAND_H = 52;

/** Learn's ridge is Everest, the mountain the climb is on (Harun 2026-11-26: "the top header is not having mountain in learn
 * pal"; mountains follow real topography). Its real outline (`EVEREST_OUTLINE`, 0-100 both ways) is set on the right half,
 * x 540-1100, so the title side stays quiet, with low ground leading up to its foot. */
function everestBand(): string {
  const x0 = 540; const w = 1100 - x0; const top = 3;
  const pts = EVEREST_OUTLINE.map(([x, y]) => `L${(x0 + (x / 100) * w).toFixed(1)},${(top + (y / 100) * (HERO_BAND_H - top)).toFixed(1)}`);
  return `M0,${HERO_BAND_H} L180,50.5 L360,49.2 ${pts.join(' ')} L1100,${HERO_BAND_H} Z`;
}

const BANDS: Record<string, HeroBand> = {
  accounts: { d: 'M0,52 L130,24 L230,52 L360,32 L470,52 L600,20 L720,52 L860,30 L960,52 L1100,38 L1100,52 Z', opacity: 0.38 },
  analytics: { d: 'M0,52 L110,32 L200,52 L320,26 L430,52 L560,34 L680,52 L820,24 L920,52 L1040,36 L1100,52 Z', opacity: 0.34 },
  budgets: { d: 'M0,52 L140,30 L250,52 L380,24 L500,52 L640,30 L760,52 L900,26 L1000,52 L1100,40 L1100,52 Z', opacity: 0.38 },
  categories: { d: 'M0,52 L120,26 L220,52 L340,20 L450,52 L580,30 L690,52 L830,22 L930,52 L1100,36 L1100,52 Z', opacity: 0.4 },
  goals: { d: 'M0,52 L90,22 L160,52 L250,30 L330,52 L440,14 L540,52 L660,26 L750,52 L880,32 L970,52 L1100,36 L1100,52 Z', opacity: 0.45 },
  groups: { d: 'M0,52 L150,32 L270,52 L400,26 L520,52 L670,30 L790,52 L930,24 L1030,52 L1100,38 L1100,52 Z', opacity: 0.34 },
  investments: { d: 'M0,52 L140,40 L250,52 L390,32 L500,52 L650,24 L770,52 L910,18 L1020,52 L1100,14 L1100,52 Z', opacity: 0.32 },
  kit: { d: 'M0,52 L120,34 L230,52 L360,20 L500,52 L640,28 L760,52 L900,16 L1010,52 L1100,36 L1100,52 Z M892,16 L908,16 L906,11 L894,11 Z M894,11 L906,11 L904,6.5 L896,6.5 Z M896,6.5 L904,6.5 L902,2.5 L898,2.5 Z', opacity: 0.36 },
  learnpal: { d: everestBand(), opacity: 0.38 },
  pointspal: { d: 'M0,52 L70,34 L120,34 L180,52 L250,20 L360,20 L420,52 L500,38 L560,38 L620,52 L700,20 L820,20 L880,52 L960,30 L1020,30 L1075,52 L1100,46 L1100,52 Z', opacity: 0.42 },
  recurring: { d: 'M0,52 L150,30 L260,52 L400,24 L520,52 L660,32 L780,52 L920,26 L1020,52 L1100,42 L1100,52 Z', opacity: 0.3, base: { d: 'M0,44 L1100,44 L1100,52 L0,52 Z', opacity: 0.5 } },
  review: { d: 'M0,52 L120,28 L210,52 L320,18 L430,52 L560,30 L660,52 L800,22 L900,52 L1100,34 L1100,52 Z', opacity: 0.4 },
  rules: { d: 'M0,52 L130,28 L240,52 L370,22 L480,52 L620,32 L740,52 L880,24 L980,52 L1100,38 L1100,52 Z', opacity: 0.36 },
  transactions: { d: 'M0,52 L100,34 L190,52 L300,28 L410,52 L520,36 L640,52 L780,26 L880,52 L1010,38 L1100,52 Z', opacity: 0.33 },
};

/** Pages that had no band of their own borrow the nearest one. */
const ALIAS: Record<string, string> = {'learn': 'learnpal', 'ask': 'pointspal', 'basecamp': 'goals', 'settings': 'accounts', 'default': 'goals'};

export function heroBand(variant: string): HeroBand {
  return BANDS[variant] ?? BANDS[ALIAS[variant] ?? 'goals'] ?? BANDS.goals;
}

export const HERO_BAND_KEYS = Object.keys(BANDS);

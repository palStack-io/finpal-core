import React from 'react';
import { EVEREST, RIDGE, placeEverest, routePath, routeStops } from '../../utils/everestRoute';
import { MOUNTAIN_SILHOUETTES } from '../../utils/mountainSilhouettes';
import { T, ease, m, sec, useReducedMotion } from '../../motion';

/**
 * The onboarding's illustrations: one dusk ridge scene behind every screen and
 * four small glyphs for the four things the game screen names.
 *
 * *** FIXED COLOURS, NOT THEME TOKENS, ON PURPOSE. *** Onboarding is a dusk
 * "arrival" screen in both themes (see `onboardingContrast.test.ts`), so these
 * are literals measured against that surface, never `var(--...)`. Every shape is
 * decorative: `aria-hidden`, no text, no information that is not also in words.
 */
export const GOLD = '#f4c95d';
export const GOLD_DEEP = '#b7791f';

/**
 * The sky, ridges and a dotted gold route, pinned to the bottom of the viewport. *** `children`
 * ARE DRAWN BETWEEN THE BACK LAYERS AND THE NEAR RIDGE ***, so anything standing in the scene
 * has its feet behind the nearest ridge.
 */
/* *** THE REAL EVEREST AND THE SOUTH COL ROUTE (Phase 2d, 2026-10-15). *** This scene drew a triangle on an
   invented path; the owner's rule is that every mountain is the real peak. Everest is the real silhouette at one
   uniform scale; the far and near ridges are the catalogue's unmeasured ridge, so no peak is invented. */
const PLACE = placeEverest(650, 80, 400);
/** The trail walks in from the left of Base Camp (derived, so it can never start past it and walk backwards). */
const APPROACH_X = routeStops(PLACE)[0].x - 90;
const STOPS = routeStops(PLACE);

export const RidgeScene: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const layer: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
  const reduced = useReducedMotion();
  const fill = T.moves.fill;
  return (
    <div
      aria-hidden="true"
      data-onboarding-art="ridge-scene"
      data-move="ridge"
      data-reduced={reduced ? 'true' : 'false'}
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0,
        height: 'min(46vh, 420px)', pointerEvents: 'none', zIndex: 1,
      }}
    >
      <svg focusable="false" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" style={layer}>
        <defs>
          <radialGradient id="onb-glow" cx="50%" cy="100%" r="70%">
            <stop offset="0" stopColor={GOLD} stopOpacity="0.5" />
            <stop offset="1" stopColor={GOLD} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1200" height="420" fill="url(#onb-glow)" />
        <g fill={GOLD}>
          <circle cx="140" cy="60" r="2" /><circle cx="330" cy="30" r="1.5" />
          <circle cx="560" cy="80" r="1.6" /><circle cx="850" cy="40" r="2" />
          <circle cx="1040" cy="90" r="1.5" /><circle cx="1130" cy="30" r="1.8" />
        </g>
        <g transform="translate(0 130) scale(12)"><path d={RIDGE.body} fill="#1f5a40" opacity="0.8" /></g>
        <rect x="0" y="296" width="1200" height="124" fill="#1f5a40" opacity="0.8" />
        <g transform={`translate(${PLACE.x.toFixed(1)} ${PLACE.y.toFixed(1)}) scale(${PLACE.scale.toFixed(3)})`}>
          <path d={EVEREST.body} fill="#14402e" />
          {EVEREST.shade && <path d={EVEREST.shade} fill="#000000" opacity="0.28" />}
          {EVEREST.snow && <path d={EVEREST.snow} fill="#fbe9b4" opacity={EVEREST.snowOpacity} />}
        </g>
        {/* The route draws itself up the mountain (reduced: drawn at once), then the camps appear. */}
        <mask id="onb-route-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="1200" height="420">
          <m.path d={routePath(PLACE, APPROACH_X)} fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round"
            initial={reduced ? false : { pathLength: 0 }} animate={{ pathLength: 1 }}
            transition={reduced ? { duration: 0 } : { duration: sec(fill.duration * 2), ease: ease(fill.easing) }} />
        </mask>
        <path d={routePath(PLACE, APPROACH_X)} fill="none" stroke={GOLD} strokeWidth="3" strokeDasharray="4 9"
          strokeLinecap="round" opacity="0.85" mask="url(#onb-route-reveal)" />
        <g fill={GOLD}>
          {[STOPS[0], STOPS[3], STOPS[5]].map((c, i) => (
            <m.circle key={c.name} cx={c.x} cy={c.y} r="7" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              initial={reduced ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={reduced ? { duration: 0 } : { duration: sec(T.moves.pop.duration), ease: ease(T.moves.pop.easing), delay: sec(fill.duration) * (0.4 + i * 0.6) }} />
          ))}
        </g>
      </svg>
      {children}
      <svg focusable="false" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" style={{ ...layer, zIndex: 3 }}>
        <g transform="translate(0 255) scale(12)"><path d={RIDGE.body} fill="#0c2a1e" /></g>
        <rect x="0" y="410" width="1200" height="10" fill="#0c2a1e" />
      </svg>
    </div>
  );
};

/** A coin: the real thing coins are drawn as elsewhere in the app, a gold disc with a ring. */
export const CoinDisc: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 20 20">
    <circle cx="10" cy="10" r="9" fill={GOLD} stroke={GOLD_DEEP} strokeWidth="1.5" />
    <circle cx="10" cy="10" r="5.5" fill="none" stroke={GOLD_DEEP} strokeWidth="1.3" />
  </svg>
);

/** Everest, small: the real silhouette at one uniform scale, for the Mountains line. */
export const MountainGlyph: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 100 100">
    <path d={EVEREST.body} fill="#6fa387" />
    {EVEREST.shade && <path d={EVEREST.shade} fill="#000000" opacity="0.18" />}
    {EVEREST.snow && <path d={EVEREST.snow} fill="#ffffff" />}
  </svg>
);

/** Kit is gear you buy with coins; a compass says "equipment" without a store. */
export const CompassGlyph: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9.5" stroke="#f3f7ef" strokeWidth="1.6" />
    <path d="M12 4.5 L15 12 L12 19.5 L9 12Z" fill="#c2492a" />
    <path d="M12 4.5 L15 12 L9 12Z" fill="#f3f7ef" />
  </svg>
);

export const BadgeGlyph: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9.5" stroke="#6ee7a0" strokeWidth="1.8" />
    <path d="M7.5 12.5 L10.7 15.5 L16.5 8.8" stroke="#6ee7a0" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Two example peaks for the Mountains screen, both real: Everest (steep, clay) and Table Mountain (low, flat
 *  topped, sage), at the same uniform scale. */
const TABLE = MOUNTAIN_SILHOUETTES[0];
export const PeakExamples: React.FC = () => (
  <svg aria-hidden="true" focusable="false" data-onboarding-art="peak-examples"
    width="150" height="64" viewBox="0 0 150 64" style={{ margin: '0.25rem 0 0.75rem' }}>
    <g transform="translate(2 2) scale(0.6)">
      <path d={EVEREST.body} fill="#c2623e" />
      {EVEREST.shade && <path d={EVEREST.shade} fill="#000000" opacity="0.18" />}
      {EVEREST.snow && <path d={EVEREST.snow} fill="#ffffff" />}
    </g>
    <g transform={`translate(84 ${62 - TABLE.boxHeight * 0.64}) scale(0.64)`}>
      <path d={TABLE.body} fill="#6fa387" />
    </g>
  </svg>
);

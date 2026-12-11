import React from 'react';
import { EVEREST, RIDGE, SUMMIT_M, climbPoint, placeEverest, routePath, routeStops } from '../utils/everestRoute';
import { T, ease, m, sec, useReducedMotion } from '../motion';
import { useMediaQuery } from '../hooks/useMediaQuery';

/**
 * The Basecamp panorama. One dusk scene: Everest large, a dotted gold route climbing it with a dot at the
 * household's altitude and a flag on the summit. No figure stands in the scene: the dot is where you are.
 *
 * *** THE SCENE PRINTS NO FIGURE. *** The altitude is written once, in the page's hero; drawing "8,181 m" here
 * too would put one number on one page through two code paths. And no text sits on this fixed-dark scene, so it
 * needs no contrast measuring (a fixed-dark shell cannot use the theme's text tokens).
 *
 * *** THE CONTAINER'S ASPECT RATIO EQUALS THE VIEWBOX'S, SO PERCENTAGES MAP EXACTLY ONTO ROUTE COORDINATES. ***
 */

/* *** EVEREST IS THE REAL MOUNTAIN NOW (Phase 2d, 2026-10-15). *** It used to be a triangle on an invented
   route, which broke the owner's topography rule. The body and snow are the real silhouette
   (`utils/mountainSilhouettes.ts`), placed at one uniform scale with the summit where the flag always stood,
   and the route is the South Col route with every camp at its true elevation (`utils/everestRoute.ts`). */
const PLACE = placeEverest(560, 42, 300);
const APPROACH_X = 110;
const STOPS = routeStops(PLACE);

/** The point `f` (0..1 of 8,849 m) on the climb. Below Base Camp it is on the approach trail; above, between
 *  the real camps by elevation. Pure, so it is testable. */
export function routePoint(f: number): { x: number; y: number } {
  const clamped = Math.min(1, Math.max(0, f));
  return climbPoint(PLACE, clamped * SUMMIT_M, APPROACH_X);
}

const WIDE_VIEW = { x: 0, y: 0, w: 900, h: 300 };
// On a phone: crop to the route and the mountain (x 60..720) so they are ~40% larger, with a little sky.
const NARROW_VIEW = { x: 60, y: -30, w: 660, h: 330 };

/** `at_summit` is accepted so callers pass the wallet's everest as is; the flag is drawn either way. */
export const BasecampScene: React.FC<{ altitude_m: number; summit_m: number; at_summit?: boolean }> = ({
  altitude_m, summit_m,
}) => {
  const narrow = useMediaQuery('(max-width: 640px)');
  const vb = narrow ? NARROW_VIEW : WIDE_VIEW;
  const f = summit_m > 0 ? Math.min(1, Math.max(0, altitude_m / summit_m)) : 0;
  const here = routePoint(f);
  const path = routePath(PLACE, APPROACH_X);
  const reduced = useReducedMotion();
  const fill = T.moves.fill;
  /* Phase 2d motion: the route draws itself up the mountain, the camps pop in one after another, then the
     household's marker lands where it is. Reduced: everything drawn at once. */
  const draw = reduced ? { initial: false as const } : {
    initial: { pathLength: 0 },
    animate: { pathLength: 1 },
    transition: { duration: sec(fill.duration * 2), ease: ease(fill.easing) },
  };
  const camp = (i: number) => reduced ? { initial: false as const } : {
    initial: { scale: 0.6, opacity: 0 },
    animate: { scale: 1, opacity: 1 },
    transition: { duration: sec(T.moves.pop.duration), ease: ease(T.moves.pop.easing), delay: sec(fill.duration) * (i / STOPS.length) * 2 },
  };
  const markerIn = reduced ? { initial: false as const } : {
    initial: { scale: 0.6, opacity: 0 },
    animate: { scale: 1, opacity: 1 },
    transition: { duration: sec(T.moves.pop.duration), ease: ease(T.moves.pop.easing), delay: sec(fill.duration * 2) },
  };

  return (
    <div
      className="basecamp__panorama"
      data-testid="basecamp-scene"
      data-move="basecamp"
      data-reduced={reduced ? 'true' : 'false'}
      style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
    >
      <svg
        data-testid="everest-peak"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        aria-hidden="true"
        focusable="false"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <defs>
          <radialGradient id="bc-glow" cx="62%" cy="100%" r="60%">
            <stop offset="0" stopColor="#f4c95d" stopOpacity="0.45" />
            <stop offset="1" stopColor="#f4c95d" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#bc-glow)" />
        <g fill="#f4c95d">
          <circle cx="90" cy="40" r="1.8" /><circle cx="260" cy="22" r="1.4" /><circle cx="820" cy="46" r="1.8" />
          <circle cx="700" cy="14" r="1.4" /><circle cx="40" cy="96" r="1.4" />
        </g>
        {/* The far range: an unmeasured ridge (no invented peak), behind Everest. */}
        <g transform="translate(0 90) scale(9)"><path d={RIDGE.body} fill="#1f5a40" opacity="0.8" /></g>
        <rect x="0" y="216" width="900" height="84" fill="#1f5a40" opacity="0.8" />
        {/* Everest, the real silhouette, one uniform scale. */}
        <g transform={`translate(${PLACE.x.toFixed(1)} ${PLACE.y.toFixed(1)}) scale(${PLACE.scale.toFixed(3)})`}>
          <path d={EVEREST.body} fill="#14402e" />
          {EVEREST.shade && <path d={EVEREST.shade} fill="#000000" opacity="0.28" />}
          {EVEREST.snow && <path d={EVEREST.snow} fill="#fbe9b4" opacity={EVEREST.snowOpacity} />}
        </g>
        {/* The valley floor under the trail (the trail is drawn over it): the same unmeasured ridge, darker. */}
        <g transform="translate(0 168) scale(9)"><path d={RIDGE.body} fill="#0c2a1e" /></g>
        <rect x="0" y="290" width="900" height="10" fill="#0c2a1e" />
        {/* The dotted route is revealed by a mask that draws itself, so the dots stay dots (animating the
            route's own pathLength would replace its dash pattern with a solid line). */}
        <mask id="bc-route-reveal" maskUnits="userSpaceOnUse" x={vb.x} y={vb.y} width={vb.w} height={vb.h}>
          <m.path d={path} fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" {...draw} />
        </mask>
        <path d={path} fill="none" stroke="#f4c95d" strokeWidth="2.6" strokeDasharray="3 7" strokeLinecap="round" mask="url(#bc-route-reveal)" />
        {/* The named camps, Base Camp to the South Summit; the summit carries the flag instead. */}
        <g fill="#f4c95d">
          {STOPS.slice(0, -1).map((c, i) => (
            <m.circle key={c.name} cx={c.x} cy={c.y} r={i === 0 ? 4.5 : 3.4} data-camp={c.name}
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }} {...camp(i)} />
          ))}
        </g>
        <path d={`M${STOPS[STOPS.length - 1].x - 3} 44 V14 L${STOPS[STOPS.length - 1].x + 22} 24 L${STOPS[STOPS.length - 1].x - 3} 34`} fill="#c2492a" stroke="#c2492a" strokeWidth="1" />
        {/* Where the household is on the climb: a dot, no figure. */}
        <m.circle data-testid="everest-peak-marker" cx={here.x} cy={here.y} r="6" fill="#f4c95d" stroke="#b7791f" strokeWidth="1.8"
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }} {...markerIn} />
      </svg>
    </div>
  );
};

export default BasecampScene;

import React from 'react';
import { T, ease, m, quietFade, sec, staggerDelay, useQuietEntrance, useReducedMotion } from '../motion';
import { HERO_BAND_H, HERO_BAND_W, heroBand } from '../utils/heroBands';

/**
 * PageHero's default art: the page's own ridge, ON the hero's bottom edge (Harun 2026-11-21: the pre-revamp
 * silhouette style, and the mountains must touch the bottom of the hero). Geometry is the old page-head bands
 * (`utils/heroBands.ts`): a `0 0 1100 52` drawing stretched with `preserveAspectRatio="none"`, so the ridge's foot is
 * the hero's bottom edge at every width. Two layers for depth: the same ridge mirrored and set back, then the ridge.
 * Decorative: `aria-hidden`, no pointer events, never a fact.
 *
 * Motion: the back layer, then the front, rise a few px on arrival (~60 ms apart); a quiet fade on a repeat visit;
 * still and complete under reduced motion. Only transform and opacity move.
 */
export const HeroRidge: React.FC<{ variant?: string }> = ({ variant = 'default' }) => {
  const reduced = useReducedMotion();
  const quiet = useQuietEntrance();
  const band = heroBand(variant);
  const layer = (index: number) => reduced ? { initial: false as const } : quiet
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: quietFade }
    : {
      initial: { opacity: 0, y: T.moves.rise.y },
      animate: { opacity: 1, y: 0 },
      transition: { duration: sec(T.moves.rise.duration), ease: ease(T.moves.rise.easing), delay: 0.1 + staggerDelay(index) },
    };
  return (
    <svg className="fp-hero-ridge" data-testid="hero-ridge" data-band={variant}
      viewBox={`0 0 ${HERO_BAND_W} ${HERO_BAND_H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <m.g {...layer(0)}>
        {/* The far ridge: the same outline mirrored, so the two never line up peak for peak. */}
        <path d={band.d} className="fp-hero-ridge__back" transform={`translate(${HERO_BAND_W} 0) scale(-1 1)`} />
      </m.g>
      <m.g {...layer(1)}>
        <path d={band.d} className="fp-hero-ridge__front" />
        {band.base && <path d={band.base.d} className="fp-hero-ridge__base" />}
      </m.g>
    </svg>
  );
};

export default HeroRidge;

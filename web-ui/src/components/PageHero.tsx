import React, { useLayoutEffect } from 'react';
import { T, ease, m, quietFade, sec, useQuietEntrance, useReducedMotion } from '../motion';
import { HeroRidge } from './HeroRidge';

/**
 * The page hero: ONE component for every page (Harun 2026-11-20, `finPal/docs/design/finpal-design-brief.md`,
 * "The page hero"). First used by the Dashboard (Dashboard C); Budgets C and the rest adopt it next.
 *
 *   ┌──────────────────────────────────────────────────────────────────────────────────────────┐
 *   │ Title (30 px)  [context pill]                                      [ action ]  or  art   │
 *   │ the page's one answer                                                         (bottom-   │
 *   │                                                                                right)    │
 *   └──────────────────────────────────────────────────────────────────────────────────────────┘
 *
 * Full content width, 260 px tall on a wide screen (min-height: it grows rather than clip a long language), 24 px radius, 28 x 32 px padding, the deep-green evening
 * sky. Left: the title (the page's only h1), a context pill ("November so far") and the page's one answer. Right:
 * EITHER the page's one primary action OR art (the mountain range, Dashboard and Goals), anchored bottom-right, about
 * 560 px wide. Nothing else lives in it: lessons (This week, Why cards) sit directly below, never inside.
 * Under 1280 px it stacks (title, pill, answer, then the action or the art full width) and grows to fit (the
 * `@media (max-width: 1279px)` block in `finpal-theme.css`); the pill wraps rather than clips.
 *
 * Inside the hero the text tokens are white-on-sky (`--text-primary` and friends are redefined on `.fp-page-hero`),
 * and `background-color` sits under the gradient, so the contrast walk measures against dark green. Art brings its
 * own tokens (the range's live on `.fp-hero-range`).
 *
 * *** EVERY HERO CARRIES THE MOUNTAINS (Harun 2026-11-20). *** With no `art`, the hero draws a quiet ridgeline along
 * its bottom edge (`HeroRidge`, real-ridge filled style, low contrast, aria-hidden, drawn once, still under reduced
 * motion). It is a backdrop layer, not the art slot, so a page keeps its one action top-right and its answer keeps the
 * full width. `ridge` names the page (each page wears its own, stable ridge); `ridge={false}` is for a hero that
 * truly must not have one. The Dashboard and Goals pass their goal range as `art` and get no ridge.
 *
 * On a phone (under 600 px) the hero is compact, about 180-200 px: title, one answer, the silhouette (design brief
 * "No wasted real estate"); the rules live in `styles/revamp.css`.
 *
 * Motion (brief, "Motion"): the hero fades and settles (a 12 px rise, 400 ms, ease-out) on the first visit of the
 * session, a quiet fade after that, and nothing at all under reduced motion. It never keeps a transform.
 */
/** The colour areas (approved on the canvas 2026-11-26). */
export type HeroArea = 'green' | 'learn' | 'retirement' | 'invest' | 'tax' | 'ask' | 'points';

/** The body carries the area too, so links, chips and labels BELOW the hero read the same --area-ink. A page with no
 *  hero (Ask) calls this directly. */
export function useBodyArea(area?: HeroArea): void {
  // Layout effect, not effect: set before the first paint, so links below the hero never flash green (review).
  useLayoutEffect(() => {
    if (!area) return undefined;
    document.body.dataset.area = area;
    return () => { if (document.body.dataset.area === area) delete document.body.dataset.area; };
  }, [area]);
}

export interface PageHeroProps {
  /** The page title: rendered as the page's one h1. */
  title: React.ReactNode;
  /** The context pill beside the title, e.g. "November so far". */
  pill?: React.ReactNode;
  /** The page's one answer, under the title (the Dashboard's four figures). */
  answer?: React.ReactNode;
  /** The page's one primary action, top-right. Use this OR `art`. */
  action?: React.ReactNode;
  /** Art anchored bottom-right (the range). Use this OR `action`. */
  art?: React.ReactNode;
  /** id for the h1, so the section is named by it. */
  titleId?: string;
  /** A row pinned to the hero's bottom edge, under the answer (the Goals totals). */
  foot?: React.ReactNode;
  /** Where the answer sits: under the title (default) or at the hero's FOOT, along the bottom edge (Harun 2026-11-21:
   *  the Dashboard's four figures and the Goals totals sit near the bottom). */
  answerAt?: 'top' | 'foot';
  /** `compact` = a shorter hero (about 180 px) for pages whose work starts right away: Learn and Ask (Harun 2026-11-21). */
  size?: 'regular' | 'compact';
  /** The default ridgeline's variant (the page's key), or false for none. Ignored when `art` is given. */
  ridge?: string | false;
  /** Redesign W1 (2026-11-26): the area this page belongs to; its hero, mountains, labels and links wear that area's
   *  colour (finpal-theme.css `[data-area]`). Omitted = finPal green, exactly as before. */
  area?: HeroArea;
  'data-testid'?: string;
}

const HERO_FOOT = 'fp-page-hero--foot';
const HERO_COMPACT = 'fp-page-hero--compact';

export const PageHero: React.FC<PageHeroProps> = ({
  title, pill, answer, foot, action, art, titleId = 'page-hero-title', ridge = 'default', answerAt = 'top', size = 'regular', area, ...rest
}) => {
  useBodyArea(area);
  const atFoot = answerAt === 'foot' || Boolean(foot);
  const compact = size === 'compact';
  const reduced = useReducedMotion();
  const quiet = useQuietEntrance();
  const motion = reduced ? { initial: false as const } : quiet
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: quietFade }
    : {
      initial: { opacity: 0, y: 12 },
      animate: { opacity: 1, y: 0 },
      transition: { duration: sec(T.duration.slow), ease: ease('enter') },
    };
  return (
    <m.section
      className={`fp-page-hero ${art ? 'fp-page-hero--art' : ridge === false ? '' : 'fp-page-hero--ridge'} ${atFoot ? HERO_FOOT : ''} ${compact ? HERO_COMPACT : ''}`.trim()}
      aria-labelledby={titleId}
      data-testid={rest['data-testid']}
      data-area={area}
      {...motion}
    >
      {!art && ridge !== false && <HeroRidge variant={ridge} />}
      <div className="fp-page-hero__body">
        <div className="fp-page-hero__head">
          <h1 id={titleId} className="page-title fp-page-hero__title">{title}</h1>
          {pill && <span className="fp-page-hero__pill" data-testid="page-hero-pill">{pill}</span>}
        </div>
        {answer && <div className="fp-page-hero__answer">{answer}</div>}
        {foot && <div className="fp-page-hero__foot">{foot}</div>}
      </div>
      {action && !art && <div className="fp-page-hero__action">{action}</div>}
      {art && <div className="fp-page-hero__art">{art}</div>}
    </m.section>
  );
};

export default PageHero;

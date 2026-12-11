import React from 'react';
import { GuideButton } from './guide/GuideButton';
import { PageGuide } from './guide/PageGuide';
import type { GuidePage } from '../services/onboardingService';

/**
 * The row directly under a page hero: whose figures these are (the scope line), the page's "?" (its tips card), and
 * the page's own tools (the member filter, a secondary menu). First built for Dashboard C (`.fp-dash-toolbar`), shared
 * by every revamped page since Wave 0 (2026-11-20) so the hero holds nothing but its one answer.
 *
 * The tips card itself mounts here too, under the row, folded after the first dismissal anywhere (`guideAutoOpens`).
 * `guideOnDemand` keeps it closed until the "?" asks (the Dashboard).
 */
export const PageToolbar: React.FC<{
  scope?: React.ReactNode;
  guide?: GuidePage;
  guideOnDemand?: boolean;
  children?: React.ReactNode;
  'data-testid'?: string;
}> = ({ scope, guide, guideOnDemand = true, children, ...rest }) => (
  /* The wrapper anchors the tips card: it floats under the help button as a pop-up, over the page, instead of pushing
     the page down (Harun 2026-11-21: "instead of taking real estate can it be a pop up chat block with an x"). */
  <div className="fp-page-toolbar-wrap">
    <div className="fp-page-toolbar" data-testid={rest['data-testid']}>
      <span className="fp-page-toolbar__scope">{scope}</span>
      <div className="fp-page-toolbar__tools">
        {guide && <GuideButton page={guide} always={guideOnDemand} />}
        {children}
      </div>
    </div>
    {guide && <PageGuide page={guide} onDemand={guideOnDemand} floating />}
  </div>
);

export default PageToolbar;

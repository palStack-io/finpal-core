import React from 'react';
import { HelpCircle } from 'lucide-react';
import { isGuideOpen, useGuideStore } from '../../store/guideStore';
import type { GuidePage } from '../../services/onboardingService';

/**
 * A small help button in the page header (Nova, in the hosted edition): the way back to the card once it is dismissed.
 *
 * In the header's action slot and NOT the bottom-right corner, which already holds
 * the coin-award card. Absent until the card has been dismissed: before that the
 * card itself is the entry point and a second control would say the same thing twice.
 * Decorative image, real accessible name on the button.
 */
/** `always`: shown even before the card was ever dismissed, for a page that draws no card until asked (the Dashboard,
 *  Dashboard C 2026-11-20: the tips card is gone and the "?" is the only way to it). */
/* Wave 0 (critique C3): the "?" is there whenever the card is folded, so a page whose card never opened by itself
   (another page's card was put away first, or a phone) still has the way to it. */
export const GuideButton: React.FC<{ page: GuidePage; always?: boolean }> = ({ page, always = false }) => {
  const { status, pages, dismissed, reopened, reopen } = useGuideStore();
  if (status !== 'ready' || !pages[page]) return null;
  if (!always && isGuideOpen({ status, pages, dismissed, reopened }, page)) return null;
  return (
    <button type="button" id={`guide-button-${page}`} className="fp-guide-btn" aria-label="About this page"
            onClick={() => reopen(page)}>
      <HelpCircle size={20} aria-hidden="true" style={{ color: 'var(--brand-main-green)' }} />
    </button>
  );
};

export default GuideButton;

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { GuideArt } from './GuideArt';
import { guideAutoOpens, useGuideStore } from '../../store/guideStore';
import type { GuidePage } from '../../services/onboardingService';
import { GuideTour } from './GuideTour';

/**
 * "What is this page for", once, then on request.
 *
 * *** RENDERS NOTHING UNTIL IT KNOWS, AND NOTHING IF IT CANNOT FIND OUT. *** Showing
 * the card while the dismissal state loads would flash it at everyone who already
 * dismissed it; a failed lookup is far more often a blip than a new user, and the
 * card is a nicety, not the only route to anything.
 *
 * *** A LANDMARK, NOT A DIALOG. *** The card does not trap the page; the tour does.
 */
/** `onDemand`: the card opens only when the page's guide button asks for it (`reopen`), never on first visit. The
 *  Dashboard uses it (Dashboard C, 2026-11-20): its tips card was removed from the page, the "?" stays. */
/** `floating`: the card is a pop-up under the help button (the page toolbar), with an X and Escape to close, so it never
 *  pushes the page down (Harun 2026-11-21). */
const GUIDE_POP = 'fp-guide-card fp-guide-card--pop';

export const PageGuide: React.FC<{ page: GuidePage; onDemand?: boolean; floating?: boolean }> = ({ page, onDemand = false, floating = false }) => {
  const { status, pages, dismissed, reopened, touring, load, dismiss, closeReopened, startTour } =
    useGuideStore();

  // Core's web UI is English-only (no language layer), so it asks for English.
  useEffect(() => { void load('en'); }, [load]);

  // Leaving the page ends a tour or a reopened card: neither may restart unprompted on return.
  useEffect(() => () => {
    const s = useGuideStore.getState();
    if (s.touring === page) useGuideStore.setState({ touring: null });
    if (s.reopened === page) useGuideStore.setState({ reopened: null });
  }, [page]);

  const copy = pages[page];
  if (status !== 'ready' || !copy) return null;

  /* Wave 0 (critique C3): after the first dismissal on ANY page, every card stays folded behind the "?"; on a phone it
     starts folded. `guideAutoOpens` is the one rule (guideStore.ts). */
  const autoOpen = !onDemand && guideAutoOpens({ status, pages, dismissed }, page);
  const open = autoOpen || reopened === page;
  const id = `guide-${page}`;
  // Close = the same as "Got it": put the card away and hand focus back to the help button.
  const close = async () => {
    if (!autoOpen) closeReopened(); else await dismiss(page);
    setTimeout(() => document.getElementById(`guide-button-${page}`)?.focus(), 0);
  };

  return (
    <>
      {open && (
        <section aria-labelledby={id} className={floating ? GUIDE_POP : 'fp-guide-card'} data-guide-card={page}
          onKeyDown={floating ? (e) => { if (e.key === 'Escape') { e.preventDefault(); void close(); } } : undefined}>
          {floating && (
            <button type="button" className="fp-guide-card__close" aria-label="Close the tips" onClick={() => { void close(); }}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
          <GuideArt page={page} size={floating ? 56 : 72} />
          <div className="fp-guide-card-body">
            <h2 id={id} className="fp-item-title">{copy.heading}</h2>
            {copy.lines.map((line) => (
              <p key={line} style={{ color: 'var(--text-primary)', fontSize: '16px', lineHeight: 1.55, marginTop: '6px' }}>
                {line}
              </p>
            ))}
            <div className="fp-guide-card-actions">
              <button
                type="button"
                className="fp-guide-ghost"
                onClick={async () => {
                  if (!autoOpen) closeReopened(); else await dismiss(page);
                  // The card is about to unmount with focus inside it; hand focus to the help button
                  // (it appears as the card goes) instead of letting it fall to <body>.
                  setTimeout(() => document.getElementById(`guide-button-${page}`)?.focus(), 0);
                }}
              >
                Got it
              </button>
              {/* 2026-11-18 (polish audit X-09): one card per page meant dismissing six; this puts every one away. */}
              {autoOpen && (
                <button
                  type="button"
                  className="fp-guide-quiet"
                  data-testid="guide-hide-all"
                  onClick={async () => {
                    const all = Object.keys(pages) as GuidePage[];
                    for (const p of all) {
                      if (!useGuideStore.getState().dismissed.includes(p)) await dismiss(p);
                    }
                    setTimeout(() => document.getElementById(`guide-button-${page}`)?.focus(), 0);
                  }}
                >
                  Hide these tips on every page
                </button>
              )}
              {copy.tour && copy.tour.length > 0 && (
                /* Never a filled button: the page's one primary action lives in the hero (critique C3, X-09). */
                <button
                  type="button"
                  className="fp-guide-ghost"
                  onClick={() => startTour(page)}
                >
                  Show me around
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      {touring === page && copy.tour && <GuideTour page={page} steps={copy.tour} />}
    </>
  );
};

export default PageGuide;

/**
 * The one not-advice line (redesign A2, Harun 2026-11-25: "we need to add that we are not financial advisors ... so we
 * are legally protected"). Every money page and the sidebar footer print THIS component, never their own wording, so
 * the line stays one sentence everywhere. Variants: investmentPal adds that finPal never says what to buy or sell; the
 * tax pals add a tax preparer.
 */
import React from 'react';

export type NotAdviceVariant = 'default' | 'invest' | 'tax';

const BASE = 'finPal explains money; it is not financial, tax or legal advice.';
const NOT_ADVICE: Record<NotAdviceVariant, string> = {
  default: `${BASE} For a big decision, talk to a fiduciary.`,
  invest: `finPal never tells you what to buy or sell. ${BASE} For a big decision, talk to a fiduciary.`,
  tax: `${BASE} For a big decision, talk to a fiduciary or a tax preparer.`,
};

export const NotAdvice: React.FC<{ variant?: NotAdviceVariant }> = ({ variant = 'default' }) => {
  return (
    <p className="fp-not-advice" data-testid="not-advice">
      {NOT_ADVICE[variant]}
    </p>
  );
};

export default NotAdvice;

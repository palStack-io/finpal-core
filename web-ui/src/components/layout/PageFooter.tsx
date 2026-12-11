/**
 * The one footer under every signed-in page (Harun 2026-12-10): the palStack mark, "Part of the palStack ecosystem",
 * and under it the one not-advice line, which used to sit in the sidebar. Pages no longer draw their own footer.
 */
import React from 'react';
import { getBranding } from '../../config/branding';
import { NotAdvice } from '../NotAdvice';

export const PageFooter: React.FC = () => {
  const branding = getBranding('USD');   // parentBrand is palStack in every currency
  return (
    <footer className="fp-app-footer">
      <img src="/palStack.png?v=2611" alt="" aria-hidden="true" className="fp-app-footer-mark" />
      <p className="fp-meta">Part of the {branding.parentBrand} ecosystem</p>
      <NotAdvice />
    </footer>
  );
};

export default PageFooter;

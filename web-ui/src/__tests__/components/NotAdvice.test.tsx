/** Redesign A2 (Harun 2026-11-25: "we need to add that we are not financial advisors so we are legally protected"). */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NotAdvice } from '../../components/NotAdvice';

const DEFAULT = 'finPal explains money; it is not financial, tax or legal advice. For a big decision, talk to a fiduciary.';

describe('NotAdvice', () => {
  it('says the one line by default', () => {
    render(<NotAdvice />);
    expect(screen.getByTestId('not-advice')).toHaveTextContent(DEFAULT);
  });
  it('investmentPal adds that finPal never says what to buy or sell', () => {
    render(<NotAdvice variant="invest" />);
    expect(screen.getByTestId('not-advice')).toHaveTextContent(`finPal never tells you what to buy or sell. ${DEFAULT}`);
  });
  it('the tax pals add a tax preparer', () => {
    render(<NotAdvice variant="tax" />);
    expect(screen.getByTestId('not-advice')).toHaveTextContent(
      'finPal explains money; it is not financial, tax or legal advice. For a big decision, talk to a fiduciary or a tax preparer.');
  });
});

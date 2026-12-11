/** Harun 2026-12-10: the not-advice line sits at the bottom of every page, under "Part of the palStack ecosystem",
 * not in the sidebar. */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageFooter } from '../../components/layout/PageFooter';

describe('PageFooter', () => {
  it('puts the not-advice line under the ecosystem line', () => {
    render(<PageFooter />);
    const eco = screen.getByText(/Part of the palStack ecosystem/);
    const line = screen.getByTestId('not-advice');
    expect(eco.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

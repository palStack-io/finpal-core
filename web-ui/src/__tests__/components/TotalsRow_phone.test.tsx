/**
 * QA / UX audit 2026-11-20 P0-1: at 390px the headline figures broke apart ("−" alone over "$3,521.80" on the
 * Dashboard; "+$27,950.00−" on Transactions). jsdom cannot measure line boxes, so this pins what makes the figure
 * one unit (nowrap + tabular figures + the [data-amount] hook the e2e walk measures) and the phone layout rule
 * that gives the figure a full-width row instead of a ~110px half column. The rendered check is the walk's job.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { TotalsRow } from '../../components/dashboard/TotalsRow';

describe('TotalsRow figures at phone width', () => {
  it('renders each figure as one unbreakable, tabular unit', () => {
    render(<TotalsRow cells={[
      { label: 'Net Worth', value: '−$3,521.80' },
      { label: 'Total expenses', value: '−$16,009.74' },
    ]} />);
    for (const text of ['−$3,521.80', '−$16,009.74']) {
      const el = screen.getByText(text);
      expect(el).toHaveAttribute('data-amount');
      expect(el.style.whiteSpace).toBe('nowrap');
      expect(el.style.fontVariantNumeric).toContain('tabular-nums');
      expect(el.className).toContain('fp-totals__value');
    }
  });

  it('stacks the strip into full-width rows under 480px, with the figure on a 22px step', () => {
    const css = readFileSync(resolve(__dirname, '../../styles/finpal-theme.css'), 'utf8');
    const block = css.slice(css.indexOf('@media (max-width: 479px)'));
    expect(css).toContain('@media (max-width: 479px)');
    expect(block).toMatch(/\.fp-totals\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(block).toMatch(/\.fp-totals__value\s*\{[^}]*font-size:\s*22px/);
  });
});

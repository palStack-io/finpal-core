/**
 * Investments, Wave 3 (2026-11-20): the hero's figures are the SERVER's `totals` (never summed here), the holdings are
 * one row each (no sideways table at 390), Add a holding is the one primary, Refresh prices is a quiet tool, and a row
 * still opens the holding to edit it.
 *
 * Ported from finpal-premium f42f57a: web-ui/src/__tests__/pages/InvestmentsWave3.test.tsx (no investmentPal in core),
 * plus the empty state (Review Focus 1).
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Investments } from '../../pages/Investments';
import { ToastProvider } from '../../contexts/ToastContext';

const mount = () => render(<ToastProvider><MemoryRouter><Investments /></MemoryRouter></ToastProvider>);

beforeAll(() => { api.defaults.adapter = 'http'; });

const holding = (id: number, symbol: string, name: string, extra: Record<string, unknown>) => ({
  id, portfolio_id: 1, symbol, name, shares: 9, purchase_price: 200, current_price: 268, cost_basis: 1800,
  current_value: 2412, gain_loss: 612, gain_loss_percentage: 34, purchase_date: '2026-01-02', notes: '', sector: '',
  industry: '', last_update: '2026-11-20T09:30:00', ...extra,
});

beforeEach(() => {
  cleanup();
  useAuthStore.setState({ user: { id: 'a@test.com', name: 'A', default_currency_code: 'USD' } as never, token: 't', refreshToken: 'r', isAuthenticated: true });
  server.use(
    http.get('*/api/v1/investments/quote/:symbol', () => HttpResponse.json({ success: false })),
    http.get('*/api/v1/investments/history/:symbol', () => HttpResponse.json({ success: false })),
    http.get('*/api/v1/investments/portfolios', () => HttpResponse.json({ success: true, portfolios: [{ id: 1, name: 'Main' }] })),
    http.get('*/api/v1/investments/holdings', () => HttpResponse.json({
      success: true,
      holdings: [holding(1, 'VTI', 'Total market index', {}), holding(2, 'BND', 'Bond index', { current_value: 871.2, gain_loss: -18.2 })],
      // Deliberately NOT the sum of the rows: the page must print the server's figure, not its own.
      totals: { worth_now: 4128.2, put_in: 3915.8, gain: 212.4, gain_percent: 5.42, count: 2 },
    })),
  );
});

describe('Investments, Wave 3', () => {
  it("prints the server's totals in the hero", async () => {
    mount();
    const hero = await screen.findByTestId('investments-hero');
    expect(hero).toHaveTextContent('$4,128.20');
    expect(hero).toHaveTextContent('$212.40');
    expect(hero).not.toHaveTextContent('$3,283.20');
  });

  it('lists one row per holding with its value, and a loss in ink with a minus sign', async () => {
    mount();
    const list = await screen.findByTestId('holdings-list');
    expect(within(list).getByText('Total market index')).toBeInTheDocument();
    expect(within(list).getAllByText('$2,412.00').length).toBeGreaterThan(0);
    expect(list.textContent).toContain('−\u2060$18.20');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('has one filled primary (Add a holding) and a quiet Refresh prices', async () => {
    mount();
    const hero = await screen.findByTestId('investments-hero');
    expect(within(hero).getByRole('button', { name: /Add a holding/ })).toBeInTheDocument();
    expect(within(hero).queryByRole('button', { name: /Refresh prices/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Refresh prices/i })).toHaveClass('fp-tool-btn');
  });

  it('opens a holding from its row', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: /Open Total market index/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it("shows a holding in its own currency and the hero in the reader's (2026-11-21)", async () => {
    useAuthStore.setState({ user: { id: 'a@test.com', name: 'A', default_currency_code: 'GBP' } as never });
    server.use(http.get('*/api/v1/investments/holdings', () => HttpResponse.json({
      success: true,
      holdings: [holding(1, 'VTI', 'Total market index', { currency_code: 'USD' })],
      // The server restates the dollar holding in pounds for the totals.
      totals: { worth_now: 1929.6, put_in: 1440, gain: 489.6, gain_percent: 34, count: 1 },
    })));
    mount();
    const list = await screen.findByTestId('holdings-list');
    expect(list.textContent).toContain('$2,412.00');
    expect(list.textContent).not.toContain('£2,412.00');
    expect(screen.getByTestId('investments-hero')).toHaveTextContent('£1,929.60');
  });

  it('draws the performance card from the server', async () => {
    mount();
    await screen.findByTestId('holdings-list');
    expect(await screen.findByTestId('investments-performance')).toBeInTheDocument();
  });

  it('a brand-new self-host with no holdings shows the empty state, no NaN or undefined', async () => {
    server.use(
      http.get('*/api/v1/investments/portfolios', () => HttpResponse.json({ success: true, portfolios: [] })),
      http.get('*/api/v1/investments/holdings', () => HttpResponse.json({
        success: true, holdings: [],
        totals: { worth_now: 0, put_in: 0, gain: 0, gain_percent: null, count: 0 },
        breakdown: { by_holding: [], by_sector: [], held_since: null, today: null, a_year: null, notes: [] },
      })),
    );
    mount();
    expect(await screen.findByText(/No holdings yet/)).toBeInTheDocument();
    const hero = screen.getByTestId('investments-hero');
    expect(hero).toHaveTextContent('Add a holding to see what it is worth.');
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
    expect(screen.queryByTestId('investments-totals')).not.toBeInTheDocument();
  });
});

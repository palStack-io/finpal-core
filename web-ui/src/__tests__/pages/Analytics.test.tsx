/**
 * Analytics must not display numbers it did not compute.
 *
 * Every metric card used to receive a hardcoded change string — "+12.5%",
 * "+8.3%", "+15.2%", "+2.1%" on Overview and "+5.2%", "+3.1%", "+8.7%" on Cash
 * Flow — so a brand-new account with no transactions was told its income was up
 * 12.5% on the previous period. The Income Sources pie split total income
 * 75/20/5 across invented "Primary"/"Secondary"/"Other" labels, and four fixed
 * sentences asserted a healthy savings rate and debt ratio regardless of the
 * data.
 *
 * These tests assert on what reaches the screen, because the failure mode was a
 * page that rendered perfectly while being wrong.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Analytics } from '../../pages/Analytics';

// A WILDCARD ORIGIN, not a hardcoded one. `*/api/v1/x` matches that path on ANY
// origin, which is what makes these tests independent of whatever base URL the
// environment hands axios.
//
// `http://localhost` worked on a developer's machine and matched NOTHING in CI,
// where the requests arrive relative — the very first CI run of this suite failed
// for exactly that reason. A bare path (`''`) is not the fix either: MSW resolves
// it against the jsdom origin, which put it back on one specific base and broke
// 51 tests. Only the wildcard is origin-agnostic.
const BASE = '*';

beforeAll(() => {
  api.defaults.adapter = 'http';
});

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'u@test.com', name: 'Test', default_currency_code: 'USD' } as any,
    token: 'tok',
    refreshToken: 'r',
    isAuthenticated: true,
  });
});

/** An account with nothing in it — the case the fabricated numbers hid. */
function mockEmptyBackend() {
  server.use(
    http.get(`${BASE}/api/v1/analytics/categories/top`, () =>
      HttpResponse.json({ success: true, categories: [] })),
    http.get(`${BASE}/api/v1/analytics/cashflow`, () =>
      HttpResponse.json({ success: true, cashflow: [] })),
    http.get(`${BASE}/api/v1/analytics/networth`, () =>
      HttpResponse.json({ success: true, networth: [] })),
    http.get(`${BASE}/api/v1/analytics/health`, () =>
      HttpResponse.json({
        success: true,
        health: {
          totalIncome: 0, totalExpenses: 0, netSavings: 0, savingsRate: 0,
          debtToIncome: 0, emergencyFundMonths: 0, liquidityRatio: 5.0,
          investmentReturn: null,
        },
      })),
  );
}

const renderPage = () =>
  render(<MemoryRouter><Analytics /></MemoryRouter>);

/** The period cards (Inflow, Outflow, Net Cash Flow) live on the Cash Flow tab since the Overview reads the server. */
const openCashFlow = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /Cash Flow/ }));
};

describe('Analytics — no fabricated figures', () => {
  it('shows no invented percentage deltas on an empty account', async () => {
    mockEmptyBackend();
    renderPage();
    await openCashFlow();

    await waitFor(() => {
      expect(screen.getByText('Inflow')).toBeInTheDocument();
    });

    // The exact literals that used to be hardcoded.
    for (const fake of ['+12.5%', '+8.3%', '+15.2%', '+2.1%']) {
      expect(screen.queryByText(new RegExp(fake.replace('+', '\\+')))).toBeNull();
    }
  });

  it('says there is no baseline rather than printing a zero delta', async () => {
    mockEmptyBackend();
    renderPage();
    await openCashFlow();

    await waitFor(() => {
      expect(
        screen.getAllByText(/No previous period to compare/).length,
      ).toBeGreaterThan(0);
    });
  });

  it('does not invent a Primary/Secondary/Other income split', async () => {
    mockEmptyBackend();
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Spending Analysis/ }));

    await waitFor(() => {
      expect(screen.getByText('Income Sources')).toBeInTheDocument();
    });

    expect(screen.queryByText('Primary Income')).toBeNull();
    expect(screen.queryByText('Secondary Income')).toBeNull();
  });

  it('derives income categories from the backend instead of a fixed ratio', async () => {
    server.use(
      http.get(`${BASE}/api/v1/analytics/categories/top`, ({ request }) => {
        const type = new URL(request.url).searchParams.get('type');
        if (type === 'income') {
          return HttpResponse.json({
            success: true,
            categories: [
              { name: 'Salary', amount: 4000, color: null, icon: null },
              { name: 'Dividends', amount: 250, color: null, icon: null },
            ],
          });
        }
        return HttpResponse.json({ success: true, categories: [] });
      }),
      http.get(`${BASE}/api/v1/analytics/cashflow`, () =>
        HttpResponse.json({ success: true, cashflow: [] })),
      http.get(`${BASE}/api/v1/analytics/networth`, () =>
        HttpResponse.json({ success: true, networth: [] })),
      http.get(`${BASE}/api/v1/analytics/health`, () =>
        HttpResponse.json({
          success: true,
          health: {
            totalIncome: 4250, totalExpenses: 0, netSavings: 4250, savingsRate: 100,
            debtToIncome: 0, emergencyFundMonths: 0, liquidityRatio: 5.0,
            investmentReturn: null,
          },
        })),
    );

    renderPage();
    await openCashFlow();

    // Real total from the real categories: 4000 + 250. It appears twice here —
    // Inflow and, with no expenses, Net Cash Flow.
    await waitFor(() => {
      expect(screen.getAllByText('$4,250.00').length).toBeGreaterThan(0);
    });

    // And nowhere near the 75% of 4250 (= 3187.50) the old fixed split produced.
    expect(screen.queryByText(/3,187/)).toBeNull();
  });

  it('sends the selected range and direction to the backend', async () => {
    const seen: Array<Record<string, string | null>> = [];
    server.use(
      http.get(`${BASE}/api/v1/analytics/categories/top`, ({ request }) => {
        const p = new URL(request.url).searchParams;
        seen.push({
          type: p.get('type'),
          start_date: p.get('start_date'),
          end_date: p.get('end_date'),
        });
        return HttpResponse.json({ success: true, categories: [] });
      }),
      http.get(`${BASE}/api/v1/analytics/cashflow`, () =>
        HttpResponse.json({ success: true, cashflow: [] })),
      http.get(`${BASE}/api/v1/analytics/networth`, () =>
        HttpResponse.json({ success: true, networth: [] })),
      http.get(`${BASE}/api/v1/analytics/health`, () =>
        HttpResponse.json({
          success: true,
          health: {
            totalIncome: 0, totalExpenses: 0, netSavings: 0, savingsRate: 0,
            debtToIncome: 0, emergencyFundMonths: 0, liquidityRatio: 5.0,
            investmentReturn: null,
          },
        })),
    );

    renderPage();

    await waitFor(() => expect(seen.length).toBe(4));

    // Both directions, over two distinct windows (current and prior).
    expect(seen.filter(s => s.type === 'income')).toHaveLength(2);
    expect(seen.filter(s => s.type === 'expense')).toHaveLength(2);
    expect(new Set(seen.map(s => s.start_date)).size).toBe(2);
    for (const s of seen) {
      expect(s.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.end_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('surfaces a load failure instead of rendering zeroes', async () => {
    server.use(
      http.get(`${BASE}/api/v1/analytics/categories/top`, () =>
        HttpResponse.json({ success: false }, { status: 500 })),
      http.get(`${BASE}/api/v1/analytics/cashflow`, () =>
        HttpResponse.json({ success: true, cashflow: [] })),
      http.get(`${BASE}/api/v1/analytics/networth`, () =>
        HttpResponse.json({ success: true, networth: [] })),
      http.get(`${BASE}/api/v1/analytics/health`, () =>
        HttpResponse.json({ success: false }, { status: 500 })),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/We couldn't load analytics/);
    });
  });
});

/* ── The Overview (core UI catch-up Task 10, 2026-12-11): hosted finPal's Wave 2 Analytics on core's own page. One
   named window, resolved on the server (`GET /analytics/overview`); every figure is the payload's. ── */

const bar = (name: string | null, amount: number, share: number | null) => ({
  name, amount, share_percent: share, icon_key: null, ids: name ? [1] : [], unsorted: !name,
});
const overviewBody = (key: string, wentOut: number, bars = [bar('Housing', wentOut * 0.9, 90), bar('Groceries', wentOut * 0.1, 10)]) => ({
  success: true,
  window: { key, start: '2026-11-12', end: '2026-12-11', days: key === '3m' ? 91 : key === 'year' ? 365 : 30 },
  currency: 'USD',
  came_in: 2000, went_out: wentOut, kept: 2000 - wentOut, kept_percent: Math.round((2000 - wentOut) / 20),
  where_it_went: bars,
  in_and_out: { unit: key === 'year' ? 'month' : 'week',
    buckets: [{ start: '2026-12-08', end: '2026-12-11', came_in: 2000, went_out: wentOut }] },
});
const WENT_OUT: Record<string, number> = { '30d': 1000, '3m': 1500, year: 1800 };

describe('Analytics Overview: one named window from the server', () => {
  let asked: string[];
  let respond: (key: string) => unknown;
  beforeEach(() => {
    asked = [];
    respond = (key) => overviewBody(key, WENT_OUT[key]);
    server.use(
      http.get(`${BASE}/api/v1/analytics/overview`, ({ request }) => {
        const key = new URL(request.url).searchParams.get('window') ?? '';
        asked.push(key);
        return HttpResponse.json(respond(key) as never);
      }),
    );
  });

  it.each([
    ['30d', '30 days', 'Last 30 days', '$1,000.00', 'week', '50%'],
    ['3m', '3 months', 'Last 3 months', '$1,500.00', 'week', '25%'],
    ['year', 'Year', 'Last 12 months', '$1,800.00', 'month', '10%'],
  ])('window %s draws its own figures from the server', async (key, button, label, wentOut, unit, kept) => {
    renderPage();
    await screen.findByTestId('analytics-went-out');
    if (key !== '30d') await userEvent.click(screen.getByRole('radio', { name: button }));

    await waitFor(() => expect(screen.getByTestId('analytics-went-out')).toHaveTextContent(wentOut));
    expect(asked.at(-1)).toBe(key);
    expect(screen.getByTestId('page-hero-pill')).toHaveTextContent(label);
    expect(screen.getByRole('radio', { name: button })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('analytics-hero')).toHaveTextContent('against $2,000.00 that came in');
    expect(screen.getByTestId('analytics-top')).toHaveTextContent('Housing is the biggest part: 90% of it.');
    expect(screen.getByTestId('analytics-where')).toHaveTextContent(`Where it went, ${label.toLowerCase()}`);
    expect(screen.getAllByTestId('analytics-bar')).toHaveLength(2);
    expect(screen.getByTestId('analytics-inout')).toHaveTextContent(`In and out, by ${unit}`);
    expect(within(screen.getByTestId('analytics-kept')).getByText(kept)).toBeInTheDocument();
  });

  it('never calls the runner-up the biggest part when unsorted money leads', async () => {
    respond = (key) => overviewBody(key, 1000, [bar(null, 700, 70), bar('Groceries', 300, 30)]);
    renderPage();
    await screen.findByTestId('analytics-went-out');
    expect(screen.queryByTestId('analytics-top')).toBeNull();
    expect(screen.getAllByTestId('analytics-bar')[0]).toHaveTextContent('Not sorted yet');
  });

  it('a brand-new self-host: nothing came in, nothing went out, no NaN anywhere', async () => {
    mockEmptyBackend();
    respond = (key) => ({
      success: true,
      window: { key, start: '2026-11-12', end: '2026-12-11', days: 30 },
      currency: 'USD', came_in: null, went_out: 0, kept: null, kept_percent: null, where_it_went: [],
      in_and_out: { unit: 'week', buckets: [
        { start: '2026-11-12', end: '2026-11-16', came_in: 0, went_out: 0 },
        { start: '2026-11-17', end: '2026-11-23', came_in: 0, went_out: 0 },
      ] },
    });
    const { container } = renderPage();

    expect(await screen.findByTestId('analytics-went-out')).toHaveTextContent('$0.00');
    expect(screen.getByTestId('analytics-hero')).toHaveTextContent('Nothing was recorded as coming in.');
    expect(screen.queryByTestId('analytics-top')).toBeNull();
    expect(screen.getByTestId('analytics-where')).toHaveTextContent('Nothing went out in this window.');
    expect(screen.queryAllByTestId('analytics-bar')).toHaveLength(0);
    expect(screen.getByTestId('analytics-kept')).toHaveTextContent('no share to show');
    for (const bad of ['NaN', 'undefined', 'Infinity', 'null']) {
      expect(container.textContent).not.toContain(bad);
    }
    for (const el of container.querySelectorAll('[aria-valuenow]')) {
      expect(el.getAttribute('aria-valuenow')).toBe('0');
    }
  });

  it('says so when the overview cannot load, instead of drawing zeroes', async () => {
    server.use(http.get(`${BASE}/api/v1/analytics/overview`, () =>
      HttpResponse.json({ success: false }, { status: 500 })));
    renderPage();
    const alert = await screen.findByText(/We couldn't load these figures just now/);
    expect(alert).toHaveAttribute('role', 'alert');
    expect(screen.queryByTestId('analytics-went-out')).toBeNull();
  });
});

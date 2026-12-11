/**
 * Recurring, Wave 2 (2026-11-20): the hero and every "a month" figure are the SERVER's (`?summary=1`), the rows are
 * split into Going out / Coming in / Once a year by the server's `section`, raw values never show, and edit, pause and
 * delete live in each row's ⋯ (no red bin on every row).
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
import { RecurringTransactions } from '../../components/RecurringTransactions';

const BASE = '*';
beforeAll(() => { api.defaults.adapter = 'http'; });

const row = (id: number, description: string, amount: number, frequency: string, extra: Record<string, unknown>) => ({
  id, description, amount, frequency, active: true, start_date: '2026-01-01', transaction_type: 'expense',
  card_used: 'default', split_method: 'equal', paid_by: 'alice', user_id: 'alice', ...extra,
});

let calls: { toggled: number[]; listParams: string[] };
beforeEach(() => {
  cleanup();
  calls = { toggled: [], listParams: [] };
  useAuthStore.setState({
    user: { id: 'alice@test.com', name: 'Alice', default_currency_code: 'USD' } as never,
    token: 'tok', refreshToken: 'r', isAuthenticated: true,
  });
  server.use(
    http.get(`${BASE}/api/v1/recurring`, ({ request }) => {
      calls.listParams.push(new URL(request.url).search);
      return HttpResponse.json({
        success: true,
        recurring: [
          row(1, 'Rent', 1200, 'monthly', { monthly_amount: 1200, next_date: '2026-11-24', section: 'out', spending_type: 'fixed' }),
          row(2, 'Weekly shop top-up', 15, 'weekly', { monthly_amount: 65, next_date: '2026-11-23', section: 'out', spending_type: null }),
          row(3, 'Contents insurance', 132, 'yearly', { monthly_amount: 11, next_date: '2027-03-02', section: 'yearly', spending_type: 'non_monthly' }),
          row(4, 'Salary', 4500, 'monthly', { transaction_type: 'income', monthly_amount: 4500, next_date: '2026-11-28', section: 'in', spending_type: null }),
        ],
        summary: { currency: 'USD', going_out_monthly: 1276, coming_in_monthly: 4500, share_percent: 28,
          fixed_share: { percent: 38, fixed_monthly: 1425, income: 3800, income_month: '2026-10-01' },
          counts: { out: 2, in: 1, yearly: 1 }, unconvertible: [], as_of: '2026-11-20' },
      });
    }),
    http.post(`${BASE}/api/v1/recurring/:id/toggle`, ({ params }) => {
      calls.toggled.push(Number(params.id));
      return HttpResponse.json({ success: true, active: false });
    }),
    http.get(`${BASE}/api/v1/categories`, () => HttpResponse.json({ categories: [] })),
    http.get(`${BASE}/api/v1/accounts*`, () => HttpResponse.json({ accounts: [] })),
  );
});

const mount = () => render(<MemoryRouter><RecurringTransactions /></MemoryRouter>);

describe('Recurring, Wave 2', () => {
  it("leads with the server's monthly total and the lesson's ONE fixed share, never the list's own percent", async () => {
    mount();
    expect(await screen.findByTestId('recurring-going-out')).toHaveTextContent('$1,276.00');
    expect(screen.getByTestId('recurring-share')).toHaveTextContent('Your fixed costs are 38% of the $3,800.00');
    expect(screen.getByTestId('recurring-share')).not.toHaveTextContent('28%');
    expect(calls.listParams[0]).toContain('summary=1');
  });

  it("splits the rows by the server's section, in next-date order, with the month figure from the server", async () => {
    mount();
    const out = within(await screen.findByTestId('recurring-out'));
    const names = out.getAllByTestId('recurring-row').map((r) => r.textContent ?? '');
    expect(names[0]).toContain('Weekly shop top-up');
    expect(names[0]).toContain('about $65.00 a month');
    expect(names[1]).toContain('Rent');
    expect(names[1]).toContain('Next on');
    expect(within(screen.getByTestId('recurring-in')).getByText('Salary')).toBeInTheDocument();
    const yearly = within(screen.getByTestId('recurring-yearly'));
    expect(yearly.getByText(/Set aside \$11\.00 a month/)).toBeInTheDocument();
  });

  it('never prints a raw value and has no bin on the row; pause is in the ⋯', async () => {
    mount();
    await screen.findByTestId('recurring-out');
    expect(document.body.textContent).not.toMatch(/Type:|expense\b/);
    expect(screen.queryByRole('button', { name: /^Delete Rent/ })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Options for Rent' }));
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await screen.findByText(/Rent is paused/);
    expect(calls.toggled).toEqual([1]);
  });
});

describe('Recurring, a brand-new self-host', () => {
  it('shows its empty state from the default (empty) handlers, with no broken figures', async () => {
    server.resetHandlers();
    mount();
    expect(await screen.findByTestId('recurring-empty')).toBeInTheDocument();
    expect(screen.getByTestId('recurring-going-out')).toHaveTextContent('$0.00');
    expect(screen.queryByTestId('recurring-share')).toBeNull();
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

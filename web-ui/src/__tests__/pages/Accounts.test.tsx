/**
 * Accounts, What you have | What you owe (core catch-up Task 8). The hero is the server's net worth, the two cards
 * carry the server's totals, and What you owe reads core's own `GET /goals/debt-compare`: both orders, neither
 * recommended. Plus the empty state a brand-new self-host lands on (Review Focus 1).
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Accounts } from '../../pages/Accounts';
import { ToastProvider } from '../../contexts/ToastContext';

const mount = () => render(<ToastProvider><MemoryRouter><Accounts /></MemoryRouter></ToastProvider>);

beforeAll(() => { api.defaults.adapter = 'http'; });

const account = (id: number, name: string, type: string, balance: number, extra: Record<string, unknown> = {}) => ({
  id, name, account_type: type, balance, currency_code: 'USD', institution: 'Manual', is_active: true,
  user_id: 'a@test.com', import_source: 'manual', ...extra,
});

const compare = (extra: Record<string, unknown> = {}) => ({
  success: true,
  compare: {
    currency_code: 'USD', monthly_amount: 250, basis: 'plan', names: { '2': 'Visa', '3': 'Store card' },
    debt_count: 2, compared_ids: [2, 3], missing_rate_ids: [],
    orders: {
      avalanche: { ids: [2, 3], months: 14, interest_total: 312.4, never: false },
      snowball: { ids: [3, 2], months: 14, interest_total: 341.9, never: false },
    },
    same_for_you: false, plan_method: null, ...extra,
  },
});

beforeEach(() => {
  cleanup();
  useAuthStore.setState({ user: { id: 'a@test.com', name: 'A', default_currency_code: 'USD' } as never,
    token: 't', refreshToken: 'r', isAuthenticated: true });
  server.use(
    http.get('*/api/v1/accounts', () => HttpResponse.json({ success: true, accounts: [
      account(1, 'Everyday', 'checking', 2400),
      account(2, 'Visa', 'credit', -800, { apr: 19.99 }),
      account(3, 'Store card', 'credit', -350, { apr: 24.9 }),
    ] })),
    http.get('*/api/v1/accounts/summary', () => HttpResponse.json({
      success: true, net_worth: 1250, total_assets: 2400, accounts_assets: 2400, investment_total: 0,
      total_debts: -1150, currency: 'USD',
    })),
    http.get('*/api/v1/goals/debt-compare', () => HttpResponse.json(compare())),
  );
});

describe('Accounts: What you have | What you owe', () => {
  it("prints the server's net worth in the hero and splits the rows by have and owe", async () => {
    mount();
    expect(await screen.findByTestId('accounts-net-worth')).toHaveTextContent('$1,250.00');
    const have = screen.getByTestId('what-you-have');
    const owe = screen.getByTestId('what-you-owe');
    expect(within(have).getByText('Everyday')).toBeInTheDocument();
    expect(within(owe).getByTestId('account-row-2')).toHaveTextContent('Visa');
    expect(within(owe).queryByText('Everyday')).not.toBeInTheDocument();
    expect(owe.textContent).toContain('$1,150.00');
  });

  it("draws both payoff orders from core's figures, neither recommended, and saves the one chosen", async () => {
    let saved: unknown = null;
    server.use(http.put('*/api/v1/goals/debt-plan', async ({ request }) => {
      saved = await request.json();
      return HttpResponse.json({ success: true, plan: { method: 'snowball', monthly_amount: 250 } });
    }));
    mount();
    const plan = await screen.findByTestId('what-you-owe-plan');
    expect(plan).toHaveTextContent('Two ways out, paying $250.00 a month');
    expect(within(plan).getByTestId('order-avalanche')).toHaveTextContent('$312.40');
    expect(within(plan).getByTestId('order-snowball')).toHaveTextContent('$341.90');
    expect(plan).toHaveTextContent('Neither is proven better for everyone.');
    await userEvent.click(within(within(plan).getByTestId('order-snowball')).getByRole('button', { name: 'Use this order' }));
    await waitFor(() => expect(saved).toEqual({ method: 'snowball', monthly_amount: 250 }));
  });

  it('asks for a missing rate instead of guessing one, and says both orders are the same when they are', async () => {
    server.use(http.get('*/api/v1/goals/debt-compare', () => HttpResponse.json(compare({
      compared_ids: [2], missing_rate_ids: [3],
      orders: {
        avalanche: { ids: [2], months: 4, interest_total: 30.1, never: false },
        snowball: { ids: [2], months: 4, interest_total: 30.1, never: false },
      },
      same_for_you: true,
    }))));
    mount();
    const plan = await screen.findByTestId('what-you-owe-plan');
    expect(within(plan).getByLabelText('Interest rate for Store card, percent a year')).toBeInTheDocument();
    expect(plan).toHaveTextContent('Comparing 1 of 2 debts.');
    expect(within(plan).getByTestId('same-for-you')).toHaveTextContent('$30.10');
  });

  it('a brand-new self-host with no accounts shows the empty state, no NaN or undefined', async () => {
    server.use(
      http.get('*/api/v1/accounts', () => HttpResponse.json({ success: true, accounts: [] })),
      http.get('*/api/v1/accounts/summary', () => HttpResponse.json({
        success: true, net_worth: 0, total_assets: 0, accounts_assets: 0, investment_total: 0, total_debts: 0,
        currency: 'USD',
      })),
      http.get('*/api/v1/goals/debt-compare', () => HttpResponse.json(compare({
        monthly_amount: null, basis: null, names: {}, debt_count: 0, compared_ids: [], orders: null,
      }))),
    );
    mount();
    expect(await screen.findByText(/No accounts yet/)).toBeInTheDocument();
    expect(screen.queryByTestId('what-you-owe-plan')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('accounts-net-worth')).toHaveTextContent('$0.00'));
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('Add an account offers SimpleFin and by hand, nothing else', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: /add an account/i }));
    expect(await screen.findByRole('button', { name: /connect your bank/i })).toHaveTextContent('SimpleFin');
    expect(screen.getByRole('button', { name: /add it manually/i })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Plaid|Teller/);
  });
});

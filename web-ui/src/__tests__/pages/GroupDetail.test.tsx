/**
 * Group detail (core catch-up 2026-12-11, from hosted Wave 3 2026-11-20): the hero says where the caller stands in THIS group, from the server
 * (`/groups/settlement?group_id=`); payers are names, never email addresses; settle, add member and the group settings
 * are all still reachable.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { ToastProvider } from '../../contexts/ToastContext';
import { GroupDetail } from '../../pages/GroupDetail';

beforeAll(() => { api.defaults.adapter = 'http'; });

const ME = 'alex@demo.test';
const SAM = 'sam@demo.test';
let settlementParams: string[];

beforeEach(() => {
  cleanup();
  settlementParams = [];
  useAuthStore.setState({ user: { id: ME, name: 'Alex', default_currency_code: 'USD' } as never, token: 't', refreshToken: 'r', isAuthenticated: true });
  server.use(
    http.get('*/api/v1/groups/settlement', ({ request }) => {
      settlementParams.push(new URL(request.url).search);
      return HttpResponse.json({ you_owe: 0, you_are_owed: 128.4, you_owe_to: [], unreadable: [],
        owed_by: [{ name: 'Sam', user_id: SAM, amount: 128.4, group_id: 4, group_name: 'Flat 4B' }] });
    }),
    http.get('*/api/v1/groups/4', () => HttpResponse.json({ group: { id: 4, name: 'Flat 4B', description: '', created_by: ME,
      expense_count: 1, members: [{ id: ME, name: 'Alex', email: ME, balance: 0 }, { id: SAM, name: 'Sam', email: SAM, balance: 0 }] } })),
    http.get('*/api/v1/groups/4/balances', () => HttpResponse.json({ balances: [
      { from: 'Sam', to: 'Alex', from_id: SAM, to_id: ME, amount: 128.4 }] })),
    http.get('*/api/v1/transactions/', () => HttpResponse.json({ transactions: [
      { id: 9, description: 'Electricity', amount: 134.5, date: '2026-11-12', paid_by: SAM, transaction_type: 'expense' }] })),
  );
});

const mount = () => render(<ToastProvider><MemoryRouter initialEntries={['/groups/4']}><Routes>
  <Route path="/groups/:id" element={<GroupDetail />} /></Routes></MemoryRouter></ToastProvider>);

describe('Group detail, Wave 3', () => {
  it("answers in the hero from this group's server settlement", async () => {
    mount();
    const hero = await screen.findByTestId('group-hero');
    expect(await within(hero).findByText('$128.40')).toBeInTheDocument();
    expect(hero).toHaveTextContent(/Sam owes you/);
    expect(settlementParams).toContain('?group_id=4');
  });

  it('names the payer instead of printing an email address', async () => {
    mount();
    const costs = await screen.findByTestId('group-costs');
    expect(within(costs).getByText(/Sam paid/)).toBeInTheDocument();
    expect(costs).not.toHaveTextContent(SAM);
  });

  it('keeps settle, add member and group settings reachable', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: /Settle up with Sam/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /Add member/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Group settings/i })).toBeInTheDocument();
  });
});

describe('Settle up', () => {
  it('records a settlement by user id in this group, and never posts an expense', async () => {
    const settled: unknown[] = [];
    const expenses: unknown[] = [];
    server.use(
      http.post('*/api/v1/groups/4/settlements', async ({ request }) => {
        settled.push(await request.json());
        return HttpResponse.json({ settlement: { id: 1 } }, { status: 201 });
      }),
      http.post('*/api/v1/transactions/', async ({ request }) => {
        expenses.push(await request.json());
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    mount();
    await userEvent.click(await screen.findByRole('button', { name: /Settle up with Sam/ }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(settled).toHaveLength(1));
    expect(settled).toEqual([{ from_id: SAM, to_id: ME, amount: 128.4 }]);
    expect(expenses).toEqual([]);
  });
});

describe('Group detail with nothing in it', () => {
  it('shows its empty states: no NaN, undefined or Infinity', async () => {
    server.use(
      http.get('*/api/v1/groups/settlement', () =>
        HttpResponse.json({ you_owe: 0, you_are_owed: 0, owed_by: [], you_owe_to: [], unreadable: [] })),
      http.get('*/api/v1/groups/4', () => HttpResponse.json({ group: { id: 4, name: 'Flat 4B', description: '',
        created_by: ME, expense_count: 0, members: [{ id: ME, name: 'Alex', email: ME, balance: 0 }] } })),
      http.get('*/api/v1/groups/4/balances', () => HttpResponse.json({ balances: [] })),
      http.get('*/api/v1/transactions/', () => HttpResponse.json({ transactions: [] })),
    );
    const { container } = mount();
    const hero = await screen.findByTestId('group-hero');
    expect(hero).toHaveTextContent('All settled up');
    expect(within(hero).queryByRole('button', { name: /Settle up/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('group-owes')).toHaveTextContent(/Nobody owes anyone here/);
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

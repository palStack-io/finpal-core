/**
 * Rules, Wave 3 (2026-11-20): the hero and the working / waiting split are the SERVER's (`/transaction-rules/activity`,
 * this month's real matches); edit, pause and delete live in each row's ⋯; priority stays in the form only; and if the
 * activity call fails the page still lists every rule rather than inventing a state.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { TransactionRules } from '../../components/TransactionRules';

beforeAll(() => { api.defaults.adapter = 'http'; });

const rule = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, pattern: name.toLowerCase(), pattern_field: 'description', is_regex: false, case_sensitive: false,
  auto_category: 'Groceries', priority: 110, active: true, match_count: 0, created_at: '2026-01-01', updated_at: '2026-01-01',
  ...extra,
});
const ACTIVITY = {
  window: { key: 'month', start: '2026-11-01', end: '2026-11-20' }, matched_transactions: 7,
  counts: { working: 1, waiting: 1, paused: 1 },
  rules: [{ id: 1, matched: 7, state: 'working' }, { id: 2, matched: 0, state: 'waiting' }, { id: 3, matched: 0, state: 'paused' }],
};
let puts: unknown[];
const mount = () => render(<MemoryRouter><TransactionRules /></MemoryRouter>);

beforeEach(() => {
  cleanup();
  puts = [];
  useAuthStore.setState({ user: { id: 'a@test.com', name: 'A', default_currency_code: 'USD' } as never, token: 't', refreshToken: 'r', isAuthenticated: true });
  server.use(
    http.get('*/api/v1/transaction-rules', () => HttpResponse.json({ rules: [rule(1, 'Whole Foods'), rule(2, 'Gym'), rule(3, 'Old rule', { active: false })] })),
    http.get('*/api/v1/transaction-rules/activity', () => HttpResponse.json(ACTIVITY)),
    http.get('*/api/v1/transaction-rules/stats', () => HttpResponse.json({ success: true, stats: { total_rules: 3, active_rules: 2, inactive_rules: 1, total_matches: 99, most_used_rules: [] } })),
    http.get('*/api/v1/categories*', () => HttpResponse.json({ categories: [] })),
    http.get('*/api/v1/accounts*', () => HttpResponse.json({ accounts: [] })),
    http.put('*/api/v1/transaction-rules/:id', async ({ request }) => { puts.push(await request.json()); return HttpResponse.json({ message: 'ok', rule: rule(1, 'Whole Foods') }); }),
  );
});

describe('Rules, Wave 3', () => {
  it('answers in the hero from the server and says matched, never sorted', async () => {
    mount();
    const hero = await screen.findByTestId('rules-hero');
    expect(hero).toHaveTextContent('1');
    expect(hero).toHaveTextContent(/matched 7 transactions/i);
    expect(hero).not.toHaveTextContent(/sorted/i);
    expect(hero).not.toHaveTextContent('99');
  });

  it('groups rows by the server state, and waiting rules stay folded until asked', async () => {
    mount();
    const working = await screen.findByTestId('rules-working');
    expect(within(working).getByText('Whole Foods')).toBeInTheDocument();
    expect(within(working).getByText(/Matched 7 this month/)).toBeInTheDocument();
    expect(screen.queryByText('Gym')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /show the 1 waiting rule/i }));
    expect(within(screen.getByTestId('rules-waiting')).getByText('Gym')).toBeInTheDocument();
    expect(within(screen.getByTestId('rules-paused')).getByText('Old rule')).toBeInTheDocument();
  });

  it('keeps pause, edit and delete in the row menu and hides priority from the list', async () => {
    mount();
    await screen.findByTestId('rules-working');
    expect(screen.queryByText(/Priority/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Whole Foods' }));
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await vi.waitFor(() => expect(puts).toEqual([{ active: false }]));
  });

  it('still lists every rule when the activity call fails, with no invented state', async () => {
    server.use(http.get('*/api/v1/transaction-rules/activity', () => new HttpResponse(null, { status: 500 })));
    mount();
    expect(await screen.findByText('Whole Foods')).toBeInTheDocument();
    expect(screen.getByText('Gym')).toBeInTheDocument();
    expect(screen.queryByTestId('rules-working')).not.toBeInTheDocument();
    expect(screen.queryByText(/this month/i)).not.toBeInTheDocument();
  });
});

describe('Rules, a brand-new self-host', () => {
  it('shows its empty state from the default (empty) handlers, with no broken figures', async () => {
    server.resetHandlers();
    mount();
    expect(await screen.findByTestId('rules-empty')).toHaveTextContent(/No rules yet/);
    const hero = screen.getByTestId('rules-hero');
    expect(hero).toHaveTextContent('0');
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
    expect(screen.queryByTestId('rules-working')).not.toBeInTheDocument();
  });
});

/**
 * Review, Wave 2 (2026-11-20): ONE item at a time, finPal's guess with what it is based on (the server's `guess`),
 * ONE filled button per view, Skip moves an item to the back, "Make it a rule", Up next beside it, and still no
 * denominator anywhere ("4 of 7" from the mockup is left out on purpose).
 *
 * Ported from finpal-premium f42f57a (core has no budget moves and no preferences module to mock).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';

import Review from '../../pages/Review';
import { MotionProvider } from '../../motion';

const section = <R,>(rows: R[], action = 'confirm') => ({ action, rows });
const WHOLE = { id: 11, description: 'Whole Foods Market', amount: 127.43, currency_code: 'USD', date: '2026-11-17T09:00:00',
  transaction_type: 'expense',
  guess: { category_id: 4, category_name: 'Groceries', icon_key: 'cart', spending_type: 'flexible', basis: 'history', count: 6 } };
const ODD = { id: 12, description: 'Something new', amount: 9, currency_code: 'USD', date: '2026-11-16T09:00:00',
  transaction_type: 'expense' };
const GYM = { id: 7, name: 'Gym', parent_name: null, spending_type: 'fixed', reason: 'finPal sorted this by its name.' };
const payload = (txns: unknown[], cats: unknown[] = [GYM]) => ({
  total: txns.length + cats.length,
  counts: { categories: cats.length, accounts: 0, uncategorised: txns.length },
  sections: {
    categories: section(cats), accounts: section([]),
    uncategorised: { ...section(txns, 'choose'), income: { count: 2, amount: 950 } },
  },
});

let sent: { puts: Array<{ id: string; body: unknown }>; rules: unknown[] };
beforeEach(() => {
  sent = { puts: [], rules: [] };
  let current = payload([WHOLE, ODD]);
  server.use(
    http.get('*/api/v1/review', () => HttpResponse.json(current)),
    http.put('*/api/v1/transactions/:id', async ({ params, request }) => {
      sent.puts.push({ id: String(params.id), body: await request.json() });
      current = payload([ODD]);
      return HttpResponse.json({ success: true });
    }),
    http.post('*/api/v1/transaction-rules', async ({ request }) => {
      sent.rules.push(await request.json());
      return HttpResponse.json({ message: 'ok', rule_id: 1, rule: {} }, { status: 201 });
    }),
    http.get('*/api/v1/coins', () => HttpResponse.json({ earned: 0, balance: 0, acts: [], gear: [], badges: [], everest: null, unseen: [] })),
    http.get('*/api/v1/categories*', () => HttpResponse.json({ categories: [{ id: 4, name: 'Groceries' }, { id: 5, name: 'Fuel' }] })),
  );
});

const mount = () => render(<MemoryRouter><MotionProvider><Review /></MotionProvider></MemoryRouter>);

describe('Review, Wave 2', () => {
  it('shows one item, its guess and what the guess is based on, with one filled button', async () => {
    mount();
    const card = within(await screen.findByTestId('review-card'));
    expect(card.getByText('Whole Foods Market')).toBeInTheDocument();
    expect(card.queryByText('Something new')).toBeNull();
    expect(card.getByTestId('review-position')).toHaveTextContent('One at a time · 3 to look at');
    expect(card.getByTestId('review-guess')).toHaveTextContent('Groceries · flexible');
    expect(card.getByTestId('review-guess')).toHaveTextContent('Because 6 earlier Whole Foods Market payments are in Groceries.');
    expect(document.querySelectorAll('.fp-rv-primary')).toHaveLength(1);
    expect(screen.getByTestId('review-total')).toHaveTextContent('3');
    expect(screen.getByTestId('review-income')).toHaveTextContent('$950.00 across 2 unsorted rows');
    const next = within(screen.getByTestId('review-next'));
    expect(next.getByText('Something new')).toBeInTheDocument();
    expect(next.getByText('Gym')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+ of \d+/);
  });

  it('"Looks right" sorts the transaction into the guess', async () => {
    mount();
    await userEvent.click(await screen.findByTestId('review-looks-right'));
    await waitFor(() => expect(sent.puts).toEqual([{ id: '11', body: { category_id: 4 } }]));
    expect(await within(screen.getByTestId('review-card')).findByText('Something new')).toBeInTheDocument();
  });

  it('a transaction with no guess asks which category, with no "Looks right"', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    const card = within(screen.getByTestId('review-card'));
    expect(card.getByText('Something new')).toBeInTheDocument();
    expect(card.queryByTestId('review-looks-right')).toBeNull();
    expect(card.getByText(/finPal has no guess for this one/)).toBeInTheDocument();
    expect(card.getByRole('combobox')).toBeInTheDocument();
    // Skipped items wait at the back of the line.
    const next = within(screen.getByTestId('review-next'));
    const names = next.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(names[names.length - 1]).toContain('Whole Foods Market');
  });

  it('"Make it a rule" creates the rule and sorts this one too', async () => {
    mount();
    await userEvent.click(await screen.findByTestId('review-make-rule'));
    await waitFor(() => expect(sent.rules).toHaveLength(1));
    expect(sent.rules[0]).toMatchObject({ pattern: 'whole foods market', pattern_field: 'description', auto_category_id: 4 });
    await waitFor(() => expect(sent.puts).toEqual([{ id: '11', body: { category_id: 4 } }]));
  });
});

describe('Review with nothing to look at (core catch-up, 2026-12-11)', () => {
  it('says so, shows no card and no income note, and prints no NaN or undefined', async () => {
    server.use(http.get('*/api/v1/review', () => HttpResponse.json({
      total: 0,
      counts: { categories: 0, accounts: 0, uncategorised: 0 },
      sections: {
        categories: section([]), accounts: section([]),
        uncategorised: { ...section([], 'choose'), income: { count: 0, amount: 0 } },
      },
    })));
    mount();
    expect(await screen.findByTestId('review-empty')).toBeInTheDocument();
    expect(screen.getByTestId('review-total')).toHaveTextContent('0');
    expect(screen.queryByTestId('review-card')).toBeNull();
    expect(screen.queryByTestId('review-income')).toBeNull();
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('names the unsorted money counted as coming in, from the server', async () => {
    mount();
    expect(await screen.findByTestId('review-income')).toHaveTextContent('$950.00 across 2 unsorted rows');
  });
});

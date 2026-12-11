/**
 * The Transactions page must show one page of rows and totals for all of them.
 *
 * It used to call `/api/v1/transactions` (no trailing slash), which reached a
 * handler that read **zero** query parameters: the whole history arrived on every
 * render and `page`, `per_page`, `search` and `type` were built by the page and
 * silently discarded. Filtering happened in the browser, so the three cards above
 * the list described all time no matter what was on screen.
 *
 * These tests assert on rendered output — the row count, the card values, the
 * pager — because the broken version rendered a correct-looking list.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Transactions } from '../../pages/Transactions';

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

interface Row {
  id: number;
  description: string;
  amount: number;
  transaction_type: string;
}

const rows = (count: number, offset = 0): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    id: offset + i + 1,
    description: `Item ${offset + i + 1}`,
    amount: 10,
    date: `2026-03-${String((i % 28) + 1).padStart(2, '0')}T00:00:00`,
    currency_code: 'USD',
    transaction_type: 'expense',
    category: { id: 1, name: 'Food' },
    account: { id: 1, name: 'Checking' },
  })) as unknown as Row[];

/**
 * Serves 120 rows across 3 pages of 50, with a summary describing all 120 —
 * the distinction the page has to get right.
 */
function mockPagedBackend(captured: URL[] = []) {
  server.use(
    http.get(`${BASE}/api/v1/transactions/`, ({ request }) => {
      const url = new URL(request.url);
      captured.push(url);

      const perPage = Number(url.searchParams.get('per_page') ?? 50);
      const page = Number(url.searchParams.get('page') ?? 1);
      const type = url.searchParams.get('type');
      const search = url.searchParams.get('search');

      // The server owns filtering now; mirror that so the page cannot pass by
      // filtering client-side.
      // Income is non-zero so the three cards hold three different values —
      // with income at 0, Total Expenses and Net Balance both read −$1,200.00
      // and an assertion on either is ambiguous.
      let total = 120;
      let income = 300;
      let expense = 1200;
      if (type === 'income') {
        total = 4;
        income = 400;
        expense = 0;
      }
      if (search) {
        total = 2;
        expense = 20;
      }

      const start = (page - 1) * perPage;
      const count = Math.max(0, Math.min(perPage, total - start));

      return HttpResponse.json({
        success: true,
        transactions: rows(count, start),
        summary: {
          total_income: income,
          total_expense: expense,
          net_balance: income - expense,
        },
        pagination: {
          page,
          per_page: perPage,
          total,
          pages: Math.ceil(total / perPage),
          has_next: start + count < total,
          has_prev: page > 1,
        },
      });
    })
  );
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <Transactions />
    </MemoryRouter>
  );

describe('Transactions page', () => {
  it('renders one page of rows, not the whole history', async () => {
    mockPagedBackend();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Item 1')).toBeInTheDocument();
    });

    // 50 on screen out of 120 that match. Each row's delete now sits in its ⋯ (Wave 1, 2026-11-20).
    expect(screen.getAllByRole('button', { name: /^Options for Item/ })).toHaveLength(50);
    expect(screen.getByText('Item 50')).toBeInTheDocument();
    expect(screen.queryByText('Item 51')).not.toBeInTheDocument();
  });

  it('says which rows are shown and how many match in total', async () => {
    mockPagedBackend();
    renderPage();

    // A bare "(50)" would read as the whole history.
    await waitFor(() => {
      expect(screen.getByText('Transactions 1–50 of 120')).toBeInTheDocument();
    });
  });

  it('shows totals for every matching row, not just the page', async () => {
    mockPagedBackend();
    renderPage();

    // 120 rows at 10.00 = 1,200.00 spent — the page holds 50 of them, worth
    // 500.00. Wave 1 (2026-11-20): the hero says Came in / Went out / Kept, the
    // server's figures; "Kept" carries the U+2212 minus when more went out.
    const figures = () => [...document.querySelectorAll('[data-testid="transactions-figures"] b')]
      .map((b) => b.querySelector('[data-move="count"]')?.getAttribute('aria-label') ?? b.textContent);
    await waitFor(() => expect(figures()).toEqual(['$300.00', '$1,200.00', '\u2212\u2060$900.00']));
    // The page's own 50 rows total 500.00; nothing should be reporting that.
    expect(screen.queryByText('$500.00')).not.toBeInTheDocument();
  });

  it('asks the server for the next page', async () => {
    const captured: URL[] = [];
    mockPagedBackend(captured);
    renderPage();

    await waitFor(() => expect(screen.getByText('Page 1 of 3')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(screen.getByText('Page 2 of 3')).toBeInTheDocument());
    expect(captured.some((url) => url.searchParams.get('page') === '2')).toBe(true);
    expect(screen.getByText('Item 51')).toBeInTheDocument();
    expect(screen.getByText('Transactions 51–100 of 120')).toBeInTheDocument();
  });

  it('sends the type filter to the server instead of filtering locally', async () => {
    const captured: URL[] = [];
    mockPagedBackend(captured);
    renderPage();

    await waitFor(() => expect(screen.getByText('Item 1')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Money in' }));

    await waitFor(() =>
      expect(captured.some((url) => url.searchParams.get('type') === 'income')).toBe(true)
    );
    // And the hero follows the filter rather than describing the whole window.
    await waitFor(() => expect([...document.querySelectorAll('[data-testid="transactions-figures"] b')]
      .map((b) => b.querySelector('[data-move="count"]')?.getAttribute('aria-label') ?? b.textContent)).toEqual(['$400.00', '$0.00', '$400.00']));
  });

  it('sends the search term to the server', async () => {
    const captured: URL[] = [];
    mockPagedBackend(captured);
    renderPage();

    await waitFor(() => expect(screen.getByText('Item 1')).toBeInTheDocument());

    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search' }),
      'coffee'
    );

    await waitFor(
      () =>
        expect(captured.some((url) => url.searchParams.get('search') === 'coffee')).toBe(
          true
        ),
      { timeout: 2000 }
    );
  });

  it('hides the pager when everything fits on one page', async () => {
    server.use(
      http.get(`${BASE}/api/v1/transactions/`, () =>
        HttpResponse.json({
          success: true,
          transactions: rows(3),
          summary: { total_income: 0, total_expense: 30, net_balance: -30 },
          pagination: {
            page: 1,
            per_page: 50,
            total: 3,
            pages: 1,
            has_next: false,
            has_prev: false,
          },
        })
      )
    );
    renderPage();

    await waitFor(() => expect(screen.getByText('Item 1')).toBeInTheDocument());
    expect(screen.getByText('All Transactions (3)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });
});

describe('Transactions page, Wave 1 (2026-11-20): the window, day totals and Not sorted come from the server', () => {
  it('asks for this month, shows each day total the server sends, and counts the unsorted rows on the chip', async () => {
    const captured: URL[] = [];
    server.use(http.get(`${BASE}/api/v1/transactions/`, ({ request }) => {
      captured.push(new URL(request.url));
      return HttpResponse.json({
        success: true,
        transactions: [
          { id: 1, description: 'Coffee', amount: 5, date: '2026-11-19T08:00:00', currency_code: 'USD', transaction_type: 'expense', category: { id: 1, name: 'Food', icon_key: 'coffee' } },
          { id: 2, description: 'Bagel', amount: 20, date: '2026-11-19T22:30:00', currency_code: 'USD', transaction_type: 'expense' },
        ],
        // The server's figure on purpose: 25.00 of rows on screen, 31.50 for the whole day.
        days: [{ date: '2026-11-19', net: -31.5 }],
        summary: { total_income: 0, total_expense: 31.5, net_balance: -31.5, unsorted_count: 3,
          window: { key: 'month', start: '2026-11-01', end: '2026-11-20' } },
        pagination: { page: 1, per_page: 50, total: 2, pages: 1, has_next: false, has_prev: false },
      });
    }));
    renderPage();
    await waitFor(() => expect(screen.getByText('Coffee')).toBeInTheDocument());
    expect(captured[0].searchParams.get('window')).toBe('month');
    const day = screen.getByTestId('transactions-day');
    expect(day.querySelector('.fp-day__total')?.textContent).toBe('\u2212\u2060$31.50');
    // Both rows sit under the one stored day, even the late-evening one.
    expect(day.querySelectorAll('[data-testid="transaction-row"]')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Not sorted (3)' })).toBeInTheDocument();
    expect(screen.getAllByText('Not sorted yet').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Not sorted (3)' }));
    await waitFor(() => expect(captured.some((u) => u.searchParams.get('unsorted') === '1')).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    await waitFor(() => expect(captured.some((u) => u.searchParams.get('window') === '30d')).toBe(true));
  });
});

describe('filters in the address (Navigation A step 2, 2026-11-21)', () => {
  it('arrives filtered from a link (?category=4&window=all), asks the server for it, and says the category\'s total', async () => {
    const captured: URL[] = [];
    mockPagedBackend(captured);
    server.use(http.get(`${BASE}/api/v1/categories`, () => HttpResponse.json({ categories: [
      { id: 4, name: 'Groceries', icon: 'cart', color: '#2ecc71', parent_id: null, is_system: false }] })));
    render(<MemoryRouter initialEntries={['/transactions?category=4&window=all']}><Transactions /></MemoryRouter>);
    await waitFor(() => expect(captured.some((u) => u.searchParams.get('category_id') === '4' && u.searchParams.get('window') === 'all')).toBe(true));
    const filters = await screen.findByTestId('transactions-filters');
    await waitFor(() => expect((within(filters).getByLabelText('Category') as HTMLSelectElement).value).toBe('4'));
    expect(await screen.findByTestId('category-filter-sum')).toHaveTextContent('Groceries');
  });
});

describe('Transactions reads filters from the URL (core catch-up, 2026-12-11)', () => {
  function Where() {
    const loc = useLocation();
    return <output data-testid="where">{loc.search}</output>;
  }

  it('Transactions reads filters from the URL: every filter goes to the server, the list groups by category', async () => {
    const captured: URL[] = [];
    mockPagedBackend(captured);
    server.use(
      http.get(`${BASE}/api/v1/categories`, () => HttpResponse.json({ categories: [
        { id: 5, name: 'Groceries', icon: 'cart', color: '#2ecc71', parent_id: null, is_system: false }] })),
      http.get(`${BASE}/api/v1/accounts`, () => HttpResponse.json({ success: true, accounts: [
        { id: 1, name: 'Checking', type: 'checking', balance: 0, currency_code: 'USD' },
        { id: 2, name: 'Card', type: 'credit', balance: 0, currency_code: 'USD' }] })),
    );
    render(
      <MemoryRouter initialEntries={['/transactions?category=5&account=2&window=30d&type=unsorted&group=category']}>
        <Transactions /><Where />
      </MemoryRouter>,
    );
    await waitFor(() => expect(captured.length).toBeGreaterThan(0));
    const first = captured[0].searchParams;
    expect(first.get('category_id')).toBe('5');
    expect(first.get('account_id')).toBe('2');
    expect(first.get('window')).toBe('30d');
    expect(first.get('unsorted')).toBe('1');
    // "Not sorted" is its own question, never a transaction type.
    expect(first.get('type')).toBeNull();

    // Grouped by category: a header naming the category and its count, and no money total (the server totals by day).
    const groups = await screen.findAllByTestId('transactions-day');
    expect(groups[0]).toHaveTextContent('Food · 50 transactions');
    expect(groups[0].querySelector('.fp-day__total')).toBeNull();

    // A chip changes the address in place.
    await userEvent.click(screen.getByRole('button', { name: 'Money in' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('type=income'));
    expect(screen.getByTestId('where').textContent).toContain('category=5');
    expect(screen.getByTestId('where').textContent).toContain('window=30d');
    expect(screen.getByTestId('where').textContent).toContain('group=category');
  });

  it('with nothing at all, says the month is empty and prints no NaN or undefined', async () => {
    server.use(
      http.get(`${BASE}/api/v1/transactions/`, () => HttpResponse.json({
        success: true, transactions: [],
        summary: { total_income: 0, total_expense: 0, net_balance: 0, unsorted_count: 0,
          window: { key: 'month', start: '2026-12-01', end: '2026-12-11' } },
        days: [],
        pagination: { page: 1, per_page: 50, total: 0, pages: 0, has_next: false, has_prev: false },
      })),
      http.get(`${BASE}/api/v1/categories`, () => HttpResponse.json({ categories: [] })),
      http.get(`${BASE}/api/v1/accounts`, () => HttpResponse.json({ success: true, accounts: [] })),
      http.get(`${BASE}/api/v1/team/members`, () => HttpResponse.json([])),
    );
    renderPage();
    const hero = await screen.findByTestId('transactions-hero');
    await waitFor(() => expect(within(hero).getAllByLabelText('$0.00')).toHaveLength(3));
    expect(await screen.findByText(/^Nothing recorded in .* yet\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not sorted (0)' })).toBeInTheDocument();
    expect(screen.queryAllByTestId('transaction-row')).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

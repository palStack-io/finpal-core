/**
 * Categories, Wave 2 (2026-11-20). The page is three columns (Fixed / Flexible / Non-monthly) and a Not sorted list,
 * placed by the SERVER's kind for each category (its own, else its parent's: `GET /categories/summary`), each row
 * carrying what went out in it this month (the server's figure).
 *
 * *** SPEC §1 DECISION 3 STILL HOLDS: EVERY CATEGORY CAN BE RE-SORTED HERE. *** A subcategory with no budget and no
 * spending has no other reassign path, so the kind control is on every row, system ones included, and it never needs
 * a mouse: it is a segmented control in the row's ⋯ (dragging onto a column is only a shortcut).
 *
 * Asserts on rendered controls and on the request that leaves, never on a status code.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { CategoryManagement } from '../../components/CategoryManagement';

vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
  ToastProvider: ({ children }: any) => children,
}));

const CATEGORIES = [
  { id: 1, name: 'Housing', icon: 'home', color: '#3498db', parent_id: null, is_system: false, spending_type: 'fixed' },
  // A subcategory with NO budget and NO spending: unreachable from the budget page by construction.
  { id: 2, name: 'Home repairs', icon: 'wrench', color: '#3498db', parent_id: 1, is_system: false, spending_type: null },
  { id: 3, name: 'Other', icon: 'tag', color: '#95a5a6', parent_id: null, is_system: true, spending_type: null },
  { id: 4, name: 'Groceries', icon: 'cart', color: '#2ecc71', parent_id: null, is_system: false, spending_type: 'flexible' },
  { id: 5, name: 'Coffee', icon: 'coffee', color: '#8e6e53', parent_id: null, is_system: false, spending_type: 'flexible' },
  { id: 9, name: 'Salary', icon: 'briefcase', color: '#2ecc71', parent_id: null, is_system: false, spending_type: null },
];

const SUMMARY = {
  success: true,
  window: { key: 'month', start: '2026-11-01', end: '2026-11-20' },
  currency: 'USD',
  came_in: 5000,
  groups: {
    fixed: { amount: 1800, share_of_income: 36, share_of_spending: 80 },
    flexible: { amount: 450, share_of_income: 9, share_of_spending: 20 },
    non_monthly: { amount: 0, share_of_income: 0, share_of_spending: 0 },
  },
  not_sorted: { amount: 0, count: 1 },
  categories: [
    { id: 1, amount: 1800, kind: 'fixed', inherited: false },
    { id: 2, amount: 0, kind: 'fixed', inherited: true },
    { id: 3, amount: 0, kind: null, inherited: false },
    { id: 4, amount: 400, kind: 'flexible', inherited: false },
    { id: 5, amount: 50, kind: 'flexible', inherited: false },
    // Salary is income: the server leaves it out, so the page does too.
  ],
};

let puts: Array<{ id: string; body: any }> = [];

const mount = (summary: unknown = SUMMARY) => {
  puts = [];
  server.use(
    http.get('*/api/v1/categories', () => HttpResponse.json({ categories: CATEGORIES })),
    http.get('*/api/v1/categories/summary', () => HttpResponse.json(summary)),
    http.put('*/api/v1/categories/:id', async ({ params, request }) => {
      puts.push({ id: String(params.id), body: await request.json() });
      return HttpResponse.json({ message: 'Category updated successfully' });
    }),
  );
  return render(<MemoryRouter><CategoryManagement /></MemoryRouter>);
};

beforeAll(() => { api.defaults.adapter = 'http'; });
beforeEach(() => { puts = []; });
afterEach(() => { server.resetHandlers(); });

const column = async (id: string) => within(await screen.findByTestId(`categories-col-${id}`));

describe('Categories, Wave 2: columns by kind', () => {
  it("leads with the server's fixed share of what came in, and the split of what went out", async () => {
    mount();
    expect(await screen.findByTestId('categories-fixed-share')).toHaveTextContent('36%');
    expect(screen.getByTestId('categories-split')).toHaveTextContent('Fixed 80% · Flexible 20% · Non-monthly 0%');
  });

  it('puts each category in the column of its kind, a subcategory with its parent, and leaves income out', async () => {
    mount();
    const fixed = await column('fixed');
    expect(fixed.getByText('Housing')).toBeInTheDocument();
    expect((await column('flexible')).getByText('Groceries')).toBeInTheDocument();
    expect((await column('none')).getByText('Other')).toBeInTheDocument();
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();
  });

  it("puts the server's money on the row, biggest first, and folds the rest with a count", async () => {
    mount();
    const flexible = await column('flexible');
    const rows = flexible.getAllByTestId('category-row').map((r) => r.textContent ?? '');
    expect(rows[0]).toMatch(/Groceries.*\$400\.00/);
    expect(rows[1]).toMatch(/Coffee.*\$50\.00/);
    const fixed = await column('fixed');
    expect(fixed.queryByText('Home repairs')).not.toBeInTheDocument();
    const fold = fixed.getByTestId('category-fold');
    expect(fold.textContent).toMatch(/1 more with nothing in November/);
    await userEvent.click(fold);
    expect(fixed.getByText('Home repairs')).toBeInTheDocument();
  });

  it('never folds a whole column away when nothing went out in it', async () => {
    mount();
    // Not sorted has only "Other", with nothing spent: it shows, with no fold.
    const none = await column('none');
    expect(none.getByText('Other')).toBeInTheDocument();
    expect(none.queryByTestId('category-fold')).not.toBeInTheDocument();
  });
});

describe('Categories, Wave 2: changing the kind from the keyboard', () => {
  it('writes the new kind through to PUT /categories/<id> from the row menu', async () => {
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Options for Groceries' }));
    const kinds = within(screen.getByRole('group', { name: 'Kind of spending for Groceries' }));
    expect(kinds.getByRole('button', { name: 'Flexible' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(kinds.getByRole('button', { name: 'Fixed' }));
    await vi.waitFor(() => expect(puts).toEqual([{ id: '4', body: { spending_type: 'fixed' } }]));
  });

  it('can put a category BACK to not sorted, sending null, and works on a system category too', async () => {
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Options for Housing' }));
    await user.click(within(screen.getByRole('group', { name: 'Kind of spending for Housing' }))
      .getByRole('button', { name: 'Unsorted' }));
    await vi.waitFor(() => expect(puts[0]).toEqual({ id: '1', body: { spending_type: null } }));
    await user.click(await screen.findByRole('button', { name: 'Options for Other' }));
    await user.click(within(screen.getByRole('group', { name: 'Kind of spending for Other' }))
      .getByRole('button', { name: 'Non-Monthly' }));
    await vi.waitFor(() => expect(puts[1]).toEqual({ id: '3', body: { spending_type: 'non_monthly' } }));
  });

  it('still lists and sorts on an older server with no summary', async () => {
    server.use(http.get('*/api/v1/categories/summary', () => HttpResponse.json({ error: 'nope' }, { status: 404 })));
    puts = [];
    server.use(
      http.get('*/api/v1/categories', () => HttpResponse.json({ categories: CATEGORIES })),
      http.put('*/api/v1/categories/:id', async ({ params, request }) => {
        puts.push({ id: String(params.id), body: await request.json() });
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    render(<MemoryRouter><CategoryManagement /></MemoryRouter>);
    expect((await column('fixed')).getByText('Housing')).toBeInTheDocument();
    expect(screen.queryByTestId('categories-fixed-share')).not.toBeInTheDocument();
  });
});

describe('Categories filters and a category\'s transactions (Harun 2026-11-21)', () => {
  it('filters by kind, by spending, and opens a category\'s transactions in a side panel from the server', async () => {
    const asked: Array<Record<string, string>> = [];
    mount();
    server.use(http.get('*/api/v1/transactions/', ({ request }) => {
      asked.push(Object.fromEntries(new URL(request.url).searchParams));
      return HttpResponse.json({ success: true, transactions: [
        { id: 70, description: 'Fresh market', amount: -400, date: '2026-11-12T09:00:00' }],
      summary: { total_income: 0, total_expense: 400, net_balance: -400 }, pagination: { total: 1 } });
    }));
    await screen.findByTestId('categories-col-fixed');
    const filters = screen.getByTestId('category-filters');
    await userEvent.click(within(filters).getByRole('button', { name: 'Flexible' }));
    expect(screen.queryByTestId('categories-col-fixed')).toBeNull();
    expect(screen.getByTestId('categories-col-flexible')).toBeInTheDocument();
    await userEvent.click(within(filters).getByRole('button', { name: 'Nothing yet' }));
    expect(within(screen.getByTestId('categories-col-flexible')).queryByText('Groceries')).toBeNull();
    await userEvent.click(within(filters).getByRole('button', { name: 'Any' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open the transactions in Groceries' }));
    expect(await screen.findByText('Fresh market')).toBeInTheDocument();
    expect(screen.getByTestId('category-panel-total')).toHaveTextContent('$400.00 went out in 1 transaction');
    expect(asked.at(-1)).toMatchObject({ category_id: '4', start_date: '2026-11-01', end_date: '2026-11-20' });
  });
});

describe('Categories, a brand-new self-host', () => {
  it('renders its empty columns from the default (empty) handlers, with no broken figures', async () => {
    server.use(http.get('*/api/v1/categories', () => HttpResponse.json({ success: true, categories: [] })));
    render(<MemoryRouter><CategoryManagement /></MemoryRouter>);
    const fixed = await column('fixed');
    expect(fixed.getByText('No categories here yet.')).toBeInTheDocument();
    expect(screen.getByTestId('categories-fixed-amount')).toHaveTextContent('$0.00');
    expect(screen.getByTestId('categories-hero')).toHaveTextContent('Nothing has gone out in a sorted category yet this month.');
    expect(screen.queryByTestId('categories-col-none')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

/**
 * Dashboard C (approved by Harun 2026-11-20): the hero, the cards under it, and what left the page.
 *
 * - The hero's four figures are the SAME server figures and labels the tiles drew (`/analytics/dashboard`).
 * - This week still shows, in the hero's slot.
 * - Cash Flow, the Monthly Expense Breakdown and the page-guide tips card are gone; the "?" stays.
 * - Budgets draw the server's pace mark only where the overview says it applies.
 * - Goals take the server's `progress`, rust for a debt.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { useGuideStore } from '../../store/guideStore';
import Dashboard from '../../pages/Dashboard';

vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
  ToastProvider: ({ children }: any) => children,
}));

beforeAll(() => { api.defaults.adapter = 'http'; });

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'alex@test.com', name: 'Alex Demo', default_currency_code: 'USD' } as any,
    token: 'tok', refreshToken: 'r', isAuthenticated: true,
  });
});

const row = (id: number, name: string, amount: number, spent: number, pace_applies = true) => ({
  id, name: null, amount, month_amount: amount, spent, period: 'monthly', pace_applies, category: { id, name },
});

function mock({ thisWeek = true, members = [] as Array<{ id: string; name: string }> } = {}) {
  server.use(
    http.get('*/api/v1/team/members', () => HttpResponse.json(members.map((m) => ({ ...m, email: m.id, role: 'member', joinedAt: '2026-01-01' })))),
    // No other slot card has something to say today, so the slot reaches This week.
    http.get('*/api/v1/learnpal/recall', () => HttpResponse.json({ enabled: false, recall: null })),
    http.get('*/api/v1/analytics/dashboard', () => HttpResponse.json({
      success: true,
      data: { net_worth: -3521.8, current_month_income: 4750, current_month_expenses_only: 2715.7, expenses: [],
        current_month_savings_rate: 42.83 },
    })),
    http.get('*/api/v1/accounts', () => HttpResponse.json({ success: true, accounts: [
      { id: 1, name: 'Primary Checking', account_type: 'checking', balance: 5000, currency_code: 'USD' },
      { id: 2, name: 'Visa Credit Card', account_type: 'credit', balance: -800, currency_code: 'USD' },
    ] })),
    http.get('*/api/v1/budgets/overview', () => HttpResponse.json({
      success: true, budgets: [],
      pace: { fraction: 0.6667, day: 20, days_in_month: 30, as_of: '2026-11-20' },
      groups: [
        { value: 'fixed', budgets: [row(1, 'Housing', 2000, 1800)] },
        { value: 'flexible', budgets: [row(2, 'Food & Dining', 500, 316.17), row(3, 'Shopping', 400, 157.12)] },
        { value: 'non_monthly', budgets: [row(4, 'Car insurance', 1200, 1100, false)] },
      ],
      unsorted: { count: 0, actual: 0, categories: [], budget_count: 0, budgets: [] },
    })),
    http.get('*/api/v1/goals', () => HttpResponse.json({ success: true, goals: [
      { id: 1, name: 'Emergency fund', target_amount: 16000, current_amount: 8000, start_amount: 2000,
        direction: 'accumulate', progress: 0.375, kind: 'savings',
        peak: { scale: 'build', magnitude: 8000, unmeasured: false, band: 3,
          mountain: { slug: 'mount-rainier', name: 'Mount Rainier', elevation_m: 4392 } } },
      { id: 2, name: 'Pay off the Visa', target_amount: 0, current_amount: -800, start_amount: -1650,
        direction: 'paydown', progress: 0.5152, kind: 'payoff',
        peak: { scale: 'cost', magnitude: 13.33, unmeasured: false, band: 1, apr: 19.99,
          mountain: { slug: 'ben-nevis', name: 'Ben Nevis', elevation_m: 1345 } } },
    ] })),
    http.get('*/api/v1/learnpal/this-week', () => HttpResponse.json(thisWeek ? {
      enabled: true,
      lesson: { id: 'fixed-share', skill: 'fixed-costs', card: 'Some of November is already decided.',
        action: { label: 'Sort your budget lines', href: '/budgets' } },
      week: { start: '2026-11-16', end: '2026-11-22' },
    } : { enabled: false, lesson: null })),
    http.get('*/api/v1/learnpal/skills-progress', () => HttpResponse.json({ enabled: true, skills: [
      { id: 'read-your-month', title: 'Read your month', marks: { understood: false, used: false, remembered: false } },
      { id: 'fixed-costs', title: 'Know your fixed costs', marks: { understood: true, used: false, remembered: false } },
      { id: 'buffer', title: 'Build a buffer', marks: { understood: false, used: true, remembered: false } },
      { id: 'interest', title: 'Understand interest', marks: { understood: false, used: false, remembered: false } },
      { id: 'non-monthly', title: 'Plan for non-monthly costs', marks: { understood: false, used: false, remembered: false } },
      { id: 'pay-down', title: 'Pay down debt', marks: { understood: false, used: false, remembered: false } },
    ] })),
  );
}

const renderPage = () => render(
  <MemoryRouter><ThemeProvider><Dashboard /></ThemeProvider></MemoryRouter>,
);

describe('Dashboard C: the hero', () => {
  // A counted figure (motion kit Count) reads as its final value through its label; the text is drawn twice, once
  // invisibly to hold the width, so the figures are found by label. Core joins a sign to its symbol with U+2060
  // (styles/money.tsx SIGN_JOINER), so a minus never wraps away from its amount.
  it('draws the same four server figures under the same labels, in the hero', async () => {
    mock();
    renderPage();
    const hero = await screen.findByTestId('dashboard-hero');
    await waitFor(() => expect(within(hero).getByText('Net Worth')).toBeInTheDocument());
    const figures = within(hero).getByTestId('page-totals');
    expect(within(figures).getByText('Monthly Income')).toBeInTheDocument();
    expect(within(figures).getByText('Monthly Expenses')).toBeInTheDocument();
    expect(within(figures).getByText('Savings Rate')).toBeInTheDocument();
    expect(within(figures).getByLabelText('−\u2060$3,521.80')).toBeInTheDocument();
    expect(within(figures).getByLabelText('$4,750.00')).toBeInTheDocument();
    expect(within(figures).getByLabelText('$2,715.70')).toBeInTheDocument();
    expect(within(figures).getByText('43%')).toBeInTheDocument();
    // Net worth keeps a visible window note; the month notes are said once, by the pill.
    expect(within(figures).getByText('Accounts and investments').className).not.toContain('sr-only');
  });

  it('a failed first load offers a retry and prints no $0.00 figures; the retry loads them', async () => {
    mock();
    let calls = 0;
    server.use(http.get('*/api/v1/analytics/dashboard', () => {
      calls += 1;
      return calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json({ success: true, data: {
        net_worth: 100, current_month_income: 200, current_month_expenses_only: -50, current_month_savings_rate: 0.75 } });
    }));
    renderPage();
    const failed = await screen.findByTestId('dashboard-figures-failed');
    expect(screen.queryByTestId('page-totals')).toBeNull();
    expect(screen.getByTestId('dashboard-hero')).not.toHaveTextContent('$0.00');
    fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    const figures = await screen.findByTestId('page-totals');
    expect(within(figures).getByLabelText('$200.00')).toBeInTheDocument();
  });

  it('brings back the Monthly expense breakdown: months from the server, the current month open with its split and rows', async () => {
    mock();
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const seen: string[] = [];
    server.use(
      http.get('*/api/v1/analytics/spending-summary', ({ request }) => {
        const g = new URL(request.url).searchParams.get('group_by') ?? 'category';
        seen.push(g);
        if (g === 'month') return HttpResponse.json({ groups: [{ key, label: key, total: 2715.7, count: 41 }], total: 2715.7, count: 41 });
        return HttpResponse.json({ groups: [{ key: 1, label: 'Housing', total: 2059.49, count: 3 }], total: 2059.49, count: 3 });
      }),
      http.get('*/api/v1/transactions/', () => HttpResponse.json({ success: true, transactions: [
        { id: 9, description: 'Rent', amount: -1800, date: `${key}-01T09:00:00` }], pagination: { total: 1 } })),
    );
    renderPage();
    const card = await screen.findByTestId('monthly-breakdown');
    expect(within(card).getByRole('heading', { name: 'Monthly expense breakdown' })).toBeInTheDocument();
    await waitFor(() => expect(within(card).getByText('$2,715.70')).toBeInTheDocument());
    await waitFor(() => expect(within(card).getByText('Housing')).toBeInTheDocument());
    expect(within(card).getByText('$2,059.49')).toBeInTheDocument();
    expect(within(card).getByText('Rent')).toBeInTheDocument();
    expect(seen).toContain('month');
    expect(seen).toContain('top_category');
  });

  it('reads the savings rate from the server, not from the two figures beside it', async () => {
    mock();
    server.use(http.get('*/api/v1/analytics/dashboard', () => HttpResponse.json({ success: true, data: {
      net_worth: 0, current_month_income: 4750, current_month_expenses_only: 2715.7, expenses: [],
      current_month_savings_rate: -12.4 } })));
    renderPage();
    const hero = await screen.findByTestId('dashboard-hero');
    await waitFor(() => expect(within(hero).getByText('-12%')).toBeInTheDocument());
    expect(within(hero).queryByText('43%')).toBeNull();
  });

  it('a member change keeps the page (no skeleton), keeps focus on the filter and moves the figures', async () => {
    mock({ members: [{ id: 'a@test.com', name: 'Alice' }, { id: 'b@test.com', name: 'Bob' }] });
    renderPage();
    const filter = await screen.findByLabelText('Show figures for');
    filter.focus();
    server.use(http.get('*/api/v1/analytics/dashboard', () => HttpResponse.json({ success: true, data: {
      net_worth: 1000, current_month_income: 100, current_month_expenses_only: 50, expenses: [],
      current_month_savings_rate: 50 } })));
    fireEvent.change(filter, { target: { value: 'b@test.com' } });
    expect(screen.queryByText('Loading dashboard...')).toBeNull();
    expect(screen.getByTestId('dashboard-hero')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByTestId('dashboard-hero')).getByLabelText('$1,000.00')).toBeInTheDocument());
    expect(document.activeElement).toBe(screen.getByLabelText('Show figures for'));
  });

  it('greets by the time of day, as the page h1, and keeps the scope line', async () => {
    mock();
    renderPage();
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(h1.textContent).toMatch(/^Good (morning|afternoon|evening), Alex$/);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Everyone in your household')).toBeInTheDocument();
    expect(screen.getByTestId('page-hero-pill').textContent).toMatch(/so far$/);
  });

  it('still shows This week, directly below the hero, never inside it', async () => {
    mock();
    renderPage();
    const card = await screen.findByTestId('this-week-card');
    expect(screen.getByTestId('dashboard-hero').contains(card)).toBe(false);
    expect(screen.getByTestId('dashboard-lesson').contains(card)).toBe(true);
    expect(screen.getByTestId('this-week-heading').textContent).toContain('Nov 16 – 22');
  });

  it('draws the range in the hero, with Everest when the wallet has a climb', async () => {
    mock();
    renderPage();
    const hero = await screen.findByTestId('dashboard-hero');
    await waitFor(() => expect(within(hero).getByTestId('goal-range')).toBeInTheDocument());
    expect(hero.querySelectorAll('[data-testid="range-peak"]')).toHaveLength(2);
    expect(hero.querySelector('[data-guide="dashboard-range"]')).not.toBeNull();
    expect(hero.querySelector('[data-guide="dashboard-totals"]')).not.toBeNull();
  });
});

describe('Dashboard C: what left the page', () => {
  it('has no Cash Flow chart and no tips card; the month links to Transactions', async () => {
    mock();
    // A first visit: the guide card would have shown on the old page.
    useGuideStore.setState({ status: 'ready', dismissed: [], reopened: null, touring: null } as any);
    renderPage();
    await screen.findByTestId('dashboard-hero');
    await waitFor(() => expect(screen.getByTestId('where-month-went')).toBeInTheDocument());
    expect(screen.queryByText('Cash Flow')).not.toBeInTheDocument();
    expect(document.querySelector('[data-guide-card="dashboard"]')).toBeNull();
    expect(screen.getByTestId('see-every-transaction').getAttribute('href')).toBe('/transactions');
    // The full skills trail stays on Learn; the Dashboard has the compact card.
    expect(screen.queryByTestId('skills-card')).not.toBeInTheDocument();
  });
});

describe('Dashboard C: the cards', () => {
  it('with Learn switched off there is no skills card and no empty column', async () => {
    mock();
    server.use(http.get('*/api/v1/learnpal/skills-progress', () => HttpResponse.json({ enabled: false, skills: [] })));
    renderPage();
    const month = await screen.findByTestId('where-month-went');
    expect(screen.queryByTestId('skills-compact')).toBeNull();
    expect(month.closest('.fp-dash-row')!.className).toContain('is-single');
  });

  it('Where November went: the hero\'s out, "out of" the hero\'s in', async () => {
    mock();
    renderPage();
    const card = await screen.findByTestId('where-month-went');
    await waitFor(() => expect(within(card).getByLabelText('$2,715.70')).toBeInTheDocument());
    expect(within(card).getByText('out of $4,750.00 that came in')).toBeInTheDocument();
  });

  it('Your skills: started skills as chips, the rest counted, a link to all six', async () => {
    mock();
    renderPage();
    const card = await screen.findByTestId('skills-compact');
    expect(within(card).getAllByTestId('skill-chip-row')).toHaveLength(2);
    // Marks are independent: each held mark is its own chip; the This week skill says so on its name.
    expect(within(card).getByText('Know your fixed costs · This week')).toBeInTheDocument();
    expect(within(card).getByText('Understood')).toBeInTheDocument();
    expect(within(card).getByText('Used on your money')).toBeInTheDocument();
    expect(within(card).getAllByRole('link')).toHaveLength(1);       // one link to Learn
    expect(within(card).getByText('4 more to start')).toBeInTheDocument();
    expect(within(card).getByTestId('skills-see-all').getAttribute('href')).toBe('/learnpal');
  });

  it('has no Budgets card (Harun 2026-11-21: "Where the month went" already shows the month), and the breakdown sits under Accounts and Goals', async () => {
    mock();
    renderPage();
    await screen.findByTestId('dashboard-hero');
    const breakdown = await screen.findByTestId('monthly-breakdown');
    expect(screen.queryByRole('heading', { name: 'Budgets' })).not.toBeInTheDocument();
    const row = document.querySelector('.fp-dash-row--two');
    expect(row).not.toBeNull();
    expect(row!.compareDocumentPosition(breakdown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Accounts: type under the name, a debt in rust with its sign', async () => {
    mock();
    renderPage();
    const card = await screen.findByTestId('accounts-card');
    await waitFor(() => expect(within(card).getByText('Visa Credit Card')).toBeInTheDocument());
    expect(within(card).getByText('Credit')).toBeInTheDocument();
    const owed = within(card).getByText('−$800.00');
    expect(owed.getAttribute('data-owed')).toBe('true');
  });

  it('Goals: the server\'s progress and the goal\'s own words, rust for a debt', async () => {
    mock();
    renderPage();
    const card = await screen.findByTestId('goals-card');
    await waitFor(() => expect(within(card).getAllByTestId('goal-line')).toHaveLength(2));
    const [save, debt] = within(card).getAllByTestId('goal-line');
    expect(save.querySelector('[data-testid="goal-fill"]')!.getAttribute('data-width')).toBe('37.5%');
    expect(debt.getAttribute('data-direction')).toBe('paydown');
    expect(debt.querySelector('[data-testid="goal-fill"]')!.getAttribute('data-colour')).toBe('var(--peak-cost)');
    expect(within(card).getByText('$800.00 left of $1,650.00')).toBeInTheDocument();
  });
});

describe('Dashboard C: a brand-new self-host with no data', () => {
  it('Dashboard renders with every handler empty: no NaN, no $0.00 savings rate, the range invites a goal', async () => {
    server.use(
      http.get('*/api/v1/team/members', () => HttpResponse.json([])),
      http.get('*/api/v1/accounts', () => HttpResponse.json({ success: true, accounts: [] })),
      http.get('*/api/v1/goals', () => HttpResponse.json({ success: true, goals: [] })),
      http.get('*/api/v1/analytics/spending-summary', ({ request }) => HttpResponse.json({
        success: true, groups: [], total: 0, count: 0, start_date: '2026-12-01', end_date: '2026-12-31',
        group_by: new URL(request.url).searchParams.get('group_by') ?? 'category',
      })),
      http.get('*/api/v1/transactions/', () => HttpResponse.json({ success: true, transactions: [], total: 0, pages: 0 })),
      http.get('*/api/v1/learnpal/this-week', () => HttpResponse.json({ enabled: false, lesson: null })),
      http.get('*/api/v1/learnpal/skills-progress', () => HttpResponse.json({ enabled: false, skills: [] })),
      http.get('*/api/v1/learnpal/recall', () => HttpResponse.json({ enabled: false, recall: null })),
    );
    const { container } = render(<ThemeProvider><MemoryRouter><Dashboard /></MemoryRouter></ThemeProvider>);
    const hero = await screen.findByTestId('dashboard-hero');
    await waitFor(() => expect(within(hero).getByText('Net Worth')).toBeInTheDocument());
    // No income recorded: the rate says so, never "0%" or "NaN%".
    expect(within(hero).getByText('—')).toBeInTheDocument();
    expect(within(hero).getByText('No income recorded this month. Add it when you have it.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
    // No goals and no climb: the range is the invitation.
    expect(within(hero).getByText('Set a goal and it appears here as a mountain')).toBeInTheDocument();
    // The cards still stand, empty, with their links.
    expect(screen.getByRole('link', { name: 'See every transaction' })).toHaveAttribute('href', '/transactions');
  });
});


/**
 * Budgets C (Harun's pick, 2026-11-20): the hero, the lesson line, the ⋯ menu and what the redesign removed.
 *
 * *** THE HERO'S FIXTURE IS CHOSEN SO A CLIENT-SIDE FIGURE CANNOT PASS. *** `totals.remaining` is 512.34, which is
 * neither planned − actual (1,720 − 1,583 = 137) nor planned − the rows' spend (1,720 − 1,763 = −43) nor the old
 * page's `budgets.reduce` difference. Only the server's own figure prints 512.34. The pace is day 23 of 31 of August
 * 2026 (the server's `as_of`), which cannot be today, so a day count or month name from the browser clock would show
 * up. `days_left` and `per_day` are the SERVER's (review of #167: one server rule, today counts): 9 and 61.11, which
 * is deliberately not 512.34 / 9 (56.93), so a hero that divided for itself would fail.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi, onTestFinished } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { readFileSync } from 'fs';
import { join } from 'path';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { useGuideStore } from '../../store/guideStore';
import BudgetsMinimal from '../../pages/BudgetsMinimal';
import { rowStatus } from '../../components/budgets/budgetFigures';

vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
  ToastProvider: ({ children }: any) => children,
}));

const PACE = { fraction: 0.7419, day: 23, days_in_month: 31, as_of: '2026-08-23' };

const row = (id: number, name: string, amount: number, spent: number, extra: Record<string, unknown> = {}) => ({
  id, name, amount, spent,
  remaining: amount - spent,
  percentage: amount > 0 ? (spent / amount) * 100 : 0,
  category_id: id + 100, category_name: name, category_icon: '', category_color: '#6c757d',
  period: 'monthly', is_active: true, user_id: 'alice@test.com', pace_applies: true,
  ...extra,
});

const overview = (extra: Record<string, unknown> = {}) => ({
  success: true,
  total_budget: 1720, total_spent: 1763, total_remaining: -43, percentage_used: 102.5, budget_count: 3,
  budgets: [row(1, 'Rent', 1000, 1040), row(2, 'Groceries', 600, 300), row(3, 'Dining out', 120, 423)],
  pace: PACE,
  groups: [
    { spending_type: 'fixed', label: 'Fixed', planned: 1000, actual: 1040, remaining: -40,
      budgets: [row(1, 'Rent', 1000, 1040, { pace_applies: false })], unbudgeted_actual: 0, unbudgeted_categories: [] },
    { spending_type: 'flexible', label: 'Flexible', planned: 720, actual: 723, remaining: -3,
      budgets: [row(2, 'Groceries', 600, 300), row(3, 'Dining out', 120, 423)],
      unbudgeted_actual: 49.99, unbudgeted_categories: [{ id: 77, name: 'Pharmacy', actual: 49.99 }] },
    { spending_type: 'non_monthly', label: 'Non-Monthly', planned: 0, actual: 0, remaining: 0, budgets: [],
      unbudgeted_actual: 0, unbudgeted_categories: [] },
  ],
  unsorted: { count: 0, actual: 0, categories: [], budget_count: 0, budgets: [] },
  totals: { planned: 1720, actual: 1583, remaining: 512.34, budgeted_actual: 1207.66, unbudgeted_actual: 49.99 },
  days_left: 9,
  per_day: 61.11,
  income: 4000,
  left_to_budget: 2280,
  ...extra,
});

const WHY_FIXED = { id: 'fixed-share', skill: 'fixed-costs',
  card: "Some of August is already decided. Here's how much of it you can still change.",
  action: { label: 'Sort your budget lines', href: '/budgets' } };
const WHY_SINKING = { id: 'non-monthly', skill: 'non-monthly',
  card: "Contents insurance comes once a year, and you can see it coming. Here's how to make it a small monthly thing.",
  action: { label: 'Plan it in budgets', href: '/budgets' } };
const SHORT = (id: string, tryBlock: Record<string, unknown>) => ({
  id, skill: id === 'non-monthly' ? 'non-monthly' : 'fixed-costs', skill_title: 'Know your fixed costs',
  long_lesson: null, number: 'n', explain: ['a'], try: tryBlock,
  action: { label: 'x', href: '/budgets' }, when: false,
  lines: { not_now: 'Not now', understood: 'Got it', when_prompt: 'When?' },
});

const writes: Array<{ url: string; body: unknown }> = [];
const deletes: string[] = [];
let overviewCalls = 0;
const compareAsked: Array<string | null> = [];

const mount = (body: Record<string, unknown>, opts: { why?: unknown[] } = {}) => {
  server.use(
    http.get('*/api/v1/budgets/overview', () => { overviewCalls += 1; return HttpResponse.json(body); }),
    http.get('*/api/v1/budgets/compare', ({ request }) => {
      const cat = new URL(request.url).searchParams.get('category_id');
      compareAsked.push(cat);
      return HttpResponse.json({ success: true, month: '2026-08', previous_month: '2026-07', is_current_month: true,
        day: 23, this: cat ? 300 : 1763, last_same_day: cat ? 250 : 1700, last_total: cat ? 410 : 2100,
        category: cat ? { id: Number(cat), name: 'Groceries' } : null,
        series: { average: 380, months: ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08'].map((m, k) => ({ month: m, total: 300 + k * 20, partial: k === 5 })) } });
    }),
    http.delete('*/api/v1/budgets/:id', ({ params }) => { deletes.push(String(params.id)); return HttpResponse.json({ success: true }); }),
    http.get('*/api/v1/categories*', () => HttpResponse.json({ categories: [] })),
    http.get('*/api/v1/transactions*', () => HttpResponse.json({
      transactions: [], has_next: false, page: 1, pages: 1, total: 0 })),
    http.get('*/api/v1/learnpal/why', () => HttpResponse.json(
      opts.why ? { enabled: true, cards: opts.why } : { enabled: false, cards: [] })),
    http.get('*/api/v1/learnpal/short/fixed-share', () => HttpResponse.json(SHORT('fixed-share', {
      kind: 'fixed_share', income: '4000.00', fixed_amount: '1520.00', share_percent: '38', month: 'July' }))),
    http.get('*/api/v1/learnpal/short/non-monthly', () => HttpResponse.json(SHORT('non-monthly', {
      kind: 'sinking', item: 'Contents insurance', yearly: '132.00', monthly: '11.00' }))),
    http.put('*/api/v1/categories/:id', async ({ request, params }) => {
      writes.push({ url: `categories/${params.id}`, body: await request.json() });
      return HttpResponse.json({ message: 'ok' });
    }),
  );
  return render(<MemoryRouter><BudgetsMinimal /></MemoryRouter>);
};

beforeAll(() => { api.defaults.adapter = 'http'; });
beforeEach(() => {
  writes.length = 0;
  deletes.length = 0;
  overviewCalls = 0;
  useAuthStore.setState({
    user: { id: 'alice@test.com', name: 'Alice', default_currency_code: 'USD' } as any,
    token: 'tok', refreshToken: 'r', isAuthenticated: true,
  });
});
afterEach(() => { server.resetHandlers(); });

const hero = () => screen.findByTestId('budgets-hero');

/** A brand-new self-host: the overview's empty shape exactly as the server sends it for a user with no rows
 *  (tests/integration/test_budget_overview_month.py `test_budgets_overview_empty_user`). */
const EMPTY_OVERVIEW = {
  success: true,
  total_budget: 0, total_spent: 0, total_remaining: 0, percentage_used: 0, budget_count: 0, budgets: [],
  groups: ['fixed', 'flexible', 'non_monthly'].map((t) => ({
    spending_type: t, label: t, planned: 0, actual: 0, remaining: 0, budgets: [],
    unbudgeted_actual: 0, unbudgeted_categories: [] })),
  unsorted: { count: 0, actual: 0, categories: [], uncategorised_actual: 0, budget_count: 0, budgets: [] },
  totals: { planned: 0, actual: 0, budgeted_actual: 0, unbudgeted_actual: 0, remaining: 0 },
  income: null, left_to_budget: null,
  income_section: { planned: 0, received: 0, budgets: [], still_to_come: 0 },
  pace: PACE, days_left: 9, per_day: null, month: '2026-08', is_current_month: true,
};

describe('a brand-new self-host', () => {
  it('Budgets renders with no budgets', async () => {
    const { container } = mount(EMPTY_OVERVIEW);
    const h = await hero();
    expect(within(h).getByText(/No plan for August yet/)).toBeTruthy();
    expect(await screen.findByText(/No budgets yet/i)).toBeTruthy();
    expect(within(h).getByText('Not given a job yet')).toBeTruthy();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('the pure figures', () => {
  it('classifies a row from the server: over is remaining < 0, the rest from percentage and pace', () => {
    const base = { amount: 100, month_amount: 100, pace_applies: true };
    expect(rowStatus({ ...base, spent: 120, remaining: -20, percentage: 100 }, PACE)).toEqual({ kind: 'over', amount: 20 });
    expect(rowStatus({ ...base, spent: 85, remaining: 15, percentage: 85 }, PACE)).toEqual({ kind: 'ahead' });
    expect(rowStatus({ ...base, spent: 70, remaining: 30, percentage: 70 }, PACE)).toEqual({ kind: 'onPace' });
    expect(rowStatus({ ...base, spent: 20, remaining: 80, percentage: 20 }, PACE)).toEqual({ kind: 'plenty' });
    expect(rowStatus({ ...base, spent: 20, remaining: 80, percentage: 20, pace_applies: false }, PACE))
      .toEqual({ kind: 'within' });
  });

  it('*** ROLLOVER: SPENT PAST THE PLAN BUT INSIDE PLAN + CARRY-OVER IS NOT OVER ***', () => {
    // Plan 100, 40 carried over, 120 spent: the server's remaining is 20 and its percentage 85.7.
    const row = { amount: 100, month_amount: 100, spent: 120, remaining: 20, percentage: 85.7, pace_applies: true };
    expect(rowStatus(row, PACE).kind).not.toBe('over');
  });
});

describe('the hero', () => {
  it('prints the SERVER remaining, with the days to go from the server pace', async () => {
    // The browser's clock is pinned to ANOTHER month than the server's as_of (August 2026), so this proves the hero
    // takes "this month" from the server, and the test no longer depends on the day it runs.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00'));
    onTestFinished(() => { vi.useRealTimers(); });
    mount(overview());
    const h = await hero();
    expect(h.textContent).toContain('$512.34');
    expect(h.textContent).toContain('left to spend, with 9 days to go');
    expect(h.textContent).not.toContain('$137.00');
    // The server's per_day, printed as sent: never 512.34 / 9 (56.93) worked out here.
    expect(h.textContent).toContain('That is about $61.11 a day for the rest of August.');
    expect(h.textContent).not.toContain('56.93');
    expect(h.textContent).toContain('Day 23 of 31');
  });

  it('reads the plan bar as budgeted spending, so planned − spent = the big number', async () => {
    mount(overview());
    const h = await hero();
    expect(h.textContent).toContain('$1,207.66 spent of $1,720.00 planned');
    expect(h.textContent).toContain('$49.99 more went to categories with no budget');
  });

  it('shows Came in and Not given a job yet from the server', async () => {
    mount(overview());
    const h = await hero();
    expect(within(h).getByText('Came in')).toBeTruthy();
    expect(within(h).getByText('Not given a job yet')).toBeTruthy();
    expect(h.textContent).toContain('$4,000.00');
    expect(h.textContent).toContain('$2,280.00');
  });

  it('says income is unknown with a dash, never a zero', async () => {
    mount(overview({ income: null, left_to_budget: null }));
    const h = await hero();
    expect(within(h).getAllByText('—').length).toBe(2);
    expect(h.textContent).toContain('No income recorded this month. Add it when you have it.');
  });

  it('takes the month and "this month" from the server pace, not the browser clock', async () => {
    mount(overview());
    const h = await hero();
    await waitFor(() => expect(h.textContent).toContain('August 2026'));
    expect(within(h).queryByRole('button', { name: 'Today' })).toBeNull();
  });

  it('says the last day plainly when the server has one day left', async () => {
    mount(overview({ pace: { ...PACE, day: 31, fraction: 1 }, days_left: 1, per_day: 512.34 }));
    const h = await hero();
    await waitFor(() => expect(h.textContent).toContain('left to spend, and today is the last day'));
    expect(h.textContent).toContain('Today is the last day of August.');
    expect(h.textContent).not.toContain('a day for the rest of');
  });

  it('opening a budget shows its last six months as bars from the server (Harun 2026-11-21: not a card at the top)', async () => {
    mount(overview());
    expect(screen.queryByTestId('budgets-compare')).toBeNull();
    const groceries = await screen.findByTestId('budget-row-2');
    await userEvent.click(within(groceries).getByRole('button', { name: 'Groceries' }));
    const chart = await screen.findByTestId('category-months-chart');
    expect(chart).toHaveTextContent('Last six months');
    expect(compareAsked).toContain('102');
  });

  it('another month asks the server for THAT month, hides the per-day line and says what went out', async () => {
    mount(overview());
    const asked: Array<string | null> = [];
    const base = overview();
    server.use(http.get('*/api/v1/budgets/overview', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month');
      asked.push(month);
      return HttpResponse.json(month
        ? { ...base, month, is_current_month: false, pace: null, days_left: null, per_day: null }
        : base);
    }));
    await waitFor(async () => expect((await hero()).textContent).toContain('August 2026'));
    await userEvent.click(within(await hero()).getByRole('button', { name: 'Previous month' }));
    await waitFor(async () => expect((await hero()).textContent).toContain('July 2026'));
    await waitFor(() => expect(asked).toContain('2026-07'));
    const h = await hero();
    expect(h.textContent).not.toContain('a day for the rest of');
    expect(h.textContent).toMatch(/In July, .* went out against the .* plan\./);
    expect(h.textContent).not.toContain('Day 23 of 31');
    expect(within(h).getByRole('button', { name: 'Today' })).toBeTruthy();
  });

  it('changes month QUIETLY: the hero is not remounted and no skeleton replaces the page', async () => {
    mount(overview());
    const before = await hero();
    await waitFor(() => expect(before.textContent).toContain('August 2026'));
    const calls = overviewCalls;
    await userEvent.click(within(before).getByRole('button', { name: 'Previous month' }));
    await waitFor(() => expect(overviewCalls).toBeGreaterThan(calls));
    await waitFor(() => expect(before.textContent).toContain('July 2026'));
    expect(screen.getByTestId('budgets-hero')).toBe(before);
  });

  it('with NO plan, says the first step and draws no plan bar (never "used up")', async () => {
    mount(overview({
      budgets: [], groups: overview().groups.map((g: any) => ({ ...g, planned: 0, actual: 0, remaining: 0, budgets: [] })),
      totals: { planned: 0, actual: 300, remaining: 0, budgeted_actual: 0, unbudgeted_actual: 300 }, per_day: null,
    }));
    const h = await hero();
    await waitFor(() => expect(h.textContent).toContain('No plan for August yet.'));
    expect(within(h).getByRole('button', { name: 'New budget' })).toBeTruthy();
    expect(h.textContent).not.toContain('used up');
    expect(h.textContent).not.toContain('spent of');
    expect(h.querySelector('.fp-bc-plan')).toBeNull();
  });

  it('HIDES the per-day line when nothing is left, and says so', async () => {
    mount(overview({ totals: { planned: 1720, actual: 1900, remaining: -63.5, budgeted_actual: 1783.5, unbudgeted_actual: 116.5 } }));
    const h = await hero();
    await waitFor(() => expect(h.textContent).toContain('August 2026'));
    expect(h.textContent).not.toContain('a day for the rest of');
    expect(h.textContent).toContain('$63.50');
    expect(h.textContent).toContain('past the plan this month');
    expect(h.textContent).toMatch(/The plan for \w+ is used up\./);
  });

  it('has named month buttons and the one primary action', async () => {
    useGuideStore.setState({
      status: 'ready', lang: 'en', dismissed: [], toured: [], reopened: null,
      pages: { budgets: { heading: 'Budgets: a plan you can adjust', lines: ['One.'], pose: 'map', tour: [] } } as never,
    });
    mount(overview());
    const h = await hero();
    // The guide's "?" stays in the hero (no row of its own); its card pops out under the hero (2026-11-21).
    for (const name of ['Previous month', 'Next month', 'New budget', 'About this page']) {
      expect(within(h).getByRole('button', { name })).toBeTruthy();
    }
  });
});

describe('what the redesign removed', () => {
  it('has no Budget Health bar and no totals row', async () => {
    mount(overview());
    await hero();
    expect(screen.queryByText('Budget Health')).toBeNull();
    expect(screen.queryByTestId('page-totals')).toBeNull();
  });

  it('does not open the tips card on its own, but the help button brings it back', async () => {
    useGuideStore.setState({
      status: 'ready', lang: 'en', dismissed: [], toured: [], reopened: null,
      pages: { budgets: { heading: 'Budgets: a plan you can adjust', lines: ['One.'], pose: 'map', tour: [] } } as never,
    });
    mount(overview());
    await hero();
    expect(screen.queryByRole('region', { name: /budgets: a plan you can adjust/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'About this page' }));
    expect(await screen.findByRole('region', { name: /budgets: a plan you can adjust/i })).toBeTruthy();
  });

  it('keeps the tour targets on the hero', async () => {
    mount(overview());
    await hero();
    expect(document.querySelector('[data-guide="budget-month"]')).not.toBeNull();
    expect(document.querySelector('[data-guide="budget-totals"]')).not.toBeNull();
  });

  it('source: the health bar and the totals row are gone from the page', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'pages', 'BudgetsMinimal.tsx'), 'utf8');
    expect(src).not.toContain("budgetsMinimal.budgetHealth'");
    expect(src).not.toContain('<TotalsRow');
  });
});

describe('the lesson line', () => {
  it('renders NOTHING when no lesson applies', async () => {
    mount(overview());
    await hero();
    expect(screen.queryByTestId('why-line')).toBeNull();
  });

  it('is the Why card, compact: the sentence, the small chart and the way into the lesson', async () => {
    mount(overview(), { why: [WHY_FIXED] });
    const line = await screen.findByTestId('why-line');
    expect(line.textContent).toContain('Some of August is already decided.');
    expect(within(line).getByRole('button', { name: 'Why it matters (1 min)' })).toBeTruthy();
    // No action button in the compact line: it would link back to this page.
    expect(within(line).queryByRole('button', { name: 'Sort your budget lines' })).toBeNull();
    const chart = await within(line).findByRole('img');
    expect(chart.getAttribute('aria-label')).toContain('38% of what came in is fixed');
    expect(line.textContent).toContain('Fixed 38%');
  });

  it('sits directly under the hero, before any other card (the pop-out anchor between them takes no space)', async () => {
    mount(overview(), { why: [WHY_FIXED] });
    const line = await screen.findByTestId('why-line');
    const anchor = (await hero()).nextElementSibling as HTMLElement;
    expect(anchor.className).toContain('fp-hero-guide-anchor');
    expect(anchor.nextElementSibling).toBe(line);
  });

});

describe('the non-monthly empty state', () => {
  it('uses the non-monthly lesson\'s own figures when it applies', async () => {
    mount(overview(), { why: [WHY_FIXED, WHY_SINKING] });
    const section = (await screen.findByRole('heading', { level: 2, name: 'Non-Monthly' })).closest('section')!;
    await waitFor(() => expect(section.textContent)
      .toContain('None yet. Contents insurance comes once a year: $11.00 a month would cover it.'));
    expect(within(section as HTMLElement).getByRole('button', { name: 'Plan it' })).toBeTruthy();
  });

  it('says it plainly when no lesson applies', async () => {
    mount(overview());
    const section = (await screen.findByRole('heading', { level: 2, name: 'Non-Monthly' })).closest('section')!;
    expect(section.textContent).toContain('No non-monthly budgets yet.');
    expect(within(section as HTMLElement).getByRole('button', { name: 'Plan it' })).toBeTruthy();
  });
});

describe('a flexible row', () => {
  it('says its status in plain words from the pace data', async () => {
    mount(overview());
    const flexible = (await screen.findByRole('heading', { level: 2, name: 'Flexible' })).closest('section')!;
    const groceries = within(flexible as HTMLElement).getByTestId('budget-row-2');
    expect(groceries.textContent).toContain('$300.00 of $600.00');
    expect(groceries.textContent).toContain('Plenty left');
    const dining = within(flexible as HTMLElement).getByTestId('budget-row-3');
    expect(dining.textContent).toContain('Over by $303.00');
  });

  it('shows an over-plan fixed cost in rust words, never the red token', async () => {
    mount(overview());
    const fixed = (await screen.findByRole('heading', { level: 2, name: 'Fixed' })).closest('section')!;
    const note = within(fixed as HTMLElement).getByText('$40.00 over the plan');
    expect(note.className).toContain('fp-bc-over');
    expect(note.getAttribute('style') ?? '').not.toContain('danger');
  });

  it('*** ROLLOVER: inside plan + carry-over is not over, and the carry-over is said ***', async () => {
    const rolled = row(2, 'Groceries', 600, 650, { remaining: 30, percentage: 95.6, rollover: true, rollover_amount: 80 });
    mount(overview({ groups: overview().groups.map((g: any) => (
      g.spending_type === 'flexible' ? { ...g, budgets: [rolled] } : g)) }));
    const r = await screen.findByTestId('budget-row-2');
    expect(r.textContent).not.toContain('Over by');
    expect(r.textContent).toContain('plus $80.00 carried over');
  });

  it('fills the bar from the server percentage, not spent / plan', async () => {
    const odd = row(2, 'Groceries', 600, 300, { percentage: 25 });
    mount(overview({ groups: overview().groups.map((g: any) => (
      g.spending_type === 'flexible' ? { ...g, budgets: [odd] } : g)) }));
    const r = await screen.findByTestId('budget-row-2');
    const fill = r.querySelector('.fp-bc-track [data-move="fill"]') as HTMLElement;
    expect(fill.style.width).toBe('25%');
  });
});

describe('the ⋯ menu', () => {
  const open = async () => {
    const button = await screen.findByRole('button', { name: 'Options for Groceries' });
    await userEvent.click(button);
    return { button, panel: await screen.findByTestId('budget-menu-2') };
  };

  it('is a real button named for the budget, closed until pressed', async () => {
    mount(overview());
    const button = await screen.findByRole('button', { name: 'Options for Groceries' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByLabelText('Spending group').length).toBe(0);
  });

  it('changes the spending type through the same control, and reloads QUIETLY (no skeleton)', async () => {
    mount(overview());
    const h = await hero();
    const { panel } = await open();
    const calls = overviewCalls;
    await userEvent.selectOptions(within(panel).getByLabelText('Spending group'), 'non_monthly');
    await waitFor(() => expect(writes).toContainEqual({ url: 'categories/102', body: { spending_type: 'non_monthly' } }));
    await waitFor(() => expect(overviewCalls).toBeGreaterThan(calls));
    expect(screen.getByTestId('budgets-hero')).toBe(h);
  });

  it('Escape from inside a select closes it back to its button', async () => {
    mount(overview());
    const { button, panel } = await open();
    await userEvent.tab();
    expect(document.activeElement).toBe(within(panel).getByLabelText('Spending group'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('budget-menu-2')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes when focus leaves it', async () => {
    mount(overview());
    const { panel } = await open();
    within(panel).getByLabelText('Spending group').focus();
    screen.getByRole('button', { name: 'New budget' }).focus();
    await waitFor(() => expect(screen.queryByTestId('budget-menu-2')).toBeNull());
  });

  it('Edit budget opens the same edit panel, and closing it returns focus to the ⋯', async () => {
    mount(overview());
    const { button, panel } = await open();
    await userEvent.click(within(panel).getByRole('button', { name: 'Edit budget' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue('600')).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('Delete budget asks, then sends DELETE for that budget', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    mount(overview());
    const { panel } = await open();
    await userEvent.click(within(panel).getByRole('button', { name: 'Delete budget' }));
    await waitFor(() => expect(deletes).toEqual(['2']));
    confirm.mockRestore();
  });

  it('a cancelled delete returns focus to the ⋯ and sends nothing', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    mount(overview());
    const { button, panel } = await open();
    await userEvent.click(within(panel).getByRole('button', { name: 'Delete budget' }));
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(deletes).toEqual([]);
    confirm.mockRestore();
  });
});

describe('touch targets are 44px, measured on the real stylesheet', () => {
  const px = (v: string) => parseFloat(v) || 0;
  const size = (el: Element) => {
    const cs = getComputedStyle(el);
    return { h: Math.max(px(cs.height), px(cs.minHeight)), w: Math.max(px(cs.width), px(cs.minWidth)) };
  };

  it('every control in the hero, the rows and the ⋯ is at least 44px tall', async () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(__dirname, '..', '..', 'styles', 'finpal-theme.css'), 'utf8');
    document.head.appendChild(style);
    try {
      mount(overview());
      const h = await hero();
      await userEvent.click(await screen.findByRole('button', { name: 'Options for Groceries' }));
      const panel = await screen.findByTestId('budget-menu-2');
      const controls = [
        ...h.querySelectorAll('button'),
        ...document.querySelectorAll('.fp-bc-row button'),
        ...panel.querySelectorAll('button, select'),
      ];
      expect(controls.length).toBeGreaterThan(10);
      for (const el of controls) {
        expect(size(el).h, `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent}`).toBeGreaterThanOrEqual(44);
      }
      for (const name of ['Previous month', 'Next month', 'Options for Groceries']) {
        expect(size(screen.getByRole('button', { name })).w).toBeGreaterThanOrEqual(44);
      }
    } finally {
      style.remove();
    }
  });
});

describe('the row icon', () => {
  it('prefers the stored icon, then whole words of the name', async () => {
    const { budgetLineIcon } = await import('../../components/budgets/budgetLineIcon');
    const { Car, HeartPulse, ShoppingCart, House, Tag, CreditCard } = await import('lucide-react');
    expect(budgetLineIcon('Transportation', '🏠')).toBe(House);       // the stored choice wins over the name
    expect(budgetLineIcon('Healthcare', null)).toBe(HeartPulse);      // never "car" inside "Healthcare"
    expect(budgetLineIcon('Healthcare', null)).not.toBe(Car);
    expect(budgetLineIcon('Credit cards', null)).toBe(CreditCard);    // never "car" inside "cards"
    expect(budgetLineIcon('Groceries', null)).toBe(ShoppingCart);
    expect(budgetLineIcon('Car', '📁')).toBe(Car);                    // the folder placeholder is not a choice
    expect(budgetLineIcon('Carpets', null)).toBe(Tag);
  });
});

describe('rows without a budget open their transactions (2026-11-21)', () => {
  it('a Not budgeted category opens this month\'s transactions in it, asked of the server by category and month', async () => {
    let asked: URL | null = null;
    mount(overview());
    server.use(http.get('*/api/v1/transactions*', ({ request }) => {
      asked = new URL(request.url);
      return HttpResponse.json({ transactions: [
        { id: 501, description: 'CVS Pharmacy', amount: 49.99, date: '2026-08-12', transaction_type: 'expense',
          category: { id: 77, name: 'Pharmacy' } },
        // A sub-category's row (the server's filter includes children): it has its own row, so it is not listed here.
        { id: 502, description: 'Vitamin Shop', amount: 12, date: '2026-08-13', transaction_type: 'expense',
          category: { id: 78, name: 'Supplements' } },
      ], pagination: { total: 2 }, has_next: false, page: 1, pages: 1, total: 2 });
    }));
    const row = await screen.findByTestId('unbudgeted-77');
    await userEvent.click(within(row).getByRole('button', { name: /Pharmacy/ }));
    await new Promise((r) => setTimeout(r, 300)); console.log('ROWHTML', row.innerHTML.slice(0, 1500), 'ASKED', String(asked));
    expect(await within(row).findByText('CVS Pharmacy')).toBeTruthy();
    expect(within(row).queryByText('Vitamin Shop')).toBeNull();
    expect(asked!.searchParams.get('category_id')).toBe('77');
    expect(asked!.searchParams.get('start_date')).toMatch(/^\d{4}-\d{2}-01$/);
    expect(within(row).getByRole('link', { name: /transactions/i }).getAttribute('href')).toBe('/transactions?category=77');
  });
});

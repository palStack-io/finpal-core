/**
 * The budget page's three groups, its Unsorted section and Left to budget.
 *
 * *** ASSERT ON RENDERED FIGURES, NOT ON THE PRESENCE OF A SECTION. *** A group
 * that renders with the wrong number renders perfectly, and every bug this
 * project has found across eight sessions returned 200 and looked fine.
 *
 * The fixtures use DELIBERATELY LONG category names. A name that fits at 1440
 * and overflows at 390 is the whole point of having a fixture at all, and short
 * ones cannot produce that.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import BudgetsMinimal from '../../pages/BudgetsMinimal';
import { useGuideStore } from '../../store/guideStore';

vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
  ToastProvider: ({ children }: any) => children,
}));

const LONG_FIXED = 'Rent, service charge and ground rent for the flat';
const LONG_FLEX = 'Groceries, household supplies and everything from the corner shop';
const LONG_UNSORTED = 'Gym membership and physiotherapy appointments';

const budgetRow = (id: number, name: string, amount: number, spent: number) => ({
  id,
  name,
  amount,
  spent,
  remaining: amount - spent,
  percentage: amount > 0 ? (spent / amount) * 100 : 0,
  category_id: id + 100,
  category_name: name,
  category_icon: '🏷️',
  category_color: '#6c757d',
  period: 'monthly',
  is_active: true,
  user_id: 'alice@test.com',
});

const overview = (extra: Record<string, unknown> = {}) => ({
  success: true,
  total_budget: 1720,
  total_spent: 1373,
  total_remaining: 347,
  percentage_used: 79.8,
  budget_count: 3,
  budgets: [
    budgetRow(1, LONG_FIXED, 1000, 1000),
    budgetRow(2, LONG_FLEX, 600, 723),
    budgetRow(3, 'Presents and seasonal giving', 120, 40),
  ],
  groups: [
    {
      spending_type: 'fixed',
      label: 'Fixed',
      planned: 1000,
      actual: 1000,
      remaining: 0,
      budgets: [budgetRow(1, LONG_FIXED, 1000, 1000)],
    },
    {
      spending_type: 'flexible',
      label: 'Flexible',
      planned: 600,
      actual: 723,
      remaining: -123,
      budgets: [budgetRow(2, LONG_FLEX, 600, 723)],
    },
    {
      spending_type: 'non_monthly',
      label: 'Non-Monthly',
      planned: 120,
      actual: 40,
      remaining: 80,
      budgets: [budgetRow(3, 'Presents and seasonal giving', 120, 40)],
    },
  ],
  unsorted: {
    count: 2,
    actual: 210,
    categories: [
      { id: 901, name: LONG_UNSORTED, actual: 180 },
      { id: 902, name: 'Bank fees', actual: 30 },
    ],
    budget_count: 0,
    budgets: [],
  },
  totals: { planned: 1720, actual: 1583, remaining: 137 },
  income: 4000,
  left_to_budget: 2280,
  ...extra,
});

/**
 * *** SCOPE EVERY QUERY TO A HEADING. *** 'Fixed', 'Flexible', 'Non-Monthly' and
 * 'Unsorted' each appear FIVE more times than you expect, as <option> elements
 * inside every SpendingTypeControl. A bare getByText finds six matches and the
 * first draft of this file failed nine ways for that one reason.
 */
const heading = (name: string) => screen.findByRole('heading', { level: 2, name });

/** The <section> a group heading lives in, so figures can be read from it. */
const sectionFor = async (name: string) =>
  (await heading(name)).closest('section') as HTMLElement;

const mount = (body: Record<string, unknown>) => {
  server.use(
    http.get('*/api/v1/budgets/overview', () => HttpResponse.json(body)),
    http.get('*/api/v1/categories/', () => HttpResponse.json({ categories: [] })),
    http.get('*/api/v1/categories', () => HttpResponse.json({ categories: [] })),
    http.get('*/api/v1/transactions*', () => HttpResponse.json({
      transactions: [], has_next: false, page: 1, pages: 1, total: 0,
    })),
  );
  return render(<MemoryRouter><BudgetsMinimal /></MemoryRouter>);
};

beforeAll(() => { api.defaults.adapter = 'http'; });

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'alice@test.com', name: 'Alice', default_currency_code: 'USD' } as any,
    token: 'tok', refreshToken: 'r', isAuthenticated: true,
  });
});

afterEach(() => { server.resetHandlers(); });

describe('Budgets page groups', () => {
  // Budgets C (2026-11-20): Flexible, the part you can move, comes first in the reading order (the wide right column
  // on a laptop, first on a phone); Fixed and Non-Monthly follow in the narrow column. Rows are h3s under them.
  it('renders all three group headings, Flexible first in the reading order', async () => {
    mount(overview());
    await heading('Fixed');
    const headings = screen.getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    expect(headings.indexOf('Flexible')).toBeGreaterThanOrEqual(0);
    expect(headings.indexOf('Flexible')).toBeLessThan(headings.indexOf('Fixed'));
    expect(headings.indexOf('Fixed')).toBeLessThan(headings.indexOf('Non-Monthly'));
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent))
      .toEqual(expect.arrayContaining([LONG_FIXED, LONG_FLEX]));
  });

  it('renders the SERVER subtotal, not one it summed itself', async () => {
    // The server says the flexible group's actual is 723. If the page ever
    // starts deriving this, a payload whose parts disagree with its total will
    // expose it -- which is the whole reason the server owns the figure.
    mount(overview({
      groups: overview().groups.map((g: any) => (
        g.spending_type === 'flexible' ? { ...g, actual: 999 } : g
      )),
    }));
    const section = await sectionFor('Flexible');
    // Money splits sign/symbol/digits into separate nodes, so read the text.
    expect(section.textContent).toContain('999');
  });

  // Budgets C: an overspend is said in words on the row ("Over by $123.00"), from the server's remaining, never
  // clamped to zero. Voice rule 1 ("no red first"): the chip is rust ink on a rust wash, never the red token.
  it('says an overspend as "Over by", from the server remaining, never clamped to zero', async () => {
    mount(overview());
    const section = await sectionFor('Flexible');
    expect(section.textContent).toContain('Over by $123.00');
    expect(section.textContent).toContain('$723.00 of $600.00');
  });

  it('draws the over chip in rust, not in a red or status-over token', async () => {
    mount(overview());
    const section = await sectionFor('Flexible');
    const chip = within(section).getByText('Over by $123.00');
    expect(chip.className).toContain('fp-bc-chip--over');
    expect(chip.getAttribute('style') ?? '').not.toMatch(/status-over|danger|red/);
  });

  it('shows the Unsorted section with its count when categories are unclassified', async () => {
    mount(overview());
    const section = await sectionFor('Unsorted');
    expect(within(section).getByText('2')).toBeTruthy();
    expect(within(section).getByText(LONG_UNSORTED)).toBeTruthy();
    expect(within(section).getByText('Bank fees')).toBeTruthy();
    expect(section.textContent).toContain('180');
  });

  it('hides the Unsorted section entirely when nothing is unsorted', async () => {
    mount(overview({
      unsorted: { count: 0, actual: 0, categories: [], budget_count: 0, budgets: [] },
    }));
    await heading('Fixed');
    expect(screen.queryByRole('heading', { level: 2, name: 'Unsorted' })).toBeNull();
  });

  // Budgets C names Left to budget "Not given a job yet" (income minus planned, the server's left_to_budget).
  it('renders Not given a job yet when income is known', async () => {
    mount(overview());
    expect(await screen.findByText('Not given a job yet')).toBeTruthy();
    expect(screen.getByText(/\$2,280/)).toBeTruthy();
  });

  it('says income is unknown rather than showing 0 when it is null', async () => {
    // *** THE DEMO'S ACTUAL SHAPE. *** Rendering null as 0 would print
    // "-$1,720 left to budget" to somebody who has not been paid yet.
    mount(overview({ income: null, left_to_budget: null }));
    expect(await screen.findByText('Not given a job yet')).toBeTruthy();
    expect(screen.getByText('No income recorded this month. Add it when you have it.')).toBeTruthy();
    // An em dash, not a figure, for Came in and for Not given a job yet. Zero would be a claim they earned nothing.
    expect(screen.getAllByText('\u2014').length).toBe(2);
  });

  /* *** REVERSED BY BUDGETS C (Harun, 2026-11-20). *** This test pinned "fixed is reported, not scored": a fixed row
     said "committed" with no plan and no bar. Budgets C shows a fixed cost against its plan under "Already decided",
     and an overspend as "$X over the plan" in rust words (never red, never a verdict). */
  it('shows a fixed cost against its plan under Already decided', async () => {
    mount(overview());
    const section = await sectionFor('Fixed');
    expect(section.textContent).toContain('Already decided');
    expect(section.textContent).toContain('$1,000.00 of $1,000.00');
    expect(section.textContent).not.toContain('committed');
    expect(section.textContent).not.toContain('over the plan');
  });

  it('offers a group control on every budget row (behind its ⋯) and one-tap kind buttons in Unsorted', async () => {
    mount(overview());
    await heading('Fixed');
    // The two unsorted categories show one-tap kind buttons (Navigation A step 4); each budget row's select is behind its ⋯.
    const picks = await screen.findAllByRole('group', { name: /^Choose a kind for / });
    expect(picks.length).toBe(2);
    expect(within(picks[0]).getAllByRole('button').map((b) => b.textContent)).toEqual(['Fixed', 'Flexible', 'Non-Monthly']);
    expect(screen.queryAllByLabelText('Spending group').length).toBe(0);
    for (const name of [LONG_FIXED, LONG_FLEX, 'Presents and seasonal giving']) {
      await userEvent.click(screen.getByRole('button', { name: `Options for ${name}` }));
      expect(screen.getAllByLabelText('Spending group').length).toBe(1);
      await userEvent.keyboard('{Escape}');
    }
    await userEvent.click(screen.getByRole('button', { name: `Options for ${LONG_FIXED}` }));
    const controls = screen.getAllByLabelText('Spending group');
    expect([...(controls[0] as HTMLSelectElement).options].map((o) => o.text))
      .toEqual(['Fixed', 'Flexible', 'Non-Monthly', 'Unsorted']);
  });

  it('renders an empty group rather than dropping it', async () => {
    mount(overview({
      groups: overview().groups.map((g: any) => (
        g.spending_type === 'non_monthly'
          ? { ...g, planned: 0, actual: 0, remaining: 0, budgets: [] }
          : g
      )),
    }));
    const section = await sectionFor('Non-Monthly');
    // Budgets C: the plain empty state when no non-monthly lesson applies, with a way to plan one.
    expect(within(section).getByText('No non-monthly budgets yet.')).toBeTruthy();
    expect(within(section).getByRole('button', { name: 'Plan it' })).toBeTruthy();
  });
});

/**
 * The pace mark — where you should be by now.
 *
 * *** THIS IS THE ONE MISSING CAPABILITY ON THIS PAGE. *** Everything else on
 * the Monarch gap list is layout over figures finPal already had; a budget's
 * whole job is to answer "am I burning this too fast", and until now the page
 * could not.
 *
 * The REFUSALS carry the design, so they are asserted harder than the mark
 * itself: a tick drawn on a yearly premium in March says "behind" about
 * something that is not due, and that is the false alarm which teaches people
 * to ignore the indicator that matters.
 */
describe('the pace mark', () => {
  /**
   * *** THESE NUMBERS MUST NOT MATCH TODAY'S REAL DATE, AND THE FIRST VERSION
   * DID. *** It used `day: 12 of 30` -> 40%, on a day that really was the 12th
   * of a 30-day month, so a sabotage replacing the server's fraction with
   * `new Date().getDate() / 30` produced the IDENTICAL 40% and the test passed.
   * The fixture could not tell the two apart.
   *
   * Day 23 of 31 is 74.19% and cannot collide with a client-derived figure on
   * any day of any month — which is what makes "the client did not derive this"
   * an assertion rather than a coincidence.
   */
  const PACE = { fraction: 0.7419, day: 23, days_in_month: 31, as_of: '2026-08-23' };

  const withPace = (rowExtra: Record<string, unknown>) => overview({
    pace: PACE,
    groups: [
      {
        spending_type: 'flexible', label: 'Flexible',
        planned: 400, actual: 100, remaining: 300,
        budgets: [{ ...budgetRow(1, 'Groceries', 400, 100), ...rowExtra }],
      },
    ],
  });

  const ticks = (c: HTMLElement) =>
    c.querySelectorAll('[title^="Today — day"]');

  it('draws the mark at the server\'s fraction, not one the client derived', async () => {
    const { container } = mount(withPace({ pace_applies: true }));
    await heading('Flexible');
    const mark = ticks(container)[0] as HTMLElement;
    expect(mark).toBeTruthy();
    // 0.4 -> 40%. If the client recomputed "today" it would drift from the
    // server's figure, which is the whole reason pace is sent and not derived.
    expect(mark.style.left).toBe('74.19%');
    expect(mark.getAttribute('title')).toContain('day 23 of 31');
    // And it is NOT what a client would compute from the real calendar today.
    const derived = `${(new Date().getDate() / 31) * 100}%`;
    expect(mark.style.left).not.toBe(derived);
  });

  it('DRAWS NOTHING when the server says the mark cannot be read', async () => {
    const { container } = mount(withPace({ pace_applies: false }));
    await heading('Flexible');
    expect(ticks(container).length).toBe(0);
  });

  it('SAYS WHY instead of leaving the row blank — a yearly budget', async () => {
    // *** A BLANK COLUMN READS AS A BUG; A SENTENCE READS AS A DECISION. ***
    mount(withPace({ pace_applies: false, period: 'yearly' }));
    expect(await screen.findByText(/No pace mark — this is a yearly budget/))
      .toBeTruthy();
  });

  it('SAYS WHY for a monthly budget in the non-monthly group', async () => {
    // The case a period check alone would miss: the period IS monthly, and the
    // group still means "resupply that is not monthly".
    mount(withPace({ pace_applies: false, period: 'monthly' }));
    expect(await screen.findByText(/No pace mark — not a monthly thing/))
      .toBeTruthy();
  });

  it('draws nothing and says nothing on a backend older than the feature',
    async () => {
      // `pace` absent entirely. Same discipline as `peak` missing from a goal:
      // render the old thing, never an "unmeasured" state that was not reported.
      const body = overview({
        groups: [{
          spending_type: 'flexible', label: 'Flexible',
          planned: 400, actual: 100, remaining: 300,
          budgets: [budgetRow(1, 'Groceries', 400, 100)],
        }],
      });
      delete (body as Record<string, unknown>).pace;
      const { container } = mount(body);
      await heading('Flexible');
      expect(ticks(container).length).toBe(0);
      expect(screen.queryByText(/No pace mark/)).toBeNull();
    });
});

/**
 * The income section — D-189.
 *
 * *** MONEY IN AND MONEY OUT ARE ARITHMETICALLY OPPOSITE AND USED TO RENDER
 * IDENTICALLY. *** A budget on an income category fell into `unsorted` and was
 * summed as planned SPENDING: on the live demo `totals.planned` went from
 * 1,400 to 5,900 and the page told the user they had £4,500 of unearned money
 * left to spend.
 *
 * The column NAMES carry the design, so they are asserted: "still to come" is
 * money that has not ARRIVED, and an expense's "remaining" is money still
 * available to SPEND. One heading over both is D-102's shape.
 */
describe('the income section', () => {
  const withIncome = (section: Record<string, unknown> | undefined) =>
    overview(section === undefined ? {} : { income_section: section });

  it('names its columns DIFFERENTLY from the expense columns', async () => {
    mount(withIncome({
      planned: 4500, received: 0, still_to_come: 4500,
      budgets: [budgetRow(9, 'Salary', 4500, 0)],
    }));
    const section = (await heading('Income')).closest('section') as HTMLElement;
    expect(within(section).getByText('Expected')).toBeTruthy();
    expect(within(section).getByText('Received')).toBeTruthy();
    expect(within(section).getByText('Still to come')).toBeTruthy();
    // And NOT the expense wording, which would collapse the distinction.
    expect(within(section).queryByText('Remaining')).toBeNull();
    expect(within(section).queryByText('Planned')).toBeNull();
  });

  it('SAYS INCOME HAS NO PACE MARK, rather than leaving a gap', async () => {
    /*
     * *** THE PACE COLUMN MEANS THE OPPOSITE THING FOR INCOME. *** Behind the
     * mark on an expense is GOOD — you are underspending. On income it is BAD —
     * the money has not arrived. And income arrives in LUMPS: a salary paid on
     * the 26th is 0% on day 11, which is not "behind", it is not due.
     */
    mount(withIncome({
      planned: 4500, received: 0, still_to_come: 4500,
      budgets: [budgetRow(9, 'Salary', 4500, 0)],
    }));
    expect(await screen.findByText(/Income has no pace mark/)).toBeTruthy();
  });

  it('RENDERS NOTHING when there are no income budgets', async () => {
    // An empty income block is a heading with nothing under it — the noise
    // D-192's guard exists to catch.
    mount(withIncome({ planned: 0, received: 0, still_to_come: 0, budgets: [] }));
    await heading('Flexible');
    expect(screen.queryByRole('heading', { level: 2, name: 'Income' })).toBeNull();
  });

  it('renders nothing on a backend older than the feature', async () => {
    mount(withIncome(undefined));
    await heading('Flexible');
    expect(screen.queryByRole('heading', { level: 2, name: 'Income' })).toBeNull();
  });
});

/**
 * The sinking fund — a Non-Monthly budget whose period is yearly.
 *
 * *** A £600 CAR TAX COMPARED AGAINST ONE MONTH ALWAYS READS AS AN OVERSPEND.
 * *** Owner decision 2026-09-13: the budget carries the ANNUAL amount and the
 * row shows the monthly set-aside, which is what the group's Planned total is
 * built from. That makes the page agree with `sinking-funds`, a lesson finPal
 * already ships — teaching one thing and computing another is worse than doing
 * neither.
 *
 * The assertion that carries the design is that the caption's number came from
 * the SERVER. Two places computing one figure is D-101, where two clients
 * deriving a total independently disagreed about it.
 */
describe('a sinking fund row', () => {
  /**
   * *** 30 IS DELIBERATELY NOT 450/12, WHICH IS 37.50. *** With a fixture whose
   * set-aside really was a twelfth of its amount, a client that divided
   * `amount` itself would print the identical string and this test could not
   * tell the two apart — the hole the pace fixture had in its first version,
   * where `day 12 of 30` matched the real calendar date.
   *
   * The figures are not meant to be realistic. They are meant to be
   * DISTINGUISHABLE, which is the only property a fixture has to have here.
   */
  const SET_ASIDE = 30;
  const ANNUAL = 450;

  const withSinking = (rowExtra: Record<string, unknown>) => overview({
    groups: [
      {
        spending_type: 'non_monthly', label: 'Non-Monthly',
        planned: SET_ASIDE, actual: 0, remaining: SET_ASIDE,
        budgets: [{
          ...budgetRow(7, 'Car tax', ANNUAL, 0),
          period: 'yearly',
          ...rowExtra,
        }],
      },
    ],
  });

  it("shows the SERVER's set-aside, never a twelfth it worked out itself", async () => {
    mount(withSinking({ is_sinking_fund: true, monthly_set_aside: SET_ASIDE }));
    expect(await screen.findByText(/Set aside \$30\.00 a month/)).toBeTruthy();
    // And NOT the twelfth a client would have worked out for itself.
    expect(screen.queryByText(/Set aside \$37\.50 a month/)).toBeNull();
  });

  it('says the amount is the WHOLE YEAR, so it does not read as a monthly target',
    async () => {
      mount(withSinking({ is_sinking_fund: true, monthly_set_aside: SET_ASIDE }));
      expect(await screen.findByText(/of \$450\.00 for the year/)).toBeTruthy();
    });

  it('says NEITHER thing on an ordinary row', async () => {
    mount(withSinking({ period: 'monthly' }));
    await heading('Non-Monthly');
    // "Set aside each month" is the Non-Monthly card's own subtitle; the row's caption is "Set aside $X a month".
    expect(screen.queryByText(/Set aside \$/)).toBeNull();
    expect(screen.queryByText(/for the year/)).toBeNull();
  });

  it('renders the row as it always did on a backend older than the feature',
    async () => {
      // Both fields absent — the same discipline as `pace` missing: render the
      // old thing, never an "unmeasured" state the server never reported.
      mount(withSinking({}));
      await heading('Non-Monthly');
      expect(screen.queryByText(/Set aside \$/)).toBeNull();
      expect(await screen.findByText(/of \$450\.00$/)).toBeTruthy();
    });
});

describe("the sinking-fund group header says which span it is", () => {
  const SET_ASIDE = 30;
  const ANNUAL = 450;

  const withGroup = (rowExtra: Record<string, unknown>) => overview({
    groups: [
      {
        spending_type: 'non_monthly', label: 'Non-Monthly',
        planned: SET_ASIDE, actual: 0, remaining: SET_ASIDE,
        budgets: [{ ...budgetRow(7, 'Car tax', ANNUAL, 0), period: 'yearly', ...rowExtra }],
      },
      {
        spending_type: 'flexible', label: 'Flexible',
        planned: 400, actual: 100, remaining: 300,
        budgets: [budgetRow(1, 'Groceries', 400, 100)],
      },
    ],
  });

  it('says so when a sinking fund is present', async () => {
    /*
     * The header reads "Planned £30" while the row under it reads "£0.00 of
     * £450.00 for the year". Both are correct and neither is obvious sitting one
     * above the other — D-102's shape, two right numbers reading as one claim.
     */
    mount(withGroup({ is_sinking_fund: true, monthly_set_aside: SET_ASIDE }));
    expect(await screen.findByText(/These figures are this month's/)).toBeTruthy();
  });

  it('*** SAYS NOTHING ON A GROUP WITH NO SINKING FUND ***', async () => {
    // Otherwise it is furniture on every budget page in the app, and a sentence
    // that is always there stops being read — the same reason the review page
    // is not a set of badges.
    mount(withGroup({}));
    const flexible = (await heading('Flexible')).closest('section') as HTMLElement;
    expect(within(flexible).queryByText(/These figures are this month's/)).toBeNull();
    expect(screen.queryByText(/These figures are this month's/)).toBeNull();
  });
});

describe('spending nobody budgeted is shown inside its own group', () => {
  /* *** THE PAGE REPORTED 474.28 OF 2,359.72 AND DREW A FULL GREEN BAR. ***
     `_unsorted_section` promises in its own docstring that unbudgeted spending
     is shown and not hidden, then skips every category that HAS a spending
     type — so on the demo, Housing (fixed, 1,800) and four flexible categories
     appeared in neither the groups nor the unsorted section, and Fixed said
     "Nothing here yet" while holding the rent. */
  const withUnbudgeted = overview({
    groups: [
      {
        spending_type: 'fixed', label: 'Fixed',
        planned: 0, actual: 0, remaining: 0, budgets: [],
        unbudgeted_actual: 1800,
        unbudgeted_categories: [{ id: 91, name: 'Housing', actual: 1800 }],
      },
      {
        spending_type: 'flexible', label: 'Flexible',
        planned: 600, actual: 238, remaining: 362,
        budgets: [budgetRow(2, 'Food & Dining', 600, 238)],
        unbudgeted_actual: 290.38,
        unbudgeted_categories: [
          { id: 1, name: 'Groceries', actual: 216.93 },
          { id: 2, name: 'Health & Fitness', actual: 49.99 },
          { id: 3, name: 'Pharmacy', actual: 23.45 },
        ],
      },
      {
        spending_type: 'non_monthly', label: 'Non-Monthly',
        planned: 0, actual: 0, remaining: 0, budgets: [],
        unbudgeted_actual: 0, unbudgeted_categories: [],
      },
    ],
  });

  it('*** A GROUP WITH NO BUDGETS STILL REPORTS WHAT IT COST ***', async () => {
    mount(withUnbudgeted);

    // Fixed has zero budgets and 1,800 of rent. The old empty state claimed
    // there was nothing here while this was true.
    await screen.findByRole('heading', { name: 'Fixed' });
    expect(await screen.findByTestId('unbudgeted-91')).toHaveTextContent('Housing');
    expect(screen.queryByText(/Nothing here yet/)).not.toBeInTheDocument();
  });

  it('offers to bring an unbudgeted category INTO the budget', async () => {
    mount(withUnbudgeted);

    const row = await screen.findByTestId('unbudgeted-1');       // Groceries
    expect(row).toHaveTextContent('Groceries');
    expect(within(row).getByRole('button', { name: 'Budget this' })).toBeInTheDocument();
  });

  it('*** DRAWS NO PROGRESS BAR, BECAUSE THERE IS NO LIMIT TO BE A FRACTION OF ***',
    async () => {
      /* Decision 5, one surface over: the only denominator this product draws
         is a target somebody chose. An empty bar beside 1,800 of rent reads as
         "0% used" when the truth is "nothing is capping this". */
      mount(withUnbudgeted);

      const row = await screen.findByTestId('unbudgeted-91');
      expect(row.querySelector('progress')).toBeNull();
      expect(row).not.toHaveTextContent(/of\s/);
      expect(row).not.toHaveTextContent('%');
    });

  it('*** ALL SPENDING IS STILL SAID, AND THE PLAN BAR STAYS THE BUDGETED SLICE ***', async () => {
    /* D-271's lesson, carried into Budgets C's hero. The old headline printed only budgeted spending under "Total
       Spent" (474.28 of 2,359.72 that left the account). The hero's plan bar is budgeted spending of the plan, so the
       bar, its caption and the big "left to spend" agree; the rest of the spending is said beside it in words. */
    mount(overview({
      totals: {
        planned: 1400, actual: 2359.72, remaining: 925.72,
        budgeted_actual: 474.28, unbudgeted_actual: 1885.44,
      },
    }));

    const hero = await screen.findByTestId('budgets-hero');
    expect(hero.textContent).toContain('$925.72');
    expect(hero.textContent).toContain('$474.28 spent of $1,400.00 planned');
    expect(hero.textContent).toContain('$1,885.44 more went to categories with no budget');
    expect(hero.textContent).not.toContain('137%');
  });

  it('*** NO GROUP COLLAPSES, SO THE UNBUDGETED RENT IS ALWAYS IN VIEW ***', async () => {
    /* The old groups collapsed, and collapsing Fixed once hid 1,800 of rent (D-271 one interaction later). Budgets C
       has one Not budgeted card that never folds a figure away: every row, biggest first. */
    mount(withUnbudgeted);
    const card = (await screen.findByRole('heading', { level: 2, name: 'Not budgeted' })).closest('section') as HTMLElement;
    const names = within(card).getAllByTestId(/^unbudgeted-/).map((r) => r.textContent);
    expect(names[0]).toContain('Housing');
    expect(names[0]).toContain('1,800');
    expect(names.map((n) => n?.split('$')[0])).toEqual(['Housing', 'Groceries', 'Health & Fitness', 'Pharmacy']);
    expect(document.querySelectorAll('section button[aria-expanded]').length)
      .toBe(document.querySelectorAll('.fp-bc-name-btn, .fp-bc-more').length);
  });

  it('prints the server total on Not budgeted only when it is exactly these rows', async () => {
    // `totals.unbudgeted_actual` also counts Unsorted's money; with Unsorted present the card shows rows only.
    mount(withUnbudgeted);
    const card = (await screen.findByRole('heading', { level: 2, name: 'Not budgeted' })).closest('section') as HTMLElement;
    expect(card.querySelector('.fp-bc-card-sub')).toBeNull();
  });

  it('renders against a server that predates the field, rather than blanking', async () => {
    /* A self-hoster on an older image must get the page they always had. The
       first version read `.length` off undefined and took the whole Budgets
       page down — every test in the file above went red at once. */
    mount(overview());
    expect(await screen.findByRole('heading', { name: 'Flexible' })).toBeInTheDocument();
  });
});

describe('budgets page — its guide', () => {
  const COPY = { heading: 'Budgets: a plan for the month', lines: ['One.', 'Two.'], pose: 'map' as const, tour: [{ target: 'budget-month', title: 'T', body: 'B' }] };
  const prime = (dismissed: string[]) => useGuideStore.setState({
    status: 'ready', lang: 'en', pages: { budgets: COPY }, dismissed: dismissed as never, toured: [], reopened: null,
  });

  // Budgets C: the tips card no longer opens on its own; the hero's "?" (About this page) brings it up.
  it('keeps the card closed until the help button, and tags what its tour points at', async () => {
    prime([]);
    mount(overview());
    await screen.findByTestId('budgets-hero');
    expect(screen.queryByRole('region', { name: /budgets: a plan for the month/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /about this page/i }));
    expect(await screen.findByRole('region', { name: /budgets: a plan for the month/i })).toBeInTheDocument();
    expect(document.querySelector('[data-guide="budget-month"]')).not.toBeNull();
    expect(document.querySelector('[data-guide="budget-totals"]')).not.toBeNull();
  });

  it('reopens a dismissed card from the same help button', async () => {
    prime(['budgets']);
    mount(overview());
    await userEvent.click(await screen.findByRole('button', { name: /about this page/i }));
    expect(await screen.findByRole('region', { name: /budgets: a plan for the month/i })).toBeInTheDocument();
  });
});

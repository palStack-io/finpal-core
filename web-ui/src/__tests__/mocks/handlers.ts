import { http, HttpResponse } from 'msw';

// MSW 2.x setupServer (Node) requires absolute URLs.
// jsdom origin defaults to http://localhost.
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

// ── Auth ──────────────────────────────────────────────────────────────────────
// ── Page guides ───────────────────────────────────────────────────────────────
// Pages that mount `PageHead guide=…` ask for this on mount; an empty answer means no card.
export const guideHandlers = [
  http.get(`${BASE}/api/v1/modules/guides`, () =>
    HttpResponse.json({ pages: {}, dismissed: [], toured: [], lang: 'en' }),
  ),
  // Phase 1e: Dashboard and Budgets ask for the hard-month opening; none by default.
  http.get(`${BASE}/api/v1/modules/hard-month`, () => HttpResponse.json({ opening: null })),
];

export const authHandlers = [
  http.post(`${BASE}/api/v1/auth/login`, () =>
    HttpResponse.json({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      user: {
        id: 'test@test.com',
        email: 'test@test.com',
        name: 'Test User',
        default_currency_code: 'USD',
        hasCompletedOnboarding: true,
        modules: ['pointspal'],
        profile_emoji: '👤',
        timezone: 'UTC',
      },
    })
  ),

  http.get(`${BASE}/api/v1/auth/me`, () =>
    HttpResponse.json({
      id: 'test@test.com',
      email: 'test@test.com',
      name: 'Test User',
      default_currency_code: 'USD',
      hasCompletedOnboarding: true,
      modules: ['pointspal'],
    })
  ),

  // The sign-in page asks whether demo mode is on; off by default (a plain self-host).
  http.get(`${BASE}/api/v1/demo/status`, () => HttpResponse.json({ enabled: false, timeout_minutes: 0 })),

  // NOTE: deliberately no handler for /api/v1/users/me — that route does not
  // exist on the backend (only /api/v1/auth/me does). A mock for it previously
  // hid a live 404 in the OIDC callback. Leave it unmocked so any code that
  // calls it fails loudly.
];

// ── Transactions ──────────────────────────────────────────────────────────────
export const transactionHandlers = [
  // The trailing slash matters. This mock used to be registered on the
  // slash-less path and to return a `pagination` key, while the handler that
  // actually served that URL — the legacy blueprint's — read no query parameters
  // and sent no `pagination` at all. So the contract test asserted a shape the
  // server never produced, and passed. The legacy list handler is gone and the
  // restx handler serves both spellings; this mock now mirrors *its* payload,
  // `summary` included.
  //
  // Registered with a trailing slash only, deliberately: anything still calling
  // a URL this does not match fails loudly rather than matching a stale mock.
  http.get(`${BASE}/api/v1/transactions/`, ({ request }) => {
    const url = new URL(request.url);
    const perPage = Number(url.searchParams.get('per_page') ?? 50);
    const page = Number(url.searchParams.get('page') ?? 1);
    const total = 1;
    // `window` is opt-in on the server: with it come `summary.window`, `summary.unsorted_count` and `days`.
    const windowKey = url.searchParams.get('window');
    const windowed = windowKey ? {
      window: { key: windowKey, start: windowKey === 'all' ? null : '2026-04-01', end: '2026-04-30' },
      unsorted_count: 0,
    } : {};

    return HttpResponse.json({
      success: true,
      transactions: [
        {
          id: 1,
          description: 'Coffee',
          amount: 4.5,
          date: '2026-04-01T10:00:00',
          currency_code: 'USD',
          card_used: 'Cash',
          transaction_type: 'expense',
          category_id: 1,
          account_id: 1,
          user_id: 'test@test.com',
          category: { id: 1, name: 'Food', icon: '🍔' },
          account: { id: 1, name: 'Checking' },
        },
      ],
      summary: {
        total_income: 0,
        total_expense: 4.5,
        net_balance: -4.5,
        ...windowed,
      },
      pagination: {
        page,
        per_page: perPage,
        total,
        pages: Math.max(1, Math.ceil(total / perPage)),
        has_next: page * perPage < total,
        has_prev: page > 1,
      },
      ...(windowKey ? { days: [{ date: '2026-04-01', net: -4.5 }] } : {}),
    });
  }),

  http.get(`${BASE}/api/v1/transactions/recent`, () =>
    HttpResponse.json({ success: true, transactions: [] })
  ),

  http.get(`${BASE}/api/v1/transactions/:id`, ({ params }) =>
    HttpResponse.json({
      success: true,
      transaction: {
        id: Number(params.id),
        description: 'Coffee',
        amount: 4.5,
        date: '2026-04-01T10:00:00',
        currency_code: 'USD',
        card_used: 'Cash',
        transaction_type: 'expense',
        category_id: 1,
        account_id: 1,
        user_id: 'test@test.com',
      },
    })
  ),

  http.post(`${BASE}/api/v1/transactions`, () =>
    HttpResponse.json(
      {
        success: true,
        transaction: {
          id: 99,
          description: 'New',
          amount: 10.0,
          date: '2026-04-28T10:00:00',
          currency_code: 'USD',
          card_used: 'Cash',
          transaction_type: 'expense',
          user_id: 'test@test.com',
        },
        message: 'Transaction created successfully',
      },
      { status: 201 }
    )
  ),

  http.put(`${BASE}/api/v1/transactions/:id`, ({ params }) =>
    HttpResponse.json({
      success: true,
      transaction: {
        id: Number(params.id),
        description: 'Updated',
        amount: 5.0,
        date: '2026-04-01T10:00:00',
        currency_code: 'USD',
        card_used: 'Cash',
        transaction_type: 'expense',
        user_id: 'test@test.com',
      },
      message: 'Transaction updated successfully',
    })
  ),

  http.delete(`${BASE}/api/v1/transactions/:id`, () =>
    HttpResponse.json({ success: true, message: 'Transaction deleted successfully' })
  ),
];

// ── Accounts ──────────────────────────────────────────────────────────────────
export const accountHandlers = [
  // The Accounts page asks for this on mount, for the bank-sync callout. First in the
  // list deliberately: MSW matches in declaration order and `simplefin` is a perfectly
  // good `:id`, so a future GET `/accounts/:id` handler placed above this would swallow
  // it and the callout would read someone's account row as a connection status.
  http.get(`${BASE}/api/v1/accounts/simplefin/status`, () =>
    HttpResponse.json({ connected: false, accountCount: 0, lastSync: null })
  ),

  // Net worth from the server's one definition (UI audit 2026-11-20): the Accounts page reads this, never
  // a local sum. Matches the one Checking account below.
  http.get(`${BASE}/api/v1/accounts/summary`, () =>
    HttpResponse.json({
      success: true, net_worth: 1000.0, total_assets: 1000.0, accounts_assets: 1000.0,
      investment_total: 0, total_debts: 0, currency: 'USD',
    })
  ),

  http.get(`${BASE}/api/v1/accounts`, () =>
    HttpResponse.json({
      success: true,
      accounts: [
        {
          id: 1,
          name: 'Checking',
          account_type: 'checking',
          balance: 1000.0,
          currency_code: 'USD',
          institution: 'Bank of Test',
          is_active: true,
          user_id: 'test@test.com',
          import_source: 'manual',
        },
      ],
    })
  ),

  http.post(`${BASE}/api/v1/accounts`, () =>
    HttpResponse.json(
      {
        success: true,
        account: {
          id: 99,
          name: 'New Account',
          account_type: 'savings',
          balance: 0.0,
          currency_code: 'USD',
          is_active: true,
          user_id: 'test@test.com',
        },
        message: 'Account created successfully',
      },
      { status: 201 }
    )
  ),

  http.put(`${BASE}/api/v1/accounts/:id`, ({ params }) =>
    HttpResponse.json({
      success: true,
      account: {
        id: Number(params.id),
        name: 'Updated Account',
        account_type: 'checking',
        balance: 500.0,
        currency_code: 'USD',
        is_active: true,
        user_id: 'test@test.com',
      },
      message: 'Account updated successfully',
    })
  ),

  http.delete(`${BASE}/api/v1/accounts/:id`, () =>
    HttpResponse.json({ success: true, message: 'Account deleted successfully' })
  ),
];

// ── Budgets ───────────────────────────────────────────────────────────────────
export const budgetHandlers = [
  /*
   * The dashboard's range reads the user's goals (spec variant B). Two goals
   * with peaks and one WITHOUT, because `peak` is undefined on a backend that
   * predates mountains and the component must skip that one rather than invent
   * a shape for it — a fixture with only the happy case cannot show that.
   */
  http.get(`${BASE}/api/v1/goals`, ({ request }) =>
    HttpResponse.json({
      success: true,
      // `?summary=1` (the Goals hero) adds the server's three totals (`src/services/goal/summary.py`).
      ...(new URL(request.url).searchParams.get('summary')
        ? { summary: { currency: 'USD', saved: 1200, to_go: 8800, debt_left: 450, count: 3 } }
        : {}),
      goals: [
        {
          id: 1,
          name: 'Emergency fund',
          target_amount: 16000,
          current_amount: 8000,
          peak: {
            scale: 'build', magnitude: 8000, unmeasured: false, band: 3,
            mountain: { slug: 'mount-rainier', name: 'Mount Rainier', elevation_m: 4392 },
          },
        },
        {
          id: 2,
          name: 'Pay off the Visa',
          target_amount: 0,
          current_amount: -800,
          peak: {
            scale: 'cost', magnitude: 13.33, unmeasured: false, band: 1,
            mountain: { slug: 'ben-nevis', name: 'Ben Nevis', elevation_m: 1345 },
            apr: 19.99,
          },
        },
        { id: 3, name: 'A goal from before mountains', target_amount: 100, current_amount: 0 },
      ],
    })),

  http.get(`${BASE}/api/v1/budgets`, () =>
    HttpResponse.json({
      success: true,
      budgets: [
        {
          id: 1,
          name: 'Groceries',
          amount: 500.0,
          period: 'monthly',
          start_date: '2026-04-01',
          category_id: 1,
          user_id: 'test@test.com',
          is_active: true,
        },
      ],
    })
  ),

  // The Budgets page's overview and its row chart, as the server sends them for a user with no rows
  // (tests/integration/test_budget_overview_month.py, test_budget_month_compare.py). Tests override with figures.
  http.get(`${BASE}/api/v1/budgets/overview`, () =>
    HttpResponse.json({
      success: true,
      total_budget: 0, total_spent: 0, total_remaining: 0, percentage_used: 0, budget_count: 0, budgets: [],
      groups: [['fixed', 'Fixed'], ['flexible', 'Flexible'], ['non_monthly', 'Non-Monthly']].map(([t, label]) => ({
        spending_type: t, label, planned: 0, actual: 0, remaining: 0, budgets: [],
        unbudgeted_actual: 0, unbudgeted_categories: [] })),
      unsorted: { count: 0, actual: 0, categories: [], uncategorised_actual: 0, budget_count: 0, budgets: [] },
      totals: { planned: 0, actual: 0, budgeted_actual: 0, unbudgeted_actual: 0, remaining: 0 },
      income: null, left_to_budget: null,
      income_section: { planned: 0, received: 0, budgets: [], still_to_come: 0 },
      pace: { fraction: 0.5, day: 15, days_in_month: 30, as_of: '2026-04-15' },
      days_left: 16, per_day: null, month: '2026-04', is_current_month: true,
    })
  ),
  http.get(`${BASE}/api/v1/budgets/compare`, ({ request }) => {
    const months = Number(new URL(request.url).searchParams.get('months') || 0);
    return HttpResponse.json({
      success: true, month: '2026-04', previous_month: '2026-03', is_current_month: true, day: 15,
      this: 0, last_same_day: 0, last_total: 0, category: null,
      // The last N months, oldest first, ending in April 2026 (the live month, partial).
      ...(months ? { series: { average: 0, months: Array.from({ length: months }, (_, k) => {
        const d = new Date(2026, 3 - (months - 1 - k), 1);
        return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, total: 0, partial: k === months - 1 };
      }) } } : {}),
    });
  }),

  http.post(`${BASE}/api/v1/budgets`, () =>
    HttpResponse.json(
      {
        success: true,
        budget: {
          id: 99,
          name: 'New Budget',
          amount: 200.0,
          period: 'monthly',
          start_date: '2026-04-01',
          user_id: 'test@test.com',
          is_active: true,
        },
        message: 'Budget created successfully',
      },
      { status: 201 }
    )
  ),
];

// ── Categories ────────────────────────────────────────────────────────────────
export const categoryHandlers = [
  http.get(`${BASE}/api/v1/categories`, () =>
    HttpResponse.json({
      success: true,
      categories: [
        { id: 1, name: 'Food & Dining', icon: '🍔', color: '#f59e0b', parent_id: null, user_id: 'test@test.com' },
        { id: 2, name: 'Restaurants', icon: '🍽', color: '#f59e0b', parent_id: 1, user_id: 'test@test.com' },
      ],
    })
  ),
  // Categories: the month so far with nothing in it (the server's shape: src/services/category/summary.py).
  http.get(`${BASE}/api/v1/categories/summary`, () => HttpResponse.json({
    success: true, window: { key: 'month', start: '2026-12-01', end: '2026-12-11' }, currency: 'USD', came_in: null,
    groups: {
      fixed: { amount: 0, share_of_income: null, share_of_spending: null },
      flexible: { amount: 0, share_of_income: null, share_of_spending: null },
      non_monthly: { amount: 0, share_of_income: null, share_of_spending: null },
    },
    not_sorted: { amount: 0, count: 0 }, categories: [],
  })),
  // Recurring: no repeating payments yet, with the page's summary (src/services/recurring/summary.py).
  http.get(`${BASE}/api/v1/recurring`, () => HttpResponse.json({
    success: true, recurring: [],
    summary: { currency: 'USD', going_out_monthly: 0, coming_in_monthly: null, share_percent: null, fixed_share: null,
      counts: { out: 0, in: 0, yearly: 0 }, unconvertible: [], as_of: '2026-12-11' },
  })),
  // Rules: no rules and a quiet month by default (the server's shapes: api/v1/transaction_rules.py).
  http.get(`${BASE}/api/v1/transaction-rules`, () => HttpResponse.json({ rules: [] })),
  http.get(`${BASE}/api/v1/transaction-rules/activity`, () => HttpResponse.json({
    window: { key: 'month', start: '2026-12-01', end: '2026-12-11' }, matched_transactions: 0,
    counts: { working: 0, waiting: 0, paused: 0 }, rules: [],
  })),
];

// ── pointsPal ─────────────────────────────────────────────────────────────────
export const pointspalHandlers = [
  /**
   * A one-member household by default, which is what makes the owner badge, the
   * member filter and the scope tags all hide themselves. Tests that care about a
   * multi-member household override this — see `TransactionsHousehold.test.tsx`.
   *
   * A bare array, matching `api/v1/team.py:185`, which returns the list with no
   * envelope around it.
   */
  // The dashboard's share bar reads this. Without a default handler every
  // Dashboard test logs an unhandled-request error — which is noise that trains
  // people to ignore MSW errors, and ignoring them is exactly how this suite
  // came to be non-hermetic before (#96: unmatched requests escaped to the real
  // network and passed only because something happened to listen on port 3000).
  /**
   * The Categories page's fixed/flexible split reads this.
   *
   * *** A MISSING HANDLER HERE IS NOT A WARNING, IT IS A FAILED RUN. ***
   * `onUnhandledRequest` is `'error'`, so the first version of that fetch
   * produced 19 unhandled rejections across the suite — 875 tests still
   * "passed", which is precisely the false positive the option exists to
   * prevent. The same trap took a page capture down when Review gained its
   * wallet read.
   *
   * Non-zero amounts, and two categories that map to DIFFERENT spending types
   * in the category fixture, so a component reading this renders a real split
   * rather than three zeroes — a fixture that cannot produce the live case is
   * D-165.
   */
  /* *** ADDED WHEN THE GOALS PAGE GREW A CALCULATOR AND SUGGESTIONS. ***
     Both render nothing when they have nothing to say, so the DEFAULT here is
     deliberately "nothing to say": a shared handler that returned suggestions
     would put an advice panel into every Goals test that never asked for one.
     The tests that care override these. */
  http.get(`${BASE}/api/v1/goals/buffer-picture`, () =>
    HttpResponse.json({ success: true, buffer: null })),
  http.get(`${BASE}/api/v1/goals/suggestions`, () =>
    HttpResponse.json({ success: true, suggestions: [] })),
  http.get(`${BASE}/api/v1/goals/debt-plan`, () =>
    HttpResponse.json({ success: true, plan: null })),
  // What you owe on Accounts (core's own `debt_compare.py`): no debts by default, so no orders.
  http.get(`${BASE}/api/v1/goals/debt-compare`, () =>
    HttpResponse.json({ success: true, compare: {
      currency_code: 'USD', monthly_amount: null, basis: null, names: {}, debt_count: 0, compared_ids: [],
      missing_rate_ids: [], orders: null, same_for_you: false, plan_method: null,
    } })),

  http.get(`${BASE}/api/v1/analytics/categories/top`, () => HttpResponse.json({
    success: true,
    categories: [
      { name: 'Housing', amount: 1800, color: '#3b82f6', icon: '' },
      { name: 'Groceries', amount: 283.56, color: '#dc2626', icon: '' },
    ],
  })),

  // The rest of what Analytics loads on arrival, at a brand-new self-host's shapes, so the page leaves its spinner.
  http.get(`${BASE}/api/v1/analytics/cashflow`, () => HttpResponse.json({ success: true, cashflow: [] })),
  http.get(`${BASE}/api/v1/analytics/networth`, () => HttpResponse.json({ success: true, networth: [] })),
  http.get(`${BASE}/api/v1/analytics/health`, () => HttpResponse.json({ success: true, health: {
    totalIncome: 0, totalExpenses: 0, netSavings: 0, savingsRate: 0, debtToIncome: 0, emergencyFundMonths: 0,
    liquidityRatio: 0, investmentReturn: null,
  } })),

  // Analytics' Overview for one window (core UI catch-up Task 10): the real envelope, the bars adding up to went_out.
  http.get(`${BASE}/api/v1/analytics/overview`, ({ request }) => {
    const key = new URL(request.url).searchParams.get('window') || '30d';
    const days = key === '3m' ? 91 : key === 'year' ? 365 : 30;
    return HttpResponse.json({
      success: true,
      window: { key, start: '2026-11-12', end: '2026-12-11', days },
      currency: 'USD',
      came_in: 4200, went_out: 2083.56, kept: 2116.44, kept_percent: 50,
      where_it_went: [
        { name: 'Housing', amount: 1800, share_percent: 86, icon_key: 'house', ids: [1], unsorted: false },
        { name: 'Groceries', amount: 283.56, share_percent: 14, icon_key: 'shopping-basket', ids: [2], unsorted: false },
      ],
      in_and_out: { unit: key === 'year' ? 'month' : 'week', buckets: [
        { start: '2026-11-12', end: '2026-11-16', came_in: 0, went_out: 1800 },
        { start: '2026-11-17', end: '2026-12-11', came_in: 4200, went_out: 283.56 },
      ] },
    });
  }),

  // The Dashboard's four figures. Zeros and no savings rate (nothing came in): a brand-new self-host.
  http.get(`${BASE}/api/v1/analytics/dashboard`, () => HttpResponse.json({ success: true, data: {
    net_worth: 0, current_month_income: 0, current_month_expenses_only: 0, current_month_savings_rate: null,
    total_income: 0, total_expenses: 0, net_cash_flow: 0, savings_rate: 0, total_assets: 0, total_debts: 0,
    investment_total: 0,
  } })),

  http.get(`${BASE}/api/v1/analytics/spending-summary`, ({ request }) => {
    const groupBy = new URL(request.url).searchParams.get('group_by') ?? 'category';
    const groups = groupBy === 'owner'
      ? [{ key: 'u@test.com', label: 'Test', total: 120, count: 2 }]
      : [
          { key: 1, label: 'Food', total: 80, count: 1 },
          { key: 2, label: 'Bills', total: 40, count: 1 },
        ];
    return HttpResponse.json({
      groups,
      total: groups.reduce((sum, g) => sum + g.total, 0),
      count: groups.reduce((sum, g) => sum + g.count, 0),
      start_date: '2026-08-01',
      end_date: '2026-08-31',
      group_by: groupBy,
      success: true,
    });
  }),

  // Settings (core catch-up Task 14): what its tabs ask for, in each endpoint's real envelope, empty.
  http.get(`${BASE}/api/v1/team/invitations`, () => HttpResponse.json([])),
  http.get(`${BASE}/api/v1/users/api-settings`, () => HttpResponse.json({
    simplefinEnabled: true, simplefinGloballyEnabled: true, hasSimplefinConnection: false,
    investmentTrackingEnabled: true, investmentGloballyEnabled: true, fmpApiKey: null,
  })),
  http.get(`${BASE}/api/v1/import-sources`, () => HttpResponse.json({ sources: [] })),
  http.get(`${BASE}/api/v1/access-tokens`, () => HttpResponse.json({ tokens: [] })),
  http.get(`${BASE}/api/v1/agent-actions`, () => HttpResponse.json({ actions: [] })),
  http.get(`${BASE}/api/v1/modules/catalog`, () => HttpResponse.json({
    success: true, modules: [], first_acts: [], first_visit: {},
    data: {
      heading: 'Your money stays in your finPal.',
      lines: ['It is used only to answer your own requests, for your own account.'],
      operator_note: 'finPal is open source and runs on a server somebody chose.',
    },
    orientation: {
      welcome: { heading: '', lines: [] }, mountains: { heading: '', lines: [], examples: [] },
      game: { heading: '', panels: [], promises: [] }, modules: { heading: '', lines: [] },
      base_camp: { heading: '', lines: [] },
    },
  })),

  http.get(`${BASE}/api/v1/team/members`, () =>
    HttpResponse.json([
      { id: 'u@test.com', name: 'Test', email: 'u@test.com', role: 'owner',
        joinedAt: '2026-01-01' },
    ])
  ),

  http.get(`${BASE}/api/v1/pointspal/alerts`, () => HttpResponse.json([])),

  /* pointsPal home, All cards and a card page (2026-12 catch-up): a brand-new self-host with no cards by default, the
     server's own empty answers. A card page answers a just-added card with every figure zero. */
  http.get(`${BASE}/api/v1/pointspal/home`, () => HttpResponse.json({ has_cards: false, value_currency: 'USD' })),
  http.get(`${BASE}/api/v1/pointspal/cards`, () => HttpResponse.json([])),
  http.get(`${BASE}/api/v1/pointspal/cards/:id/page`, ({ params }) => HttpResponse.json({
    card: { id: Number(params.id), card_name: 'New card', issuer: '', program: '', issuer_color: 'default', last_four: '',
      points: 0, est_value_usd: 0, est_value: 0, cash_value: 0, value_currency: 'USD', annual_fee: 0, avg_rate_ytd: 0,
      verified_at: '', stale_status: 'ok', expiry_alert: null, earn_caps: [], submitted_to_community: false,
      community_pr_url: null },
    name: 'New card', value_currency: 'USD', points: 0, cash_value: 0, best_value: 0, rates_known: false, best_for: [],
    use_other: null, earn: [], ways: [{ kind: 'cash', name: null, cpp: 1, value: 0 }], fee: null, recent: null,
    recent_points_est: null, linked: false, rates_status: 'checked', checked_at: null,
  })),
  http.get(`${BASE}/api/v1/pointspal/recommend`, ({ request }) => HttpResponse.json(
    { message: `No cards cover ${new URL(request.url).searchParams.get('category')} yet.` }, { status: 404 })),

  http.get(`${BASE}/api/v1/pointspal/overview`, () =>
    HttpResponse.json({
      total_cards: 0,
      total_programs: 0,
      active_alerts: 0,
    })
  ),
];

// ── Import review banner ──────────────────────────────────────────────────────
// Every test that renders the Dashboard reaches this, because ImportReviewBanner
// asks for it unconditionally. It was unhandled in all ten of them and therefore
// went to the REAL NETWORK under the old `onUnhandledRequest: 'warn'`. None of
// those tests is about the banner, so a default empty page is the right answer
// rather than ten local handlers.
const importHandlers = [
  http.get(`${BASE}/api/v1/import-batches`, () =>
    HttpResponse.json({ success: true, batches: [], total: 0, page: 1, pages: 0 })
  ),
];

// ── Review ───────────────────────────────────────────────────────────────────
// The Sidebar asks for this on every render, so it reaches every test that mounts
// the app shell — none of which is about the review page. An empty list is the
// right default: the badge is then absent, which is what these tests already
// expect to see.
//
// *** IT CARRIES NO `limit`, DELIBERATELY, AND NEITHER DOES THE SERVER. *** A
// mock that invents a field the API does not send is how a client grows a
// dependency on one — and the field in question is the page size, which would
// let a client reconstruct the "3 of 47" denominator this page exists without.
const reviewHandlers = [
  http.get(`${BASE}/api/v1/review`, () =>
    HttpResponse.json({
      total: 0,
      counts: { categories: 0, accounts: 0, uncategorised: 0 },
      sections: {
        categories: { action: 'confirm', rows: [] },
        accounts: { action: 'confirm', rows: [] },
        uncategorised: { action: 'choose', rows: [], income: { count: 0, amount: 0 } },
      },
    })
  ),
];

// ── First-visit cards ─────────────────────────────────────────────────────────
// Accounts and Investments both ask on mount. The default is "both dismissed", so
// every page test renders the page exactly as it did before the cards existed and
// never fetches the catalogue; `FirstVisitCard.test.tsx` covers the card itself.
export const firstVisitHandlers = [
  http.get(`${BASE}/api/v1/modules/first-visit`, () =>
    HttpResponse.json({ dismissed: ['accounts', 'investments'] })
  ),
];

// ── learnpal: the Why card on Budgets, Goals and Accounts asks on every mount; off by default ──
export const learnpalHandlers = [
  http.get('*/api/v1/learnpal/why', () => HttpResponse.json({ enabled: false, cards: [] })),
  // The Dashboard's slot cards and skills card: off by default so Dashboard tests see no extras.
  http.get('*/api/v1/learnpal/this-week', () => HttpResponse.json({ enabled: false, lesson: null })),
  http.get('*/api/v1/learnpal/recall', () => HttpResponse.json({ enabled: false, recall: null })),
  http.get('*/api/v1/learnpal/skills-progress', () => HttpResponse.json({ enabled: false, skills: [] })),
  // Learn home and its topic page: a person with nothing read yet.
  http.get('*/api/v1/learnpal/stats', () => HttpResponse.json({ success: true, stats: {
    lessons: { read: 0, without_body: 0 }, gear: { earned: 0 }, highest: null, recent: [], next: [] } })),
  http.get('*/api/v1/learnpal/lessons', () => HttpResponse.json({ success: true, lessons: [], read: 0, total: 0 })),
  // The Kit page's wallet (and Basecamp's, through CoinAwardContext): a brand-new account, nothing earned or owned.
  http.get('*/api/v1/coins', () => HttpResponse.json({
    earned: 0, balance: 0, acts: [], gear: [], badges: [], unseen: [],
    everest: { altitude_m: 0, summit_m: 8849, at_summit: false },
  })),
];

// ── Investments: holdings with the server's totals and pictures, an empty performance line ──
export const investmentHandlers = [
  http.get(`${BASE}/api/v1/investments/portfolios`, () =>
    HttpResponse.json({ success: true, portfolios: [{ id: 1, name: 'My Portfolio', description: '' }] })),
  http.get(`${BASE}/api/v1/investments/holdings`, () =>
    HttpResponse.json({
      success: true,
      holdings: [{
        id: 1, portfolio_id: 1, symbol: 'VTI', name: 'Total market index', shares: 9, purchase_price: 200,
        current_price: 268, cost_basis: 1800, current_value: 2412, gain_loss: 612, gain_loss_percentage: 34,
        purchase_date: '2026-01-02', notes: '', sector: 'Funds', industry: '', last_update: '2026-11-20T09:30:00',
        currency_code: 'USD',
      }],
      totals: { worth_now: 2412, put_in: 1800, gain: 612, gain_percent: 34, count: 1 },
      breakdown: {
        by_holding: [{ id: 1, symbol: 'VTI', name: 'Total market index', sector: 'Funds', worth: 2412, put_in: 1800,
          gain: 612, gain_percent: 34, since: '2026-01-02', today_change: null, a_year: null, share: 1 }],
        by_sector: [{ sector: 'Funds', worth: 2412, share: 1 }],
        held_since: '2026-01-02', today: null, a_year: null, notes: [],
      },
    })),
  http.get(`${BASE}/api/v1/investments/performance`, () =>
    HttpResponse.json({ success: true, currency: 'USD', period: '6mo', points: [], missing: [] })),
  http.get(`${BASE}/api/v1/investments/history/:symbol`, () =>
    HttpResponse.json({ success: true, history: [] })),
];

// ── Combined ──────────────────────────────────────────────────────────────────
// ── Groups ───────────────────────────────────────────────────────────────────
// A brand-new self-host has no groups: the list is empty and the settlement is
// zeros (never a 404). The settlement handler is listed before any `groups/:id`
// pattern a test adds, so `/groups/settlement` is never read as a group id.
const groupHandlers = [
  http.get(`${BASE}/api/v1/groups/settlement`, () =>
    HttpResponse.json({ you_owe: 0, you_are_owed: 0, owed_by: [], you_owe_to: [], unreadable: [] })
  ),
  http.get(`${BASE}/api/v1/groups`, () => HttpResponse.json({ groups: [] })),
];

export const handlers = [
  ...firstVisitHandlers,
  ...investmentHandlers,
  ...authHandlers,
  ...guideHandlers,
  ...transactionHandlers,
  ...accountHandlers,
  ...budgetHandlers,
  ...categoryHandlers,
  ...pointspalHandlers,
  ...importHandlers,
  ...reviewHandlers,
  ...learnpalHandlers,
  ...groupHandlers,
];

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
      },
      pagination: {
        page,
        per_page: perPage,
        total,
        pages: Math.max(1, Math.ceil(total / perPage)),
        has_next: page * perPage < total,
        has_prev: page > 1,
      },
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

  http.get(`${BASE}/api/v1/team/members`, () =>
    HttpResponse.json([
      { id: 'u@test.com', name: 'Test', email: 'u@test.com', role: 'owner',
        joinedAt: '2026-01-01' },
    ])
  ),

  http.get(`${BASE}/api/v1/pointspal/alerts`, () => HttpResponse.json([])),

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
        uncategorised: { action: 'choose', rows: [] },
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
];

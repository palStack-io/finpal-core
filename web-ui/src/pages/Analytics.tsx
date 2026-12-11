import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Segmented } from '../components/Segmented';
import { Surface } from '../components/common/Surface';
import { Data } from '../components/common/Data';
import { CategoryGlyph } from '../components/CategoryGlyph';
import { Fill, QuietEntrance, Swap, useFirstVisitThisSession } from '../motion';
import { CATEGORY_REST, categoryColor } from '../utils/categoryColors';
import { householdScopeNote } from '../utils/scope';
import { apiErrorMessage } from '../utils/apiError';
import { formatDate } from '../utils/formatDate';
import { categoriesApi } from '../services/api/categories';
import { spendingTypeByName, splitSpendByGroup } from '../utils/spendingGroups';
import analyticsService, { type AnalyticsOverview as Overview, type OverviewWindow } from '../services/analyticsService';
import { flexRowGap8, flexRowGap12, flexColGap12, flexColGap16, flexColGap20, pageContainerStyle } from '../styles/layoutStyles';
import { formatMoney, tabular } from '../styles/money';
import { incomeFlow, type FlowCategory, type FlowNode } from '../utils/incomeFlow';
import IncomeFlowChart from '../components/analytics/IncomeFlowChart';
import { SliceBreakdown } from '../components/analytics/SliceBreakdown';
import { ComparePicker } from '../components/analytics/ComparePicker';
import PeriodCompareChart from '../components/analytics/PeriodCompareChart';
import { comparePeriods } from '../utils/periodComparison';
import { MemberFilter } from '../components/MemberFilter';
import { teamService } from '../services/teamService';
import { TeamMember } from '../types/team';
import {
  Line, PieChart, Pie, Cell, AreaChart, Area, ComposedChart,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import {
  Download,
  ArrowUpRight,
  ArrowDownRight,
  AlertCircle,
  CheckCircle2,
  Activity,
  Target,
  PieChart as PieChartIcon,
  BarChart3,
  Tag,
  GitBranch,
  ArrowLeftRight,
} from 'lucide-react';

// Tab types
type AnalyticsTab = 'overview' | 'cashflow' | 'flow' | 'compare' | 'spending' | 'health';

/** The Analytics windows, resolved on the server for the Overview and by `windowsFor` for the other tabs. */
const WINDOWS: OverviewWindow[] = ['30d', '3m', 'year'];
const WINDOW_LABEL: Record<OverviewWindow, string> = { '30d': 'Last 30 days', '3m': 'Last 3 months', year: 'Last 12 months' };
const WINDOW_SWITCH: Record<OverviewWindow, string> = { '30d': '30 days', '3m': '3 months', year: 'Year' };

/** A bucket's label from the server's ISO start date, read as a calendar day (local noon: no zone can move it). */
const dayOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
};

const metaTextStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '13px' };
const tooltipBoxStyle: React.CSSProperties = { background: 'var(--tooltip-bg)', border: '1px solid var(--tooltip-border)', borderRadius: '8px', padding: '12px' };
const emptyStateStyle: React.CSSProperties = { textAlign: 'center', color: 'var(--text-secondary)', padding: '40px 0' };

const tooltipLabelStyle: React.CSSProperties = { color: 'var(--text-primary)', marginBottom: '4px', fontWeight: '600' };

export const Analytics: React.FC = () => {
  const { user } = useAuthStore();
  const currency = user?.default_currency_code || 'USD';

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [loading, setLoading] = useState(true);
  /* The full-page spinner is for the first load only: a later window or member change keeps the hero, the toolbar and
     the window control (and its keyboard focus) in place while the figures refresh. */
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  /* ONE window for the whole page (core UI catch-up, 2026-12-11): the Overview reads it from the server
     (`GET /analytics/overview?window=`), the other tabs through `windowsFor`, so a tab switch never changes the span. */
  const [windowKey, setWindowKey] = useState<OverviewWindow>('30d');
  const quietEntrance = !useFirstVisitThisSession('analytics');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  /**
   * *** "LAST 30 DAYS", NOT "THIS MONTH", AND THE WINDOW IS WHY. ***
   * `windowsFor` computes a ROLLING window — `now - 30` to `now` — deliberately,
   * because comparing the first four days of a calendar month against a full
   * previous month would understate every figure on the page and that error
   * would look like real news. The label was the only part that had not caught
   * up, and its two siblings were already honest: 'Last 7 days' for 7 days and
   * 'Last 12 months' for 365.
   *
   * Measured on the live demo before changing it: the card read
   * "Spending by Category · This month" over **$3,159.36**, while September's
   * actual spending is **$2,359.72** and August's is $2,892.52 — the window
   * spans mid-August to mid-September and belongs to neither. So the dashboard
   * and this page named one month with two different totals, which is exactly
   * the consequence D-206 had on one screen.
   *
   * The fix is the label, not the window: changing the window would break the
   * like-for-like comparison the note above exists to protect.
   */
  const rangeLabel = WINDOW_LABEL[windowKey];
  /* The window immediately before the selected one, named for what it IS. Not
     "last month" — `windowsFor` is rolling, so the comparison is against the
     equal-length span that ended the day the current one began, and calling
     that "last month" would be a calendar claim the data does not make. */
  const priorLabel = windowKey === '3m' ? 'the 3 months before'
    : windowKey === 'year' ? 'the 12 months before' : 'the 30 days before';

  // Data state
  const [cashFlowMonthly, setCashFlowMonthly] = useState<Array<{
    month: string;
    income: number;
    expenses: number;
    savings: number;
  }>>([]);

  /* What the cash-flow chart ACTUALLY drew, not what was asked for. See the
     note on its card: the endpoint buckets by month, so a 7-day range cannot
     be honestly labelled "Last 7 days" over a bar covering all of September. */
  const cashFlowLabel = cashFlowMonthly.length === 0
    ? rangeLabel
    : cashFlowMonthly.length === 1
      ? `${cashFlowMonthly[0].month}, by month`
      : `${cashFlowMonthly[0].month}–${cashFlowMonthly[cashFlowMonthly.length - 1].month}, by month`;

  /**
   * *** WHAT OF THIS MONTH'S SPENDING WAS ACTUALLY YOURS TO MOVE. ***
   * A donut says where money went and cannot say whether any of it was a
   * choice — 76% of the demo's September was rent, and a page that shows a big
   * housing wedge without saying so invites someone to conclude they overspend
   * on housing when the honest reading is that the ground is expensive. That
   * distinction is the spec's voice rule 11, and the data for it already
   * exists: `Category.spending_type`, the same field the Categories page sets.
   *
   * Null until the categories load, because the sentence is unsayable without
   * them — never a zero, which would read as "nothing was movable".
   */
  const [movable, setMovable] = useState<
    { fixed: number; flexible: number; total: number; unattributable: string[] } | null
  >(null);

  const [categorySpending, setCategorySpending] = useState<Array<{
    name: string;
    value: number;
    percentage: number;
    color: string;
  }>>([]);

  const [incomeSources, setIncomeSources] = useState<Array<{
    name: string;
    value: number;
    color: string;
  }>>([]);

  const [netWorthTrend, setNetWorthTrend] = useState<Array<{
    month: string;
    netWorth: number;
    assets: number;
    liabilities: number;
  }>>([]);

  // Balance-sheet ratios. These are not scoped to the window — they describe a
  // position, not a period — so the Financial Health tab says so rather than
  // borrowing the range label.
  const [health, setHealth] = useState({
    debtToIncome: 0,
    emergencyFundMonths: 0,
    liquidityRatio: 0,
    investmentReturn: null as number | null,
    // *** THE INPUTS THESE RATIOS WERE ACTUALLY COMPUTED FROM, AND THEY ARE HERE
    // BECAUSE THE PAGE USED TO GUARD ON THE WRONG ONES (D-108). *** The cards were
    // gated on `totals.income`/`totals.expenses`, which follow the range selector,
    // while the ratios beside them do not — so picking a range with no income hid a
    // ratio the server had computed from a whole year of it, and told the user to
    // "add income transactions" they already had. Measured on the demo: the server
    // returned debtToIncome 0.05 from totalIncome 9000, and the card said Unknown.
    totalIncome: 0,
    totalExpenses: 0,
  });

  // Totals for the selected range, and for the equal-length range before it.
  // `previous` is what makes a "vs last period" figure possible; the four cards
  // used to display the string literals "+12.5%", "+8.3%", "+15.2%" and "+2.1%"
  // regardless of the data, so a brand-new account with £0 of everything was
  // told its income was up 12.5%.
  const [totals, setTotals] = useState({
    income: 0,
    expenses: 0,
    netSavings: 0,
    savingsRate: 0,
  });
  const [previous, setPrevious] = useState<{
    income: number;
    expenses: number;
    netSavings: number;
    savingsRate: number;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);

  /**
   * **D-56.** Every chart on this page now follows one filter, so the per-chart
   * `household` tags are gone. `null` is the whole household, which is the
   * default the owner specified; `MemberFilter` renders nothing for a solo
   * household, where there is nobody to narrow to.
   */
  /* *** THE FULL LISTS, NOT THE EIGHT THE DONUT DRAWS. ***
     `categorySpending` and `incomeSources` below are `.slice(0, 8)`, which is a
     chart decision and a correct one for a donut. A flow diagram claims
     conservation — the width entering a node is the width leaving it — so
     feeding it a truncated list produces a picture that silently does not add
     up, with no visual symptom. The comment beside `expenseTotal` says exactly
     this about using the slice for a total. `utils/incomeFlow.ts` bundles the
     tail into a node that says how many categories it stands for. */
  /* Which spending slice of the flow diagram is open, if any. Cleared when
     the range changes: the node was built from the old window and its ids
     may not even appear in the new one. */
  const [openSlice, setOpenSlice] = useState<FlowNode | null>(null);
  const [flowIncome, setFlowIncome] = useState<FlowCategory[]>([]);
  const [flowExpenses, setFlowExpenses] = useState<FlowCategory[]>([]);
  /* The PRIOR window's lists, kept whole for the same reason as the current
     ones: `previous` below sums them into four figures, and a comparison needs
     the categories. Same fetch — `loadAnalytics` already pulls both because the
     savings-rate deltas need them. */
  const [priorIncomeRows, setPriorIncomeRows] = useState<FlowCategory[]>([]);
  const [priorExpenseRows, setPriorExpenseRows] = useState<FlowCategory[]>([]);

  /**
   * Two windows the user picked, for Compare.
   *
   * *** THE PRESETS ARE ROLLING AND THESE ARE NOT, WHICH IS THE POINT. ***
   * `windowsFor` answers "the last 30 days against the 30 before"; it cannot
   * answer "March against September", which is the question the owner asked
   * for. `null` means the tab is on its preset pair and every existing figure
   * is untouched.
   */
  const [customCompare, setCustomCompare] =
    useState<{ a: { start: string; end: string }; b: { start: string; end: string } } | null>(null);
  const [customRows, setCustomRows] =
    useState<{ a: FlowCategory[]; b: FlowCategory[] } | null>(null);
  const [customBusy, setCustomBusy] = useState(false);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memberId, setMemberId] = useState<string | null>(null);
  const selectedMember = members.find((m) => m.id === memberId) || null;

  useEffect(() => {
    teamService.getMembers().then(setMembers).catch(() => setMembers([]));
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [windowKey, memberId]);

  /* The Overview's figures, every one from the server for the chosen window: never summed here. */
  useEffect(() => {
    let live = true;
    analyticsService.getOverview(windowKey, memberId)
      .then((d) => { if (live) { setOverview(d); setOverviewError(null); } })
      .catch((err: unknown) => {
        if (live) {
          setOverview(null);
          setOverviewError(apiErrorMessage(err, "We couldn't load these figures just now. Try again in a moment."));
        }
      });
    return () => { live = false; };
  }, [windowKey, memberId]);

  /* *** THE OPEN SLICE BELONGS TO THE WINDOW IT WAS OPENED IN. ***
     Its ids came from the old range's top categories; leaving it open
     across a change would show one window's payees under another
     window's band. */
  useEffect(() => { setOpenSlice(null); }, [windowKey, memberId]);

  /* *** BOTH WINDOWS OR NEITHER. *** A half-applied comparison would draw one
     real period against a stale one and label it as the pair the user chose. */
  useEffect(() => {
    if (!customCompare) { setCustomRows(null); return undefined; }
    let live = true;
    setCustomBusy(true);
    Promise.all([
      analyticsService.getTopSpendingCategories(
        50, customCompare.a.start, customCompare.a.end, 'expense', memberId),
      analyticsService.getTopSpendingCategories(
        50, customCompare.b.start, customCompare.b.end, 'expense', memberId),
    ])
      .then(([a, b]) => { if (live) setCustomRows({ a, b }); })
      .catch(() => { if (live) setCustomRows(null); })
      .finally(() => { if (live) setCustomBusy(false); });
    return () => { live = false; };
  }, [customCompare, memberId]);

  const toISO = (d: Date) => d.toISOString().split('T')[0];

  /**
   * The selected range and the equal-length range immediately before it.
   *
   * Equal-length rather than calendar-aligned: comparing the first four days of
   * this month against a full previous month would understate every figure, and
   * that error would look like real news.
   */
  const windowsFor = (range: OverviewWindow) => {
    const now = new Date();
    const days = range === '3m' ? 91 : range === 'year' ? 365 : 30;

    /* Today included, `days` days long: the server's window for the same key (`overview.py` `resolve`), so the
       Overview and the other tabs count the same days. (It was `now - days`, one day longer than its label.) */
    const currentStart = new Date(now);
    currentStart.setDate(now.getDate() - (days - 1));
    const previousStart = new Date(now);
    previousStart.setDate(now.getDate() - (days * 2 - 1));
    const previousEnd = new Date(currentStart);
    previousEnd.setDate(currentStart.getDate() - 1);

    return {
      months: range === 'year' ? 12 : range === '3m' ? 3 : 2,
      current: { start: toISO(currentStart), end: toISO(now) },
      previous: { start: toISO(previousStart), end: toISO(previousEnd) },
    };
  };

  const sumAmounts = (rows: Array<{ amount?: number }>) =>
    rows.reduce((sum, row) => sum + (row.amount || 0), 0);

  const summarise = (income: number, expenses: number) => ({
    income,
    expenses,
    netSavings: income - expenses,
    savingsRate: income > 0
      ? Math.round(((income - expenses) / income) * 1000) / 10
      : 0,
  });

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError(null);

      const { months, current, previous: prior } = windowsFor(windowKey);

      // Expense and income totals are fetched per window. limit=50 rather than 8
      // because these sums must cover every category, not just the ones large
      // enough to chart.
      const [
        cashflow, healthData, networth,
        currentExpenses, currentIncome, priorExpenses, priorIncome,
      ] = await Promise.all([
        // All seven carry the same `memberId`. They move together or the page
        // describes two different sets of people at once — D-51, which is the
        // reason this filter covers a whole page rather than one chart.
        analyticsService.getCashFlowData(months, memberId),
        analyticsService.getFinancialHealth(memberId),
        analyticsService.getNetWorthTrendData(12, memberId),
        analyticsService.getTopSpendingCategories(50, current.start, current.end, 'expense', memberId),
        analyticsService.getTopSpendingCategories(50, current.start, current.end, 'income', memberId),
        analyticsService.getTopSpendingCategories(50, prior.start, prior.end, 'expense', memberId),
        analyticsService.getTopSpendingCategories(50, prior.start, prior.end, 'income', memberId),
      ]);

      setCashFlowMonthly(cashflow);
      setNetWorthTrend(networth);
      setHealth({
        debtToIncome: healthData.debtToIncome,
        emergencyFundMonths: healthData.emergencyFundMonths,
        liquidityRatio: healthData.liquidityRatio,
        investmentReturn: healthData.investmentReturn,
        totalIncome: healthData.totalIncome,
        totalExpenses: healthData.totalExpenses,
      });

      setTotals(summarise(sumAmounts(currentIncome), sumAmounts(currentExpenses)));
      setPrevious(summarise(sumAmounts(priorIncome), sumAmounts(priorExpenses)));

      const expenseTotal = sumAmounts(currentExpenses);

      // *** OVER THE WHOLE EXPENSE LIST, NOT THE EIGHT THE DONUT DRAWS. ***
      // `slice(0, 8)` below is a chart decision; using it here would leave
      // everything past the eighth category out of a figure presented as the
      // month's total, which is the silent-undercount shape that has bitten
      // this project before.
      try {
        const { categories: table } = await categoriesApi.getAll();
        const byName = spendingTypeByName((table || []).map((c) => ({
          id: c.id, name: c.name, parent_id: c.parent_id ?? null,
          spending_type: (c.spending_type ?? null) as never,
        })));
        const split = splitSpendByGroup(
          currentExpenses.map((cat) => ({ name: cat.name || '', amount: cat.amount || 0 })),
          byName);
        setMovable({
          fixed: split.fixed,
          flexible: split.flexible,
          total: expenseTotal,
          unattributable: split.unattributable,
        });
      } catch {
        // The sentence is an extra. A category-table failure must not take the
        // charts down, and showing zeroes instead would be a claim.
        setMovable(null);
      }

      // Kept whole, beside the sliced copies rather than instead of them: the
      // donut wants eight and the flow wants all of them, and they are the same
      // fetch. `limit=50` above is what makes both possible.
      setFlowIncome(currentIncome);
      setFlowExpenses(currentExpenses);
      setPriorIncomeRows(priorIncome);
      setPriorExpenseRows(priorExpenses);

      setCategorySpending(currentExpenses.slice(0, 8).map((cat, idx) => ({
        name: cat.name || 'Uncategorised',
        value: cat.amount || 0,
        percentage: expenseTotal > 0 ? ((cat.amount || 0) / expenseTotal) * 100 : 0,
        color: categoryColor(idx),
      })));

      // Real categories now. This was a 75/20/5 split of total income across
      // invented "Primary"/"Secondary"/"Other" labels — a fabricated breakdown
      // of someone's actual earnings.
      setIncomeSources(currentIncome.slice(0, 8).map((cat, idx) => ({
        name: cat.name || 'Uncategorised',
        value: cat.amount || 0,
        color: categoryColor(idx),
      })));

      setLoading(false);
      setFirstLoadDone(true);
    } catch (err) {
      // Was console.error only, leaving every metric at its initial 0. A total
      // backend outage rendered as a calm dashboard of zeroes with the health
      // ratios reporting "good" — the most misleading possible failure mode.
      console.error('Failed to load analytics:', err);
      setError("We couldn't load analytics. Try again in a moment.");
      setLoading(false);
      setFirstLoadDone(true);
    }
  };

  /**
   * Percentage change, or undefined when there is no baseline to compare with.
   * Undefined renders nothing at all: a missing comparison is not "+0.0%".
   */
  const pctChange = (current: number, prior: number): number | undefined => {
    if (prior === 0) return undefined;
    return ((current - prior) / Math.abs(prior)) * 100;
  };

  /**
   * Observations that follow from the numbers on screen.
   *
   * Every entry is guarded by the data it describes, so a metric with no inputs
   * produces no claim about itself. An empty list is a valid outcome and the tab
   * says so — better than four sentences that happen to be wrong.
   */
  const insights: Array<{ text: string; type: 'success' | 'warning' }> = [];
  if (totals.income > 0) {
    insights.push(totals.savingsRate >= 20
      ? {
        text: `You saved ${totals.savingsRate.toFixed(1)}% of your income this period, above the commonly recommended 20%.`,
        type: 'success',
      }
      : totals.savingsRate >= 0
        ? {
          text: `You saved ${totals.savingsRate.toFixed(1)}% of your income this period. 20% is a common target.`,
          type: 'warning',
        }
        : {
          text: `You spent ${formatMoney(Math.abs(totals.netSavings), { currency })} more than you earned this period.`,
          type: 'warning',
        });
  }
  if (totals.income > 0 && health.debtToIncome > 0) {
    insights.push(health.debtToIncome < 0.36
      ? {
        text: `Your debt-to-income ratio is ${(health.debtToIncome * 100).toFixed(1)}%, below the 36% guideline.`,
        type: 'success',
      }
      : {
        text: `Your debt-to-income ratio is ${(health.debtToIncome * 100).toFixed(1)}%, above the 36% guideline.`,
        type: 'warning',
      });
  }
  if (totals.expenses > 0) {
    insights.push(health.emergencyFundMonths >= 6
      ? {
        text: `Your liquid assets cover about ${health.emergencyFundMonths} months of expenses.`,
        type: 'success',
      }
      : {
        text: `Your liquid assets cover about ${health.emergencyFundMonths} months of expenses. Six months is a common target.`,
        type: 'warning',
      });
  }
  if (incomeSources.length === 1 && totals.income > 0) {
    insights.push({
      text: `All of your recorded income came from one category (${incomeSources[0].name}).`,
      type: 'warning',
    });
  }

  const handleExport = () => {
    // Exports what is on screen, from data already loaded. There is no export
    // endpoint; this button used to call alert('Export functionality coming
    // soon'), which is also a modal dialog we would rather not open.
    const rows: string[][] = [
      ['finPal analytics export'],
      ['Range', rangeLabel],
      ['Generated', new Date().toISOString()],
      [],
      ['Metric', 'Value'],
      ['Total income', totals.income.toFixed(2)],
      ['Total expenses', totals.expenses.toFixed(2)],
      ['Net savings', totals.netSavings.toFixed(2)],
      ['Savings rate (%)', totals.savingsRate.toFixed(1)],
      [],
      ['Spending by category', 'Amount', 'Share (%)'],
      ...categorySpending.map(c => [c.name, c.value.toFixed(2), c.percentage.toFixed(1)]),
      [],
      ['Income by category', 'Amount'],
      ...incomeSources.map(c => [c.name, c.value.toFixed(2)]),
    ];

    const escape = (cell: string) =>
      /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
    const csv = rows.map(row => row.map(escape).join(',')).join('\n');

    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `finpal-analytics-${toISO(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !firstLoadDone) {
    return (
      <>
        <div style={pageContainerStyle}>
          <div style={{ textAlign: 'center', padding: '40px' }}>
            <div style={{
              width: '48px',
              height: '48px',
              border: '4px solid var(--border-medium)',
              borderTop: '4px solid var(--brand-main-green)',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              margin: '0 auto'
            }} />
            <p style={{ color: 'var(--text-secondary)', marginTop: '16px' }}>Loading analytics...</p>
          </div>
        </div>
      </>
    );
  }

  const code = overview?.currency || currency;
  const money = (n: number) => formatMoney(n, { currency: code });
  const scopeNote = householdScopeNote(members.length, selectedMember ? (selectedMember.name || selectedMember.email) : null);
  const bars = overview?.where_it_went ?? [];
  /* The server sorts biggest first. The line names the biggest only when it IS a category: when unsorted money leads,
     calling the runner-up "the biggest part" would be false. */
  const topBar = bars[0]?.name ? bars[0] : undefined;
  const biggestBar = bars.reduce((mx, b) => Math.max(mx, b.amount), 0);
  const buckets = overview?.in_and_out.buckets ?? [];
  const biggestBucket = buckets.reduce((mx, b) => Math.max(mx, b.came_in, b.went_out), 0);
  const unitWeek = overview?.in_and_out.unit !== 'month';
  const barName = (b: Overview['where_it_went'][number]) => (b.name ? <Data>{b.name}</Data>
    : b.unsorted ? 'Not sorted yet'
      : `Everything else (${b.rest_count ?? 0} ${(b.rest_count ?? 0) === 1 ? 'category' : 'categories'})`);

  const tabs = [
    { id: 'overview' as const, label: 'Overview', icon: <BarChart3 size={18} /> },
    { id: 'cashflow' as const, label: 'Cash Flow', icon: <Activity size={18} /> },
    /* *** "WHERE IT WENT", NOT "SANKEY". *** Owner, 2026-09-16: "can we provide
       an option for sankey? so users can see how their income got dispersed?".
       The chart type is the implementation; the question it answers is the
       label. Nobody opens a money app looking for a Sankey diagram. */
    { id: 'flow' as const, label: 'Where It Went', icon: <GitBranch size={18} /> },
    /* Owner, 2026-09-16: *"can we provide visuals to compare this time vs
       past?"*. Named for the question, like "Where It Went" — "vs Last Period"
       is what it does, "Compare" is what you came to do. */
    { id: 'compare' as const, label: 'Compare', icon: <ArrowLeftRight size={18} /> },
    { id: 'spending' as const, label: 'Spending Analysis', icon: <PieChartIcon size={18} /> },
    { id: 'health' as const, label: 'Financial Health', icon: <Target size={18} /> },
  ];

  return (
    <QuietEntrance.Provider value={quietEntrance}>
      <div style={pageContainerStyle}>
        <div className="page-container">
        {/* THE PAGE HERO (core UI catch-up 2026-12-11, the shape hosted finPal's Wave 2 Analytics had): ONE named window
            and its answer, what went out against what came in and the biggest category's share of it. Every figure is
            the server's (`GET /analytics/overview`). It cross-fades to a new window's figures (no count-up, house rule). */}
        <PageHero
          data-testid="analytics-hero"
          ridge="analytics"
          title="Analytics"
          pill={rangeLabel}
          answer={overview ? (
            <Swap key={`${windowKey}-${memberId ?? 'all'}`}>
              <div className="fp-hero-big">
                <span className="fp-hero-big__figure" data-testid="analytics-went-out">{money(overview.went_out)}</span>
                <span className="fp-hero-big__label">{overview.came_in == null
                  ? 'went out. Nothing was recorded as coming in.'
                  : `went out, against ${money(overview.came_in)} that came in`}</span>
              </div>
              {topBar && topBar.share_percent != null && (
                <p className="fp-hero-line" data-testid="analytics-top">
                  <Data>{topBar.name}</Data> is the biggest part: {topBar.share_percent}% of it.
                </p>
              )}
            </Swap>
          ) : undefined}
        />

        {/* Whose money, the window, the member filter and Export: one row under the hero. The window narrows every
            tab; the filter narrows every figure (D-56). */}
        <PageToolbar guide="analytics" scope={scopeNote} data-testid="analytics-toolbar">
          <Segmented label="Window" testId="analytics-window" value={windowKey}
            options={WINDOWS.map((key) => ({ value: key, label: WINDOW_SWITCH[key] }))}
            onChange={(v) => { if (v) setWindowKey(v); }} />
          <MemberFilter members={members} value={memberId} onChange={setMemberId} />
          <button type="button" className="fk-btn fk-btn-secondary" onClick={handleExport}>
            <Download size={16} aria-hidden="true" />
            Export
          </button>
        </PageToolbar>

        {/* A failed load used to be console.error only, leaving every figure at
            its initial 0 while the health ratios reported "good" — an outage that
            looked like a clean bill of health. */}
        {error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '14px 16px',
              marginBottom: '24px',
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '8px',
            }}
          >
            <AlertCircle size={20} color="#ef4444" />
            <span style={{ color: 'var(--text-primary)', fontSize: '14px', flex: 1 }}>
              {error}
            </span>
            <button
              onClick={loadAnalytics}
              style={{
                padding: '6px 14px',
                background: 'transparent',
                border: '1px solid var(--border-medium)',
                borderRadius: '6px',
                color: 'var(--text-primary)',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        )}

        {/* The page's views. Buttons, not links: they share one window and one filter, so they stay on one route. */}
        <div className="fp-page-tabs" role="group" aria-label="Analytics views">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              className={activeTab === tab.id ? 'fp-page-tabs__tab is-active' : 'fp-page-tabs__tab'}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Overview Tab: hosted finPal's Wave 2 Analytics (Harun's mockup W2-Analytics, 2026-11-20), every figure from
            `GET /analytics/overview` for the chosen window: Where it went (bars labelled directly, no legend), In and
            out per week (per month for a year), and Kept. */}
        {activeTab === 'overview' && (
          <div data-testid="analytics-overview">
            {overviewError && <div role="alert" className="fp-inline-error">{overviewError}</div>}
            {overview && (
              <div className="fp-an-grid">
                <Surface title={`Where it went, ${rangeLabel.toLowerCase()}`} titleId="an-where" data-testid="analytics-where">
                  {bars.length === 0 ? (
                    <p className="fp-empty-line">Nothing went out in this window.</p>
                  ) : (
                    <ul className="fp-an-bars">
                      {bars.map((b, i) => (
                        <li key={`${b.name ?? 'rest'}-${i}`} className="fp-an-bar" data-testid="analytics-bar">
                          <span className="fp-an-bar__icon" aria-hidden="true">
                            {b.icon_key ? <CategoryGlyph icon={null} iconKey={b.icon_key} size={17} /> : <Tag size={17} strokeWidth={1.75} />}
                          </span>
                          <span className="fp-an-bar__name">{barName(b)}</span>
                          <span className="fp-an-bar__amount">{money(b.amount)}</span>
                          {/* One hue per category, by position; "not sorted yet" and "everything else" are not
                              categories and wear the neutral. */}
                          <Fill value={biggestBar ? b.amount / biggestBar : 0} index={i} className="fp-an-bar__fill"
                            trackClassName="fp-an-bar__track"
                            fillStyle={{ background: b.name ? categoryColor(i) : CATEGORY_REST }}
                            label={`${b.share_percent ?? 0}% of what went out`} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Surface>

                <div className="fp-an-side">
                  <Surface title={unitWeek ? 'In and out, by week' : 'In and out, by month'}
                    titleId="an-inout" data-testid="analytics-inout">
                    <ul className="fp-an-weeks">
                      {buckets.map((b, i) => (
                        <li key={b.start} className="fp-an-week">
                          <span className="fp-an-week__label">{unitWeek
                            ? formatDate(dayOf(b.start), { month: 'short', day: 'numeric' })
                            : formatDate(dayOf(b.start), { month: 'short' })}</span>
                          <span className="fp-an-week__bars">
                            <Fill value={biggestBucket ? b.came_in / biggestBucket : 0} index={i} className="fp-an-week__in"
                              trackClassName="fp-an-week__track" label={`Came in ${money(b.came_in)}`} />
                            <Fill value={biggestBucket ? b.went_out / biggestBucket : 0} index={i} className="fp-an-week__out"
                              trackClassName="fp-an-week__track" label={`Went out ${money(b.went_out)}`} />
                          </span>
                          <span className="fp-an-week__figs">
                            <span className="is-in">{money(b.came_in)}</span>
                            <span>{money(b.went_out)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="fp-an-key">Green: came in. Orange: went out.</p>
                  </Surface>

                  <Surface title="Kept" titleId="an-kept" data-testid="analytics-kept">
                    {overview.kept_percent == null ? (
                      <p className="fp-an-kept__line">Nothing was recorded as coming in, so there is no share to show.</p>
                    ) : (
                      <>
                        <p className="fp-an-kept__figure">{overview.kept_percent < 0 ? '−' : ''}{Math.abs(overview.kept_percent)}%</p>
                        <p className="fp-an-kept__line">{overview.kept_percent < 0
                          ? `More went out than came in, ${rangeLabel.toLowerCase()}. That happens; the next month starts clean.`
                          : `of what came in, ${rangeLabel.toLowerCase()}: ${money(overview.kept ?? 0)}`}</p>
                      </>
                    )}
                  </Surface>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Cash Flow Tab */}
        {activeTab === 'cashflow' && (
          <div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '24px',
              marginBottom: '32px'
            }}>
              {/* "Monthly" was wrong whenever the range was a week or a year, so each card names the
                  window it covers (UI audit 2026-11-20, P1-5). */}
              <MetricCard
                title="Inflow"
                period={rangeLabel}
                value={formatMoney(totals.income, { currency })}
                change={previous && pctChange(totals.income, previous.income)}
                icon={<ArrowUpRight size={24} />}
                color="#10b981"
              />
              <MetricCard
                title="Outflow"
                period={rangeLabel}
                value={formatMoney(totals.expenses, { currency })}
                change={previous && pctChange(totals.expenses, previous.expenses)}
                higherIsBetter={false}
                icon={<ArrowDownRight size={24} />}
                color="#ef4444"
              />
              <MetricCard
                title="Net Cash Flow"
                period={rangeLabel}
                value={formatMoney(totals.netSavings, { currency })}
                change={previous && pctChange(totals.netSavings, previous.netSavings)}
                icon={<Activity size={24} />}
                color="#3b82f6"
              />
            </div>

            {/* *** THIS CARD SAID "Last 7 days" AND DREW THE WHOLE OF
                SEPTEMBER. *** `/analytics/cashflow` returns MONTH buckets, and
                the client asks for `months` = 1 for a week, 2 for a month, 12
                for a year — so a 7-day selection renders one bucket labelled
                "Sep". The figures were right and the caption was not, which is
                D-102's shape: a caption that disagrees with its own chart.

                Fixed the way the Net Worth card beside it already does it —
                the subtitle describes WHAT WAS DRAWN, derived from the buckets
                that came back, rather than repeating the range selector. The
                range still drives how many months are fetched; it just no
                longer claims a granularity the endpoint does not have. */}
            <ChartCard title="Cash Flow Trend" subtitle={cashFlowLabel}>
              {cashFlowMonthly.length === 0 ? (
                <div style={{ ...emptyStateStyle, padding: '140px 0' }}>
                  <p style={{ margin: 0, fontWeight: 500, color: 'var(--text-primary)' }}>
                    No cash flow to show
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: '14px' }}>
                    Add a transaction or import a CSV to see income, expenses and savings over time.
                  </p>
                </div>
              ) : (
              <ResponsiveContainer width="100%" height={400}>
                <AreaChart data={cashFlowMonthly}>
                  <defs>
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorExpenses" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorSavings" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light)" />
                  <XAxis dataKey="month" stroke="var(--text-secondary)" />
                  <YAxis stroke="var(--text-secondary)" />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--tooltip-bg)',
                      border: '1px solid var(--tooltip-border)',
                      borderRadius: '8px'
                    }}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="income" stroke="#10b981" fillOpacity={1} fill="url(#colorIncome)" name="Income" />
                  <Area type="monotone" dataKey="expenses" stroke="#ef4444" fillOpacity={1} fill="url(#colorExpenses)" name="Expenses" />
                  <Area type="monotone" dataKey="savings" stroke="#3b82f6" fillOpacity={1} fill="url(#colorSavings)" name="Savings" />
                </AreaChart>
              </ResponsiveContainer>
              )}
            </ChartCard>
          </div>
        )}

        {/* *** WHERE IT WENT — THE FLOW TAB. ***
            Owner, 2026-09-16: *"can we provide an option for sankey? so users
            can see how their income got dispersed?"*.

            *** IT ADDS NO REQUEST. *** `loadAnalytics` already fetches income
            and expenses by category at `limit=50` with the member filter
            applied, because the savings-rate figures need every category rather
            than the eight the donut draws. So this tab is a second reading of
            data the page has, which also means it cannot disagree with the
            Overview tab's totals — they are the same two arrays.

            *** AND IT SAYS WHY IT IS EMPTY RATHER THAN DRAWING AN EMPTY FRAME.
            *** `incomeFlow` returns null when nothing came in and nothing went
            out; a Sankey outline with no bands is decoration standing in for a
            fact, which is the same call `GoalRange` makes. */}
        {activeTab === 'flow' && (
          <div>
            <ChartCard
              title="Where it went"
              subtitle={rangeLabel}
            >
              {(() => {
                const flow = incomeFlow(flowIncome, flowExpenses);
                if (!flow) {
                  return (
                    <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      No income and no spending recorded in this period, so there
                      is no flow to draw.
                    </div>
                  );
                }
                return (
                  <>
                    <IncomeFlowChart
                      flow={flow}
                      format={(amount) => formatMoney(amount, { currency })}
                      /* *** THE SAME WINDOW THE CHART WAS DRAWN FROM. *** The
                         panel asks the server again, so if it asked over a
                         different range its rows would not sum to the band
                         that was clicked — which is the one promise a
                         drill-down makes. */
                      onOpenSlice={(node) => setOpenSlice(
                        (cur) => (cur?.id === node.id ? null : node))}
                      openSliceId={openSlice?.id ?? null}
                    />
                    {openSlice && (
                      <SliceBreakdown
                        node={openSlice}
                        start={windowsFor(windowKey).current.start}
                        end={windowsFor(windowKey).current.end}
                        format={(amount) => formatMoney(amount, { currency })}
                        onClose={() => setOpenSlice(null)}
                      />
                    )}
                    {/* *** THE SENTENCE UNDERNEATH IS DERIVED FROM THE SAME
                        NUMBERS THE CHART WAS DRAWN FROM, WHICH IS THE WHOLE
                        POINT. *** D-102 is this project's row for a caption
                        telling users their net worth rose 43% while the line
                        fell. There is no second computation here to drift. */}
                    <p style={{
                      margin: '16px 0 0',
                      fontSize: '13.5px',
                      lineHeight: 1.6,
                      color: 'var(--text-secondary)',
                    }}>
                      {flow.net >= 0 ? (
                        <>
                          {formatMoney(flow.earned, { currency })} came in and{' '}
                          {formatMoney(flow.spent, { currency })} went out, leaving{' '}
                          <strong style={{ color: 'var(--g-ink)' }}>
                            {formatMoney(flow.net, { currency })}
                          </strong>{' '}
                          unspent.
                        </>
                      ) : (
                        <>
                          {formatMoney(flow.spent, { currency })} went out against{' '}
                          {formatMoney(flow.earned, { currency })} in, so{' '}
                          <strong style={{ color: 'var(--re-ink)' }}>
                            {formatMoney(-flow.net, { currency })}
                          </strong>{' '}
                          of it did not come from this period's income — it came
                          from savings, a credit card or an overdraft. finPal
                          cannot tell which from these transactions alone, so it
                          says what it knows.
                        </>
                      )}
                    </p>
                  </>
                );
              })()}
            </ChartCard>
          </div>
        )}

        {/* *** COMPARE — THIS PERIOD AGAINST THE ONE BEFORE IT. ***
            Owner, 2026-09-16: *"can we provide visuals to compare this time vs
            past? like this week vs previous, this month vs last, year."*

            *** IT ADDS NO REQUEST, AND IT CANNOT DISAGREE WITH THE CARDS. ***
            `loadAnalytics` already fetches the current AND prior category
            lists at `limit=50`, because the "% vs last period" figures on the
            Overview cards need both. So this is a third reading of data the
            page has — the same trick the flow tab uses — which also means the
            headline here and the deltas up there are the same two arrays.

            *** THE WINDOWS ARE ROLLING, AND THE LABELS SAY SO RATHER THAN
            IMPLYING CALENDAR PERIODS. *** `windowsFor` is `now - 30 → now`
            against the 30 days before that, deliberately (see its own note:
            comparing a part-month against a full previous month understates
            every figure and the error looks like real news). "This month vs
            last month" in the calendar sense is a different question and would
            change every figure on the page, so the labels below say "the 30
            days before" and not "last month". */}
        {activeTab === 'compare' && (
          <div style={flexColGap20}>
            <ChartCard
              title="Spending, this period against the last"
              /* *** THE SUBTITLE NAMES THE WINDOWS ACTUALLY DRAWN. *** Leaving
                 the rolling labels up while custom dates are applied would put
                 "Last 30 days vs the 30 days before" over March against
                 September — a caption describing a different chart. */
              subtitle={customCompare && customRows
                ? `${customCompare.a.start} → ${customCompare.a.end}`
                  + ` vs ${customCompare.b.start} → ${customCompare.b.end}`
                : `${rangeLabel} vs ${priorLabel}`}
            >
              <ComparePicker
                busy={customBusy}
                active={customCompare !== null}
                onApply={(a, b) => setCustomCompare({ a, b })}
                onReset={() => setCustomCompare(null)}
              />
              {(() => {
                /* Period A is the one on the left, as it is in the form. */
                const cmp = customCompare && customRows
                  ? comparePeriods(customRows.a, customRows.b)
                  : comparePeriods(flowExpenses, priorExpenseRows);
                if (!cmp) {
                  return (
                    <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      No spending in either period, so there is nothing to
                      compare.
                    </div>
                  );
                }
                return (
                  <>
                    {/* The headline, from EVERY category rather than the rows
                        drawn — a truncated chart must not truncate the total. */}
                    <p style={{
                      margin: '0 0 18px', fontSize: '14px', lineHeight: 1.6,
                      color: 'var(--text-secondary)',
                    }}>
                      {formatMoney(cmp.nowTotal, { currency })} against{' '}
                      {formatMoney(cmp.beforeTotal, { currency })} —{' '}
                      <strong style={{
                        color: cmp.delta > 0 ? 'var(--re-ink)' : 'var(--g-ink)',
                      }}>
                        {cmp.delta === 0
                          ? 'exactly level'
                          : `${cmp.delta > 0 ? 'up' : 'down'} ${formatMoney(Math.abs(cmp.delta), { currency })}`}
                        {/* No percentage from a zero baseline. A first period
                            with nothing in it is not an infinite rise. */}
                        {cmp.deltaPct !== null && cmp.delta !== 0
                          && ` (${Math.abs(cmp.deltaPct).toFixed(0)}%)`}
                      </strong>
                      {cmp.deltaPct === null && cmp.beforeTotal === 0
                        && ' — there was no spending in the earlier period to compare against'}
                    </p>
                    <PeriodCompareChart
                      comparison={cmp}
                      format={(a) => formatMoney(a, { currency })}
                      nowLabel={rangeLabel}
                      beforeLabel={priorLabel}
                      /* Spending: up is unwelcome. */
                      upIsGood={false}
                    />
                  </>
                );
              })()}
            </ChartCard>

            <ChartCard
              title="Income, this period against the last"
              subtitle={`${rangeLabel} vs ${priorLabel}`}
            >
              {(() => {
                const cmp = comparePeriods(flowIncome, priorIncomeRows);
                if (!cmp) {
                  return (
                    <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      No income in either period, so there is nothing to compare.
                    </div>
                  );
                }
                return (
                  <PeriodCompareChart
                    comparison={cmp}
                    format={(a) => formatMoney(a, { currency })}
                    nowLabel={rangeLabel}
                    beforeLabel={priorLabel}
                    /* Income: up is the welcome direction, which is the
                       opposite of the card above — and the reason this prop
                       is required rather than defaulted. */
                    upIsGood
                  />
                );
              })()}
            </ChartCard>
          </div>
        )}

        {/* Spending Analysis Tab */}
        {activeTab === 'spending' && (
          <div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '24px',
              marginBottom: '32px'
            }}>
              <ChartCard title="Spending Distribution" subtitle="By category">
                {categorySpending.length > 0 ? (
                  <>
                    <ResponsiveContainer width="100%" height={250}>
                      <PieChart>
                        <Pie
                          data={categorySpending}
                          cx="50%"
                          cy="50%"
                          innerRadius={70}
                          outerRadius={100}
                          paddingAngle={2}
                          dataKey="value"
                        >
                          {categorySpending.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          content={({ active, payload }) => {
                            if (active && payload && payload.length) {
                              return (
                                <div style={tooltipBoxStyle}>
                                  <p style={tooltipLabelStyle}>{payload[0].name}</p>
                                  <p style={{ color: payload[0].payload.color, margin: 0 }}>
                                    {formatMoney(payload[0].value as number, { currency })} ({payload[0].payload.percentage.toFixed(1)}%)
                                  </p>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{ marginTop: '16px', display: 'grid', gridTemplateColumns: '1fr', gap: '8px' }}>
                      {categorySpending.map((cat, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'space-between' }}>
                          <div style={flexRowGap8}>
                            <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: cat.color }}></div>
                            <span style={metaTextStyle}>{cat.name || 'Unknown'}</span>
                          </div>
                          <div style={flexRowGap12}>
                            <span style={{ color: 'var(--text-primary)', fontSize: '13px' }}>{formatMoney(cat.value as number, { currency })}</span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '13px', minWidth: '50px', textAlign: 'right' }}>{cat.percentage.toFixed(1)}%</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* *** THE ONE SENTENCE A DONUT CANNOT SAY. ***
                        A big housing wedge invites the reading "I overspend on
                        housing". The honest reading is usually the opposite —
                        the ground is expensive, and rent was never the part
                        that could have gone differently. `spending_type` is
                        what lets the page tell those apart, and it is the same
                        field the Categories page sets, so sorting categories
                        changes this sentence. That is voice rule 11 made
                        structural rather than written as a paragraph.

                        Shown only when finPal can actually attribute the
                        month: `movable` is null until the category table
                        arrives, and a zero here would read as "nothing was
                        yours to move". */}
                    {movable && movable.total > 0 && movable.fixed > 0 && (
                      <p style={{
                        marginTop: '18px', paddingTop: '16px',
                        borderTop: '1px solid var(--border-light)',
                        fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.6,
                      }}>
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {(movable.fixed / movable.total * 100).toFixed(1)}% of what went out
                          arrives whatever you do
                        </strong>
                        {' '}— so it is not the part you could have spent differently. What was
                        actually yours to move was{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {formatMoney(movable.flexible)}
                        </strong>.
                        {movable.unattributable.length > 0 && (
                          <>
                            {' '}Left out of that split, because more than one category shares
                            the name and they are sorted differently:{' '}
                            {movable.unattributable.join(', ')}.
                          </>
                        )}
                      </p>
                    )}
                  </>
                ) : (
                  <div style={emptyStateStyle}>No spending data</div>
                )}
              </ChartCard>

              <ChartCard title="Income Sources" subtitle="By category">
                {incomeSources.length === 0 ? (
                  <div style={{ ...emptyStateStyle, padding: '120px 0' }}>
                    <p style={{ margin: 0, fontWeight: 500, color: 'var(--text-primary)' }}>
                      No income recorded
                    </p>
                    <p style={{ margin: '6px 0 0', fontSize: '14px' }}>
                      Add a transaction marked as income to see where your money comes from.
                    </p>
                  </div>
                ) : (
                <ResponsiveContainer width="100%" height={350}>
                  <PieChart>
                    <Pie
                      data={incomeSources}
                      cx="50%"
                      cy="50%"
                      labelLine={true}
                      label={({ name, value }) => `${name}: ${formatMoney(value as number, { currency, round: true })}`}
                      outerRadius={120}
                      dataKey="value"
                    >
                      {incomeSources.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number, name: string) => [formatMoney(value, { currency }), name]}
                      contentStyle={{
                        background: 'var(--tooltip-bg)',
                        border: '1px solid var(--tooltip-border)',
                        borderRadius: '8px'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                )}
              </ChartCard>
            </div>

            {/* Category Details */}
            <div style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '12px',
              padding: '24px'
            }}>
              <h2 style={{ fontSize: '20px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '24px' }}>
                Category Breakdown
              </h2>
              <div style={flexColGap16}>
                {categorySpending.map((category, index) => (
                  <div key={index} style={{ paddingBottom: '16px', borderBottom: '1px solid var(--border-light)' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '8px'
                    }}>
                      <div style={flexRowGap12}>
                        <div style={{
                          width: '12px',
                          height: '12px',
                          borderRadius: '50%',
                          background: category.color
                        }} />
                        <span style={{ color: 'var(--text-primary)', fontWeight: '500' }}>{category.name || 'Unknown Category'}</span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ color: 'var(--text-primary)', fontWeight: '600', fontSize: '16px' }}>
                          {formatMoney(category.value as number, { currency })}
                        </p>
                        <p style={metaTextStyle}>{category.percentage.toFixed(1)}%</p>
                      </div>
                    </div>
                    <div style={{
                      height: '8px',
                      background: 'var(--progress-track)',
                      borderRadius: '4px',
                      overflow: 'hidden'
                    }}>
                      <div style={{
                        height: '100%',
                        background: category.color,
                        width: `${category.percentage}%`,
                        transition: 'width 0.3s'
                      }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Financial Health Tab */}
        {activeTab === 'health' && (
          <div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: '24px',
              marginBottom: '32px'
            }}>
              {/* Each card reports "unknown" rather than a colour when its input
                  is missing. Previously a ratio that collapsed to 0 for lack of
                  income rendered as a green "good" — an account with debt and no
                  recorded income was congratulated on its debt-to-income.

                  *** AND EACH GUARD MUST READ THE INPUT ITS OWN METRIC WAS COMPUTED
                  FROM — D-108, D-19's shape. *** These read `health.totalIncome` and
                  `health.totalExpenses`, which arrive in the same payload as the
                  ratios. They used to read `totals.*`, which follow the range
                  selector while these ratios deliberately do not (see the comment on
                  the `health` state), so the default "This month" range hid a real
                  ratio behind "Add income transactions to calculate this". */}
              <HealthMetricCard
                title="Debt-to-Income Ratio"
                value={health.totalIncome > 0
                  ? `${(health.debtToIncome * 100).toFixed(1)}%`
                  : null}
                status={health.debtToIncome < 0.36 ? 'good' : health.debtToIncome < 0.5 ? 'warning' : 'danger'}
                description="Share of income going to debt payments"
                unknownReason="Add income transactions to calculate this"
              />
              <HealthMetricCard
                title="Emergency Fund"
                value={health.totalExpenses > 0
                  ? `${health.emergencyFundMonths} months`
                  : null}
                status={health.emergencyFundMonths >= 6 ? 'good' : health.emergencyFundMonths >= 3 ? 'warning' : 'danger'}
                description="Months of expenses your liquid assets cover"
                unknownReason="Add expenses to calculate this"
              />
              <HealthMetricCard
                title="Liquidity Ratio"
                value={health.liquidityRatio.toFixed(1)}
                status={health.liquidityRatio >= 2 ? 'good' : health.liquidityRatio >= 1 ? 'warning' : 'danger'}
                description="Ability to cover short-term debts"
              />
              <HealthMetricCard
                title="Investment Return"
                value={health.investmentReturn === null
                  ? null
                  : `${health.investmentReturn.toFixed(1)}%`}
                status={(health.investmentReturn ?? 0) >= 7 ? 'good' : (health.investmentReturn ?? 0) >= 4 ? 'warning' : 'danger'}
                description="Weighted return across your holdings"
                unknownReason="Add holdings with prices to calculate this"
              />
            </div>

            {/* Net Worth Trend. ComposedChart, not AreaChart: this mixes an Area
                with two Lines, and ComposedChart is the container that supports
                that combination. The subtitle reports how many months of data
                actually came back rather than promising 12. */}
            <ChartCard
              title="Net Worth Trend"
              subtitle={netWorthTrend.length > 0
                ? `${netWorthTrend.length} ${netWorthTrend.length === 1 ? 'month' : 'months'} of history`
                : undefined}
            >
              {netWorthTrend.length === 0 ? (
                <div style={emptyStateStyle}>
                  <p style={{ margin: 0, fontWeight: 500, color: 'var(--text-primary)' }}>

                    No history yet. Your net worth snapshots will appear here over time.
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: '14px' }}>
                    Add accounts with balances to start tracking assets and liabilities over time.
                  </p>
                </div>
              ) : (
              <ResponsiveContainer width="100%" height={400}>
                <ComposedChart data={netWorthTrend}>
                  <defs>
                    <linearGradient id="colorNetWorth" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--brand-main-green)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--brand-main-green)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light)" />
                  <XAxis dataKey="month" stroke="var(--text-secondary)" />
                  <YAxis stroke="var(--text-secondary)" />
                  <Tooltip
                    formatter={(value: number, name: string) => [formatMoney(value, { currency }), name]}
                    contentStyle={{
                      background: 'var(--tooltip-bg)',
                      border: '1px solid var(--tooltip-border)',
                      borderRadius: '8px'
                    }}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="netWorth" stroke="var(--brand-main-green)" fillOpacity={1} fill="url(#colorNetWorth)" name="Net Worth" />
                  <Line type="monotone" dataKey="assets" stroke="#10b981" name="Assets" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="liabilities" stroke="#ef4444" name="Liabilities" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
              )}
            </ChartCard>

            {/* Financial Insights */}
            <div style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '12px',
              padding: '24px',
              marginTop: '24px'
            }}>
              <h2 style={{ fontSize: '20px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '16px' }}>
                Financial Health Insights
              </h2>
              {/* Derived from the metrics above. These were four fixed strings,
                  so the first one asserted "your savings rate is above the
                  recommended 20% threshold" to every user, including one whose
                  savings rate was 0% and net savings negative. */}
              <div style={flexColGap12}>
                {insights.length === 0 ? (
                  <p style={metaTextStyle}>
                    Add income and expenses to see insights about your finances.
                  </p>
                ) : insights.map((insight, idx) => (
                  <InsightItem
                    key={idx}
                    icon={insight.type === 'success'
                      ? <CheckCircle2 size={20} color="#10b981" />
                      : <AlertCircle size={20} color="#f97316" />}
                    text={insight.text}
                    type={insight.type}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        </div>
      </div>
    </QuietEntrance.Provider>
  );
};

// Reusable Components

/**
 * `change` is a number of percent, not a string, and it is optional.
 *
 * That is deliberate. It used to be a required string and every one of the seven
 * call sites passed a literal — "+12.5%", "+8.3%", "+15.2%", "+2.1%", "+5.2%",
 * "+3.1%", "+8.7%" — so the cards showed movement that had never been computed.
 * A number cannot be hand-written convincingly, and `undefined` (no baseline to
 * compare against) renders no comparison line rather than a fake zero.
 *
 * `higherIsBetter` decides the colour: income rising is good, expenses rising is
 * not, and the old `isPositive` prop conflated "went up" with "good news".
 */
const MetricCard: React.FC<{
  title: string;
  value: string;
  change?: number;
  higherIsBetter?: boolean;
  icon: React.ReactNode;
  color: string;
  /** The window the figure covers ("Last 30 days"). UI audit 2026-11-20, P1-5: "Total Income" with no
      window read as the Dashboard's month-to-date income and disagreed with it. */
  period?: string;
}> = ({ title, value, change, higherIsBetter = true, icon, color, period }) => {
  const rose = change !== undefined && change > 0;
  const good = change === undefined || change === 0
    ? true
    : rose === higherIsBetter;

  return (
  <div style={{
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)',
    borderRadius: '12px',
    padding: '24px',
    position: 'relative',
    overflow: 'hidden',
    transition: 'transform 0.2s, border-color 0.2s',
    cursor: 'pointer',
    boxShadow: 'var(--card-shadow)'
  }}>
    <div style={{ position: 'relative', zIndex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
        <div style={{
          width: '48px',
          height: '48px',
          borderRadius: '50%',
          background: `linear-gradient(135deg, ${color} 0%, color-mix(in srgb, ${color} 86.7%, transparent) 100%)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          // White, not var(--text-primary): the circle behind it is a saturated
          // brand colour, and in the light theme --text-primary is #111827, which
          // rendered these icons near-black on green.
          color: 'white'
        }}>
          {icon}
        </div>
        {change !== undefined && (
          rose
            ? <ArrowUpRight size={20} color={color} />
            : <ArrowDownRight size={20} color={color} />
        )}
      </div>
      <p style={{
        color: 'var(--text-secondary)',
        fontSize: '13px',
        marginBottom: '4px',
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        flexWrap: 'wrap',
      }}>
        {/* The per-chart scope tag is gone with D-56: the page states its scope
            once, beside the filter that sets it, instead of on every card. The
            prop went with it rather than being left accepted-and-ignored — that
            is a dead control (D-46), and this component takes no `scope` now. */}
        {title}
        {period && <span className="fp-meta">{period}</span>}
      </p>
      <p style={{ fontSize: '28px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px', ...tabular }}>
        {value}
      </p>
      {change === undefined ? (
        // No comparable previous period. Saying so beats inventing a number.
        <p className="fp-meta">
          No previous period to compare
        </p>
      ) : (
        <p style={{
          color: good ? 'var(--accent-green)' : 'var(--accent-red)',
          fontSize: '13px',
          ...tabular,
        }}>
          {change > 0 ? '+' : change < 0 ? '−' : ''}
          {Math.abs(change).toFixed(1)}% vs last period
        </p>
      )}
    </div>
  </div>
  );
};

const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => (
  <div style={{
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)',
    borderRadius: '12px',
    padding: '24px',
    boxShadow: 'var(--card-shadow)'
  }}>
    <div style={{ marginBottom: '20px' }}>
      <h2 style={{ fontSize: '20px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' }}>
        {title}
      </h2>
      {subtitle && (
        <p style={metaTextStyle}>{subtitle}</p>
      )}
    </div>
    {children}
  </div>
);

/**
 * A ratio, or an explicit "not enough data".
 *
 * `value === null` means the inputs for this ratio are missing, and the card then
 * shows neutral styling and says what to add. It must not fall back to a status
 * colour: several of these ratios collapse to 0 when a denominator is absent, and
 * 0 sits on the "good" side of every threshold here, so a user with no data was
 * shown a wall of green ticks.
 */
const HealthMetricCard: React.FC<{
  title: string;
  value: string | null;
  status: 'good' | 'warning' | 'danger';
  description: string;
  unknownReason?: string;
}> = ({ title, value, status, description, unknownReason }) => {
  const colors = {
    good: { bg: 'var(--accent-green)', light: 'rgba(16, 185, 129, 0.1)', border: 'rgba(16, 185, 129, 0.3)' },
    warning: { bg: '#f97316', light: 'rgba(249, 115, 22, 0.1)', border: 'rgba(249, 115, 22, 0.3)' },
    danger: { bg: 'var(--accent-red)', light: 'rgba(239, 68, 68, 0.1)', border: 'rgba(239, 68, 68, 0.3)' }
  };
  const unknown = value === null;
  const tone = unknown
    ? { bg: 'var(--text-muted)', light: 'var(--bg-secondary)', border: 'var(--border-light)' }
    : colors[status];

  return (
    <div style={{
      background: tone.light,
      border: `1px solid ${tone.border}`,
      borderRadius: '12px',
      padding: '20px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        {unknown
          ? <AlertCircle size={20} color={tone.bg} />
          : status === 'good'
            ? <CheckCircle2 size={20} color={tone.bg} />
            : <AlertCircle size={20} color={tone.bg} />}
        <h3 style={{ color: 'var(--text-primary)', fontWeight: '600', fontSize: '15px' }}>{title}</h3>
      </div>
      <p style={{
        fontSize: unknown ? '20px' : '32px',
        fontWeight: '700',
        color: tone.bg,
        marginBottom: '4px',
        ...(unknown ? {} : tabular),
      }}>
        {unknown ? 'Not enough data' : value}
      </p>
      <p style={metaTextStyle}>
        {unknown ? (unknownReason || description) : description}
      </p>
    </div>
  );
};

const InsightItem: React.FC<{
  icon: React.ReactNode;
  text: string;
  type: 'success' | 'warning';
}> = ({ icon, text, type }) => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px',
    background: type === 'success' ? 'rgba(16, 185, 129, 0.05)' : 'rgba(249, 115, 22, 0.05)',
    border: `1px solid ${type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(249, 115, 22, 0.2)'}`,
    borderRadius: '8px'
  }}>
    {icon}
    <p style={{ color: 'var(--text-primary)', fontSize: '14px' }}>{text}</p>
  </div>
);

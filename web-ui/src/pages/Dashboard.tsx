import { wholePercent } from '../utils/percent';
import { formatDate } from '../utils/formatDate';
import React, { useState, useEffect } from 'react';
import { analyticsService } from '../services/analyticsService';
import { accountService } from '../services/accountService';
import { useToast } from '../contexts/ToastContext';
import { useAuthStore } from '../store/authStore';
import { formatMoney } from '../styles/money';
import { getBranding } from '../config/branding';
import {
  spendingSummaryApi,
  currentMonthRange,
  type SpendingGroup,
} from '../services/api/spendingSummary';
import { HardMonthCardView } from '../components/onboarding/HardMonthCard';
import { useHardMonth } from '../components/onboarding/useHardMonth';
import { DashboardSlot } from '../components/home/DashboardSlot';
import { RecallCard, useRecall } from '../modules/learnpal/RecallCard';
import { ThisWeekCard, useThisWeek } from '../modules/learnpal/ThisWeekCard';
import { useSkillsProgress } from '../modules/learnpal/SkillsCard';
import { GoalRange } from '../components/dashboard/GoalRange';
import EmptyRange from '../components/dashboard/EmptyRange';
import type { TotalsCell } from '../components/dashboard/TotalsRow';
import { PageHero } from '../components/PageHero';
import { TotalsRow } from '../components/dashboard/TotalsRow';
import { MonthlyBreakdownCard } from '../components/dashboard/MonthlyBreakdownCard';
import { greeting } from '../components/dashboard/greeting';
import { Swap, Rise } from '../motion';
import {
  AccountsCard, GoalsCard, SkillsCompactCard, WhereMonthWentCard, goalLines,
  type AccountLine,
} from '../components/dashboard/DashboardCards';
import { goalService } from '../services/goalService';
import type { Goal } from '../types/goal';
import { MemberFilter } from '../components/MemberFilter';
import { teamService } from '../services/teamService';
import { TeamMember } from '../types/team';
import { ImportReviewBanner } from '../components/dashboard/ImportReviewBanner';
import { pageContainerStyle } from '../styles/layoutStyles';
import { useEverest } from '../contexts/CoinAwardContext';
import { QuietEntrance, useFirstVisitThisSession } from '../motion';
import { PageSkeleton } from '../components/PageSkeleton';
import { PageToolbar } from '../components/PageToolbar';

/**
 * The Dashboard, "Dashboard C" (approved by Harun 2026-11-20: "love the update").
 *
 * *** ONE HERO, THEN TWO ROWS OF CARDS. *** The hero (deep green, an evening sky) holds the greeting, the four key
 * figures in one frosted panel, the one slot (This week, recall and the other one-at-a-time cards) floating
 * top-right over the sky, and Your range along the bottom: Everest at the back with the climber at the person's real
 * altitude (from acts), their goals stepping forward around it. Below: Where the month went and a compact Your
 * skills, then Budgets, Accounts and Goals.
 *
 * *** REMOVED, AND WHERE THEY WENT. *** The page-guide tips card (the "?" stays and opens it on demand); the Cash
 * Flow chart (Analytics has its own Cash Flow tab); the Monthly Expense Breakdown table (Transactions lists every
 * transaction, and "See every transaction" links there). The full skills trail stays on the Learn page.
 *
 * *** THE FIGURES ARE THE SAME ONES. *** Net worth, income, expenses and the savings rate are read from
 * `/analytics/dashboard` exactly as the tiles were (one server definition each since the figures-agree fix, #164),
 * with the same labels; nothing on this page computes a new money figure.
 */
export const Dashboard = () => {
  const { showToast } = useToast();
  const { user } = useAuthStore();
  /* Everest is drawn INSIDE the range, so the page reads it and hands it down. Safe without a provider. */
  const everest = useEverest();
  const branding = getBranding(user?.default_currency_code || 'USD');

  /* The one slot: each card asks first, then only the first with something to say is drawn (DashboardSlot): the hard
     month, then recall, then This week. (Hosted finPal adds its own cards here: goal plans, shared goals, fresh
     starts, check-ins and the week story.) */
  const hardMonth = useHardMonth();
  const recall = useRecall();
  const thisWeek = useThisWeek();
  const { skills } = useSkillsProgress();
  // The full entrance (cards rising, the range drawing) once per browser session; after that a short fade.
  const quietEntrance = !useFirstVisitThisSession('dashboard');

  /* The skeleton shows on the FIRST load only. A reload (the member filter) keeps the last figures on screen and
     cross-fades the answer, so the page does not replay its entrance and focus stays on the filter (review of #168). */
  const [loading, setLoading] = useState(true);
  /* The figures came from the server at least once. Until they do, a failed load shows a retry, never $0.00 figures
     (walk 2026-11-21: zeros printed beside the error read as a real, empty month). */
  const [figuresLoaded, setFiguresLoaded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [netWorth, setNetWorth] = useState(0);
  const [monthlyIncome, setMonthlyIncome] = useState(0);
  const [monthlyExpenses, setMonthlyExpenses] = useState(0);
  /* null IS NOT ZERO: with no income recorded this month there is no rate to state. */
  const [savingsRate, setSavingsRate] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<AccountLine[]>([]);

  /** The household roster: the member filter, and the share bar's person axis. */
  const [members, setMembers] = useState<TeamMember[]>([]);
  useEffect(() => {
    teamService.getMembers().then(setMembers).catch(() => setMembers([]));
  }, []);

  /** D-18 item E: every figure follows one filter; `null` is the whole household. */
  const [memberId, setMemberId] = useState<string | null>(null);
  const selectedMember = members.find((m) => m.id === memberId) || null;

  /** The share bar's two readings; `byPerson` only when there is more than one member. */
  const [byCategory, setByCategory] = useState<SpendingGroup[]>([]);
  const [byPerson, setByPerson] = useState<SpendingGroup[]>([]);

  useEffect(() => {
    const range = currentMonthRange();
    spendingSummaryApi
      // Top categories, the way Budgets counts a row with subcategories (Housing includes Electricity).
      .get({ ...range, group_by: 'top_category' })
      .then((r) => setByCategory(r.groups))
      .catch(() => setByCategory([]));
  }, []);

  useEffect(() => {
    if (members.length <= 1) {
      setByPerson([]);
      return;
    }
    const range = currentMonthRange();
    spendingSummaryApi
      .get({ ...range, group_by: 'owner' })
      .then((r) => setByPerson(r.groups))
      .catch(() => setByPerson([]));
  }, [members.length]);

  useEffect(() => {
    loadDashboardData();
  }, [memberId]);

  const loadDashboardData = async () => {
    try {
      if (!loaded) setLoading(true);

      const [dashboardData, accountsData, goalsData] = await Promise.all([
        // The member filter names the people for the whole page (D-51).
        analyticsService.getDashboardData(memberId),
        accountService.getAccounts(),
        /* The range needs the user's own goals, in the same wave so it does not appear a beat after the totals. */
        goalService.getGoals().catch(() => [] as Goal[])
      ]);

      setGoals(goalsData || []);
      setNetWorth(dashboardData.net_worth || 0);

      // current_month_*, not total_* (year to date): these feed "Monthly Income" and "Monthly Expenses".
      const income = dashboardData.current_month_income || 0;
      const expenses = Math.abs(dashboardData.current_month_expenses_only || 0);
      setMonthlyIncome(income);
      setMonthlyExpenses(expenses);
      /* The server's month rate (no browser maths, review of #168): negative when more went out, null when nothing
         came in. An older backend without it shows no rate rather than one worked out here. */
      setSavingsRate(dashboardData.current_month_savings_rate ?? null);

      setAccounts(
        (accountsData || []).slice(0, 3).map((acc: any) => ({
          id: acc.id,
          name: acc.name,
          balance: acc.balance || 0,
          currency: acc.currency_code || null,
          type: acc.account_type || 'checking',
        }))
      );
      setFiguresLoaded(true);
    } catch (error: any) {
      // First load: the hero says it and offers a retry (a toast too would repeat it over the phone menu).
      if (figuresLoaded) showToast('We couldn\'t load dashboard data. Try again in a moment.', 'error');
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  };

  const currency = user?.default_currency_code || 'USD';
  const formatCurrency = (amount: number) => formatMoney(amount, { currency });

  /* *** EACH FIGURE NAMES ITS WINDOW (UI audit 2026-11-20, P1-5). *** In the hero the date line says "November so
     far" once, so the two month notes are read to a screen reader only (`quietNote`). The savings rate's note stays
     on screen: "no income recorded" and "you spent more than you earned" carry meaning. */
  const monthSoFar = `${formatDate(new Date(), { month: 'long' })} so far`;
  const totalsCells = [
    {
      label: 'Net Worth',
      value: formatCurrency(netWorth), amount: netWorth, format: formatCurrency,
      // Net worth is not a month figure, so it keeps its own visible window note (review of #168).
      note: 'Accounts and investments',
    },
    {
      label: 'Monthly Income',
      value: formatCurrency(monthlyIncome), amount: monthlyIncome, format: formatCurrency,
      note: monthSoFar, quietNote: true,
    },
    {
      label: 'Monthly Expenses',
      // Ink, not clay (voice rule 1, "no red first"): the label says what the figure is.
      value: formatCurrency(monthlyExpenses), amount: monthlyExpenses, format: formatCurrency,
      note: monthSoFar, quietNote: true,
    },
    {
      label: 'Savings Rate',
      value: savingsRate === null ? '—' : wholePercent(savingsRate),
      valueColor: savingsRate === null ? 'var(--text-muted)' : undefined,
      note: savingsRate === null
        ? 'No income recorded this month. Add it when you have it.'
        : savingsRate < 0
          ? 'You spent more than you earned this month'
          : 'Of income, after expenses',
      quietNote: savingsRate !== null && savingsRate >= 0,
    },
  ] satisfies TotalsCell[];

  if (loading) {
    return <PageSkeleton variant="dashboard" label="Loading dashboard..." />;
  }

  const monthName = formatDate(new Date(), { month: 'long' });
  const firstName = (user as { first_name?: string | null } | null)?.first_name
    ?? (user?.name ? String(user.name).split(' ')[0] : null);

  return (
    <QuietEntrance.Provider value={quietEntrance}>
      <div style={pageContainerStyle}>

        {/* THE PAGE HERO (one component on every page, Harun 2026-11-20): the greeting with today's date as the
            context pill, the four figures as the page's one answer, and Your range as the art bottom-right. */}
        <PageHero
          data-testid="dashboard-hero"
          titleId="dashboard-greeting"
          answerAt="foot"
          title={greeting(new Date(), firstName)}
          pill={`${formatDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric' })} · ${monthSoFar}`}
          /* The answer cross-fades to the new figures when the member filter changes (keyed by whose figures they
             are); nothing else on the page replays. */
          answer={<Swap key={memberId ?? 'household'} data-guide="dashboard-totals">
            {figuresLoaded
              ? <TotalsRow cells={totalsCells} variant="hero" />
              : (
                <div role="alert" className="fp-hero-failed" data-testid="dashboard-figures-failed">
                  <span>{'We couldn\'t load dashboard data. Try again in a moment.'}</span>
                  <button type="button" className="fp-hero-failed__retry" onClick={() => { void loadDashboardData(); }}>
                    {'Try again'}
                  </button>
                </div>
              )}
          </Swap>}
          /* Everest is in the range for everyone (owner, 2026-09-17), so a user with no goals still gets a range;
             `EmptyRange` carries the invitation only when there is neither a goal nor a climb. */
          art={<div data-guide="dashboard-range" style={{ height: '100%' }}>
            {(goals.length > 0 || everest) ? (
              <GoalRange goals={goals} currency={currency} everest={everest} />
            ) : (
              <EmptyRange />
            )}
          </div>}
        />

        {/* Whose money: one scope line replaced four per-card owner tags, and the filter beside
            it narrows the whole page. Both, always. The "?" opens the page guide (its card no longer shows unasked). */}
        <PageToolbar
          data-testid="dashboard-toolbar"
          guide="dashboard"
          guideOnDemand
          scope={selectedMember
            ? `${selectedMember.name}'s money`
            : 'Everyone in your household'}
        >
          <MemberFilter
            members={members}
            value={memberId}
            onChange={setMemberId}
            label="Show figures for"
          />
        </PageToolbar>

        {/* The lesson sits directly BELOW the hero, never inside it (brief, "The page hero"). The one slot, unchanged:
            one card at a time (2026-11-19, learn as you use it). After a recall's Done or Not now the slot stays empty
            for the visit, so another card does not jump in under the cursor. */}
        <div className="fp-dash-lesson" data-testid="dashboard-lesson">
          <DashboardSlot entries={[
            { key: 'hard-month', state: hardMonth.state, render: () => <HardMonthCardView hardMonth={hardMonth} /> },
            { key: 'recall', state: recall.state, render: () => <RecallCard recall={recall} /> },
            { key: 'this-week', state: thisWeek.state, render: () => <ThisWeekCard week={thisWeek} /> },
          ]} />
        </div>


        {/* Flags an auto-import whose columns were guessed */}
        <ImportReviewBanner onReverted={loadDashboardData} />

        {/* The cards rise in a short stagger (motion kit Rise; a quiet fade on a repeat visit, at rest when reduced). */}
        <div className={skills ? 'fp-dash-row fp-dash-row--main' : 'fp-dash-row fp-dash-row--main is-single'}>
          {/* The tour's third stop (guides.py `dashboard-spend`) is on this page, where the tour test reads it. */}
          <Rise index={0} data-guide="dashboard-spend"><WhereMonthWentCard
            month={monthName}
            wentOut={monthlyExpenses}
            cameIn={monthlyIncome}
            currency={currency}
            memberCount={members.length}
            byCategory={byCategory}
            byPerson={byPerson}
          /></Rise>
          {skills && <Rise index={1}><SkillsCompactCard skills={skills} thisWeekSkill={thisWeek.lesson?.skill ?? null} /></Rise>}
        </div>

        {/* Accounts and Goals. The Budgets card is gone (Harun 2026-11-21): "Where the month went" already shows the
            month's spending, and Budgets has its own page. */}
        <div className="fp-dash-row fp-dash-row--two">
          <Rise index={2}><AccountsCard accounts={accounts} currency={currency} /></Rise>
          <Rise index={3}><GoalsCard goals={goalLines(goals)} currency={currency} /></Rise>
        </div>

        {/* Monthly expense breakdown, back (Harun 2026-11-21), under the cards: six months, each opening to its split
            and its rows. */}
        <Rise index={4}><MonthlyBreakdownCard currency={currency} /></Rise>

      </div>

    </QuietEntrance.Provider>
  );
};

export default Dashboard;

/**
 * Budgets C (Harun's pick, 2026-11-20): the Budgets page's content for the shared page hero (`components/PageHero.tsx`,
 * Dashboard C #168). This file only fills its slots: title, the month pill, the one answer, and the action (the
 * frosted figures and New budget).
 *
 *   Budgets  [‹ November 2026 ›]                         ┌ Came in │ Not given a job yet ┐
 *   $769.74 left to spend, with 11 days to go            └─────────────────────────────┘
 *   That is about $69.98 a day for the rest of November. [ New budget ]  (?)
 *   [=========plan bar=========|====      ]
 *   $2,630.26 spent of $3,400.00 planned · ...  Day 20 of 30
 *
 * *** EVERY FIGURE IS THE SERVER'S, PRINTED AS SENT. *** The big number is `totals.remaining`; the days and the per-day
 * figure are the overview's `days_left` / `per_day` (one server rule: today counts, the last day is 1; review of
 * #167); the bar and its caption are `budgeted_actual` of `planned`, so bar, caption and big number agree (all
 * spending is still said, D-271). "Came in" is `income` and "Not given a job yet" is `left_to_budget`; null is a dash
 * and a sentence, never a zero. With no plan at all (planned 0) the answer is the first step, and no bar is drawn.
 *
 * *** THE OVERVIEW IS ALWAYS THE SERVER'S CURRENT MONTH. *** Which month that is, and its name, come from `pace.as_of`
 * (the page passes them), never the browser clock. On another month the hero says whose figures these are.
 */
import React from 'react';
import { useGuideStore } from '../../store/guideStore';
import { ChevronLeft, ChevronRight, HelpCircle, Plus } from 'lucide-react';
import { Count, FillBar, Swap } from '../../motion';
import { formatMoney } from '../../styles/money';
import type { BudgetPace, BudgetTotals } from '../../services/budgetService';
import { PageHero } from '../PageHero';
import { MarkFade } from './MarkFade';

export interface BudgetsHeroProps {
  title: string;
  /** The household note, when the page is shared ("Showing the whole household"). */
  scopeNote?: string | null;
  monthLabel: string;
  /** The server's month name for sentences ("November"), from `pace.as_of`. */
  monthName: string;
  isCurrentMonth: boolean;
  totals: BudgetTotals;
  pace: BudgetPace | null;
  /** The server's `days_left` (today included) and `per_day`, printed as sent. */
  daysLeft: number | null;
  perDay: number | null;
  income: number | null;
  leftToBudget: number | null;
  currency: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onNewBudget: () => void;
}

export const BudgetsHero: React.FC<BudgetsHeroProps> = ({
  title, scopeNote, monthLabel, monthName, isCurrentMonth, totals, pace, daysLeft, perDay, income, leftToBudget,
  currency, onPrev, onNext, onToday, onNewBudget,
}) => {
  const money = (n: number) => formatMoney(n, { currency });
  const remaining = totals.remaining;
  const hasPlan = totals.planned > 0;
  const spentShare = hasPlan ? Math.min((totals.budgeted_actual ?? 0) / totals.planned, 1) : 0;
  const showDay = isCurrentMonth && !!pace;
  const lastDay = daysLeft === 1;

  const suffix = remaining < 0
    ? 'past the plan this month'
    : !isCurrentMonth || daysLeft == null
      ? `left to spend in ${monthName}`
      : lastDay
        ? 'left to spend, and today is the last day'
        : (daysLeft === 1 ? `left to spend, with ${daysLeft} day to go` : `left to spend, with ${daysLeft} days to go`);

  let line = '';
  if (!isCurrentMonth) line = hasPlan
    ? `In ${monthName}, ${money(totals.budgeted_actual ?? 0)} went out against the ${money(totals.planned)} plan.`
    : `In ${monthName}, ${money(totals.actual ?? 0)} went out.`;
  else if (remaining <= 0) line = `The plan for ${monthName} is used up. The rows below show where it went.`;
  else if (lastDay) line = `Today is the last day of ${monthName}.`;
  else if (perDay != null) line = `That is about ${money(perDay)} a day for the rest of ${monthName}.`;

  const pill = (
    <span className="fp-bc-pill">
      <span className="fp-bc-month" data-guide="budget-month">
        <button type="button" className="fp-bc-round mk-press" aria-label={'Previous month'} onClick={onPrev}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span className="fp-bc-month-label">{monthLabel}</span>
        <button type="button" className="fp-bc-round mk-press" aria-label={'Next month'} onClick={onNext}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </span>
      {!isCurrentMonth && (
        <button type="button" className="fp-bc-today mk-press" onClick={onToday}>{'Today'}</button>
      )}
    </span>
  );

  const answer = (
    <div data-guide="budget-totals" className="fp-bc-hero-figures">
      {/* The words cross-fade when the month changes (the figure itself is always this month's); never a count-up. */}
      <Swap key={monthLabel} className="fp-bc-answer">
        {hasPlan ? (
          <>
            <p className="fp-bc-big">
              <span className="fp-bc-big-number"><Count value={Math.abs(remaining)} format={money} /></span>
              <span className="fp-bc-big-suffix">{suffix}</span>
            </p>
            {line && <p className="fp-bc-hero-line">{line}</p>}
          </>
        ) : (
          <p className="fp-bc-hero-line">{`No plan for ${monthName} yet. Start with New budget: one category you'd like to keep an eye on.`}</p>
        )}
      </Swap>

      {hasPlan && (
        <div className="fp-bc-plan">
          {/* The day sits on the bar's own row, so the caption under it needs one line less (Spanish at 1280px). */}
          <div className="fp-bc-plan-row">
            <div className="fp-bc-plan-track">
              <FillBar value={spentShare} style={{ background: 'var(--fp-bc-hero-fill)', borderRadius: 7 }} />
              {showDay && <MarkFade className="fp-bc-plan-mark" left={`${Math.min(100, pace!.fraction * 100)}%`} />}
            </div>
            {showDay && (
              <span className="fp-bc-plan-day">{`Day ${pace!.day} of ${pace!.days_in_month}`}</span>
            )}
          </div>
          <p className="fp-bc-plan-caption">
            {`${money(totals.budgeted_actual ?? 0)} spent of ${money(totals.planned)} planned`}
            {(totals.unbudgeted_actual ?? 0) > 0 && (
              <span className="fp-bc-plan-more">
                {' · '}{`${money(totals.unbudgeted_actual)} more went to categories with no budget`}
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  );

  const action = (
    <div className="fp-bc-hero-side">
      <div className="fp-bc-panel">
        <div className="fp-bc-panel-cell">
          <span className="fp-bc-panel-label">{'Came in'}</span>
          <span className="fp-bc-panel-figure">{income === null ? '—' : money(income)}</span>
        </div>
        <div className="fp-bc-panel-cell">
          <span className="fp-bc-panel-label">{'Not given a job yet'}</span>
          <span className="fp-bc-panel-figure">{leftToBudget === null ? '—' : money(leftToBudget)}</span>
        </div>
        {income === null && <p className="fp-bc-panel-note">{'No income recorded this month. Add it when you have it.'}</p>}
      </div>
      <div className="fp-bc-hero-actions">
        <button type="button" className="fp-bc-primary mk-press" onClick={onNewBudget}>
          <Plus size={18} aria-hidden="true" /> {'New budget'}
        </button>
        {/* The page guide's "?" stays in the hero beside the one action (no row of its own). Its tips card pops out
            just under the hero (the page mounts it), like every other page's pop-out. */}
        <button type="button" id="guide-button-budgets" className="fp-bc-round mk-press" aria-label="About this page"
          onClick={() => useGuideStore.getState().reopen('budgets')}>
          <HelpCircle size={20} aria-hidden="true" />
        </button>
      </div>
      {scopeNote && <p className="fp-bc-hero-sub">{scopeNote}</p>}
    </div>
  );

  return (
    <PageHero title={title} titleId="budgets-title" data-testid="budgets-hero" pill={pill} answer={answer} action={action} />
  );
};

export default BudgetsHero;

/**
 * Budgets C: one budget row. Two shapes from one component, so they cannot drift apart:
 *
 *   `flexible`  icon · name and bar (with the pace mark) · "$X of $Y" · status chip · ⋯
 *               (two lines inside a narrow card: CSS container query on `.fp-bc-rows`)
 *   `compact`   name and "$X of $Y" · ⋯, then the bar and its notes (Fixed, Non-monthly, Unsorted, in the narrow column)
 *
 * Every figure is the server's (`spent`, `remaining`, `percentage`, `monthly_set_aside`, `pace`). Over is the server's
 * `remaining < 0` and the bar fills to its `percentage`, both of which include rollover; the plan is printed as the
 * plan, and a carry-over is said beside it ("plus $80.00 carried over"). Over the plan is said in words in rust
 * ("$40.00 over the plan", "Over by $40.00"), never in the red token, and never by colour alone. The bar grows once
 * with the motion kit's FillBar; under reduce motion it is drawn at rest.
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';
import { FillBar, Rise } from '../../motion';
import { MarkFade } from './MarkFade';
import { formatDate } from '../../utils/formatDate';
import { Data } from '../common/Data';
import type { BudgetPace } from '../../services/budgetService';
import type { Transaction } from '../../services/api/transactions';
import { monthAmount, rowStatus, type RowStatus } from './budgetFigures';
import { budgetLineIcon } from './budgetLineIcon';
import { BudgetRowMenu } from './BudgetRowMenu';
import { CategoryMonthsChart } from './CategoryMonthsChart';
import { Link } from 'react-router-dom';

export interface BudgetLineRow {
  id: number;
  amount: number;
  month_amount?: number;
  spent: number;
  remaining: number;
  percentage: number;
  rollover?: boolean;
  rollover_amount?: number;
  period?: string;
  pace_applies?: boolean;
  is_sinking_fund?: boolean;
  monthly_set_aside?: number;
  category_icon?: string;
  /** The budget's category, for its six-month chart. */
  category_id?: number | null;
  transactions?: Transaction[];
}

export interface BudgetLineProps {
  row: BudgetLineRow;
  title: string;
  /** The name used for the category icon (the category's, falling back to the title). */
  iconName?: string;
  variant: 'flexible' | 'compact';
  pace: BudgetPace | null;
  format: (n: number) => string;
  /** The spending group select, rendered inside the ⋯. */
  controls: React.ReactNode;
  expanded: boolean;
  onToggle: () => void;
  /** Called with the row's ⋯ button, so the page can hand focus back to it when the panel or dialog closes. */
  onEdit: (opener: HTMLButtonElement | null) => void;
  onDelete: (opener: HTMLButtonElement | null) => void;
  onTransaction: (tx: Transaction) => void;
  /** "Make a rule for this category" from the row's ⋯ (Harun 2026-11-21). */
  onMakeRule?: () => void;
  /** Index for the staggered bar fill. */
  index?: number;
  /** The budget's own hue for the bar (the page gives each budget a different one); over plan is always rust. */
  color?: string;
}

const chipText = (s: RowStatus, format: (n: number) => string) => {
  switch (s.kind) {
    case 'over': return `Over by ${format(s.amount)}`;
    case 'ahead': return 'Ahead of the month';
    case 'onPace': return 'On pace';
    case 'plenty': return 'Plenty left';
    default: return 'Within the plan';
  }
};

export const BudgetLine: React.FC<BudgetLineProps> = ({
  row, title, iconName, variant, pace, format, controls, expanded, onToggle, onEdit, onDelete, onTransaction, onMakeRule, index = 0, color,
}) => {
  const planned = monthAmount(row);
  // The server's verdict, rollover included (review of #167): never spent against the bare plan.
  const over = row.remaining < 0;
  const status = rowStatus(row, pace);
  const carried = row.rollover && (row.rollover_amount ?? 0) > 0 ? row.rollover_amount! : 0;
  const chipOver = status.kind === 'over';
  const chipAhead = status.kind === 'ahead';
  const fill = Math.min(Math.max(row.percentage, 0), 100) / 100;
  // The mark is read on the Flexible rows only: a fixed cost paid on the 1st is not "ahead" on the 2nd.
  const showMark = variant === 'flexible' && !!pace && row.pace_applies === true;
  const Icon = budgetLineIcon(iconName ?? title, row.category_icon);

  const figure = (
    <span className="fp-bc-figure">
      {format(row.spent)}
      <span className="fp-bc-muted">
        {row.is_sinking_fund
          ? ` of ${format(planned)} for the year`
          : ` of ${format(planned)}`}
      </span>
    </span>
  );
  const carry = carried > 0
    ? <p className="fp-bc-note">{`plus ${format(carried)} carried over`}</p>
    : null;

  const bar = (
    <div className={`fp-bc-track${over ? ' is-over' : ''}`}>
      <FillBar value={fill} index={index} style={{ background: over ? 'var(--fp-bc-rust)' : (color ?? 'var(--fp-bc-fill)'), borderRadius: 4 }} />
      {showMark && (
        <MarkFade
          className="fp-bc-mark"
          title={`Today — day ${pace!.day} of ${pace!.days_in_month}`}
          left={`${Math.min(100, pace!.fraction * 100)}%`}
        />
      )}
    </div>
  );

  const notes = (
    <>
      {carry}
      {pace && row.pace_applies === false && variant === 'flexible' && (
        <p className="fp-bc-note">
          {(row.period || '').toLowerCase() !== 'monthly'
            ? `No pace mark — this is a ${(row.period || 'non-monthly').toLowerCase()} budget`
            : 'No pace mark — not a monthly thing'}
        </p>
      )}
      {row.is_sinking_fund && row.monthly_set_aside != null && (
        <p className="fp-bc-note">
          {`Set aside ${format(row.monthly_set_aside)} a month — that is what this month counts, not the whole bill.`}
        </p>
      )}
    </>
  );

  const name = (
    <h3 className="fp-bc-name">
      {/* The arrow says every row opens, in every column (Harun 2026-11-21: Fixed and Non-monthly read as fixed text). */}
      <button type="button" className="fp-bc-name-btn" aria-expanded={expanded} onClick={onToggle}>
        <ChevronDown size={15} aria-hidden="true" className="fp-bc-chev" />
        <Data>{title}</Data>
      </button>
    </h3>
  );

  const menu = (
    <BudgetRowMenu budgetId={row.id} name={title} controls={controls} onEdit={onEdit} onDelete={onDelete}
      expanded={expanded} onToggleTransactions={onToggle} onMakeRule={onMakeRule} />
  );

  return (
    // Rows rise in a short stagger on first load (kit Rise; the stagger stops at the kit's max). Reduced: at rest.
    <Rise className="fp-bc-row" data-testid={`budget-row-${row.id}`} index={Math.min(index, 5)}>
      {variant === 'flexible' ? (
        <div className="fp-bc-flex">
          <span className="fp-bc-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.75} /></span>
          <div className="fp-bc-flex-main">
            {name}
            {bar}
          </div>
          {/* `display: contents` on a laptop (two grid cells); one wrapping line under the name in a narrow card. */}
          <span className="fp-bc-flex-meta">
            <span className="fp-bc-flex-figure">{figure}</span>
            <span className={chipOver ? 'fp-bc-chip fp-bc-chip--over' : chipAhead ? 'fp-bc-chip fp-bc-chip--ahead' : 'fp-bc-chip'}>{chipText(status, format)}</span>
          </span>
          <span className="fp-bc-flex-menu">{menu}</span>
          <div className="fp-bc-flex-notes">{notes}</div>
        </div>
      ) : (
        <div className="fp-bc-compact">
          <div className="fp-bc-compact-top">
            {name}
            {figure}
            {menu}
          </div>
          {bar}
          {over && (
            <p className="fp-bc-over">{`${format(Math.abs(row.remaining))} over the plan`}</p>
          )}
          {notes}
        </div>
      )}

      {expanded && (
        <div className="fp-bc-tx">
          {/* The last six months of this category, as bars (Harun 2026-11-21), above its transactions. */}
          {row.category_id != null && <CategoryMonthsChart categoryId={row.category_id} plan={Number(row.amount) || 0} format={format} />}
          {row.category_id != null && (
            <Link to={`/transactions?category=${row.category_id}`} className="fp-bc-all-tx">{'See all its transactions'}</Link>
          )}
          {row.transactions && row.transactions.length > 0 ? (
            <>
              {row.transactions.slice(0, 10).map((txn) => (
                <button key={txn.id} type="button" className="fp-bc-tx-row mk-press" onClick={() => onTransaction(txn)}>
                  <span className="fp-bc-tx-text">
                    <span className="fp-bc-tx-name">{txn.description || txn.name || 'Unnamed Transaction'}</span>
                    <span className="fp-bc-muted">{formatDate(new Date(txn.date), { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </span>
                  <span className="fp-bc-figure">{format(txn.amount)}</span>
                </button>
              ))}
              {row.transactions.length > 10 && (
                <p className="fp-bc-note">{`Showing 10 of ${row.transactions.length} transactions`}</p>
              )}
            </>
          ) : (
            <p className="fp-bc-note">{'Nothing recorded in this category yet. Transactions you put here will appear in this list.'}</p>
          )}
        </div>
      )}
    </Rise>
  );
};

export default BudgetLine;

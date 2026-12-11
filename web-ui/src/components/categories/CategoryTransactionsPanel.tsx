import React, { useEffect, useState } from 'react';
import { SlidePanel } from '../SlidePanel';
import { transactionsApi, type Transaction } from '../../services/api/transactions';
import { formatMoney } from '../../styles/money';
import { formatDate } from '../../utils/formatDate';
import { Link } from 'react-router-dom';

/**
 * A category's transactions, opened by clicking the category on the Categories page (Harun 2026-11-21: "clicking
 * categories need to open transactions associated with them"). The rows and the total are the server's
 * (`GET /transactions?category_id=`, its own `summary`), for this month or for all time.
 */
type Range = 'month' | 'all';

export const CategoryTransactionsPanel: React.FC<{
  category: { id: number; name: string } | null;
  /** The month the Categories page shows (`YYYY-MM-DD` bounds from the server's summary window). */
  month: { start: string; end: string } | null;
  currency: string;
  onClose: () => void;
}> = ({ category, month, currency, onClose }) => {
  const [range, setRange] = useState<Range>('month');
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => { setRange('month'); }, [category?.id]);

  useEffect(() => {
    if (!category) return;
    let live = true;
    setRows(null); setFailed(false);
    const bounds = range === 'month' && month ? { start_date: month.start, end_date: month.end } : {};
    transactionsApi.getAll({ category_id: category.id, per_page: 100, ...bounds })
      .then((r) => {
        if (!live) return;
        setRows(r.transactions);
        // The list's own summary: `total_expense` over the whole filtered set (not just this page of rows).
        const s = r.summary as { total_expense?: number } | undefined;
        setTotal(typeof s?.total_expense === 'number' ? s.total_expense : null);
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [category?.id, range, month?.start, month?.end]); // eslint-disable-line react-hooks/exhaustive-deps

  const money = (n: number) => formatMoney(n, { currency });
  return (
    <SlidePanel isOpen={category !== null} onClose={onClose} title={category?.name ?? ''} width="480px">
      <div className="fp-cat-tx">
        <div className="fp-seg" role="group" aria-label={'Which transactions'}>
          {(['month', 'all'] as Range[]).map((r) => (
            <button key={r} type="button" className="fp-seg__item mk-press" aria-pressed={range === r} onClick={() => setRange(r)}>
              {r === 'month' ? 'This month' : 'All time'}
            </button>
          ))}
        </div>
        {failed ? (
          <p className="fp-cat-tx__quiet" role="alert">{'We couldn\'t load these transactions. Try again in a moment.'}</p>
        ) : rows === null ? (
          <p className="fp-cat-tx__quiet">{'Loading the transactions…'}</p>
        ) : rows.length === 0 ? (
          <p className="fp-cat-tx__quiet">{'Nothing in this category for this time.'}</p>
        ) : (
          <>
            {total !== null && (
              <p className="fp-cat-tx__total" data-testid="category-panel-total">
                {(rows.length === 1 ? `${money(total)} went out in ${rows.length} transaction` : `${money(total)} went out in ${rows.length} transactions`)}
              </p>
            )}
            <Link to={`/transactions?category=${category?.id}${range === 'all' ? '&window=all' : ''}`} className="fp-cat-tx__open">
              {'Open in Transactions'}
            </Link>
            <ul className="fp-cat-tx__rows" data-testid="category-panel-rows">
              {rows.map((r) => (
                <li key={r.id} className="fp-cat-tx__row">
                  <span className="fp-cat-tx__date">{Number.isNaN(new Date(r.date).getTime()) ? '' : formatDate(new Date(r.date), { month: 'short', day: 'numeric' })}</span>
                  <span className="fp-cat-tx__desc" translate="no">{r.description}</span>
                  <span className="fp-cat-tx__amt">{money(Math.abs(r.amount))}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </SlidePanel>
  );
};

export default CategoryTransactionsPanel;

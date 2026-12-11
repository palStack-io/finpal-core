import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate } from '../../utils/formatDate';
import { transactionsApi } from '../../services/api/transactions';
import type { Transaction } from '../../services/api/transactions';

const pad = (n: number) => String(n).padStart(2, '0');

/** The viewed month as the server's date range (the person's own calendar month). */
export function monthRange(month: Date): { start_date: string; end_date: string } {
  const y = month.getFullYear();
  const m = month.getMonth();
  const last = new Date(y, m + 1, 0).getDate();
  return { start_date: `${y}-${pad(m + 1)}-01`, end_date: `${y}-${pad(m + 1)}-${pad(last)}` };
}

/**
 * What is inside a category's figure on Budgets, for the rows that have no budget of their own (Not budgeted,
 * Unsorted; Harun 2026-11-21: "how will I know what transactions are those?"): this month's transactions in exactly
 * this category (the server's, filtered to the category and the month), and a link to all of them on Transactions.
 * No six-month chart here: the comparison endpoint counts sub-categories, which have rows of their own on this card.
 */
export const CategorySpendDetail: React.FC<{
  categoryId: number;
  month: Date;
  format: (n: number) => string;
  onTransaction?: (txn: Transaction) => void;
}> = ({ categoryId, month, format, onTransaction }) => {
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [total, setTotal] = useState(0);
  const key = `${month.getFullYear()}-${month.getMonth()}`;

  useEffect(() => {
    let live = true;
    // The server's category filter includes sub-categories; a row here is one exact category (its sub-categories have
    // rows of their own), so only its own transactions are listed and the list adds up to the row's figure.
    transactionsApi.getAll({ category_id: categoryId, type: 'expense', per_page: 100, ...monthRange(month) })
      .then((r) => {
        if (!live) return;
        const own = (r.transactions ?? []).filter((x) => (x.category?.id ?? x.category_id) === categoryId);
        setRows(own.slice(0, 10));
        setTotal(own.length);
      })
      .catch(() => { if (live) setRows([]); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, key]);

  return (
    <div className="fp-bc-tx" data-testid={`category-detail-${categoryId}`}>
      <Link to={`/transactions?category=${categoryId}`} className="fp-bc-all-tx">{'See all its transactions'}</Link>
      {rows === null && <p className="fp-bc-note">Loading...</p>}
      {rows && rows.length === 0 && <p className="fp-bc-note">{'Nothing recorded in this category yet. Transactions you put here will appear in this list.'}</p>}
      {rows && rows.map((txn) => {
        const text = (
          <span className="fp-bc-tx-text">
            <span className="fp-bc-tx-name">{txn.description || txn.name || 'Unnamed Transaction'}</span>
            <span className="fp-bc-muted">{formatDate(new Date(txn.date), { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          </span>
        );
        return onTransaction ? (
          <button key={txn.id} type="button" className="fp-bc-tx-row mk-press" onClick={() => onTransaction(txn)}>
            {text}<span className="fp-bc-figure">{format(txn.amount)}</span>
          </button>
        ) : (
          <div key={txn.id} className="fp-bc-tx-row">{text}<span className="fp-bc-figure">{format(txn.amount)}</span></div>
        );
      })}
      {rows && total > rows.length && (
        <p className="fp-bc-note">{`Showing 10 of ${total} transactions`}</p>
      )}
    </div>
  );
};

export default CategorySpendDetail;

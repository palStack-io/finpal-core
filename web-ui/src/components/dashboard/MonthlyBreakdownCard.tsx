import React, { useEffect, useRef, useState } from 'react';
import { CATEGORY_REST, categoryColor } from '../../utils/categoryColors';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { spendingSummaryApi, type SpendingGroup } from '../../services/api/spendingSummary';
import { transactionsApi, type Transaction } from '../../services/api/transactions';
import { formatMoney } from '../../styles/money';
import { formatDate } from '../../utils/formatDate';

/**
 * Monthly expense breakdown (Harun 2026-11-21: "where is my monthly breakdown section from previous version?").
 *
 * The section Dashboard C removed, back: the last six months, newest first, each with what went out; a month opens to
 * show where it went (each subcategory counted under its top category, the same grouping as "Where the month went"
 * and the Budgets rows) and its transactions. The current month opens by itself.
 *
 * *** EVERY FIGURE IS THE SERVER'S. *** The old card summed transactions in the browser; this one reads
 * `/analytics/spending-summary` (`group_by=month` for the totals, `top_category` for a month's split) and lists the
 * month's rows from `/transactions` (`type=expense`, the server's own window), so the months, the split and the
 * Dashboard's other figures cannot disagree.
 */

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar parts, never `toISOString()` (UTC opens last month for the first hours of a day west of UTC). */
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

function monthBounds(key: string): { start: string; end: string; date: Date } {
  const [y, m] = key.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  return { start: ymd(first), end: ymd(last), date: first };
}

interface MonthDetail { groups: SpendingGroup[]; rows: Transaction[]; total: number }

export const MonthlyBreakdownCard: React.FC<{ currency: string }> = ({ currency }) => {
  const money = (n: number) => formatMoney(n, { currency });
  const [months, setMonths] = useState<SpendingGroup[] | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set([monthKey(new Date())]));
  const [detail, setDetail] = useState<Record<string, MonthDetail | 'loading' | 'failed'>>({});
  // An answer that lands after the card is gone (a page change, a test ending) must not set state: a ref, not an
  // effect cleanup, because the detail effect below re-runs on every change and would drop its own answers.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    spendingSummaryApi.get({ start_date: ymd(from), end_date: ymd(now), group_by: 'month' })
      .then((r) => mounted.current && setMonths([...r.groups].filter((g) => /^\d{4}-\d{2}$/.test(String(g.key))).sort((a, b) => String(b.key).localeCompare(String(a.key)))))
      .catch(() => { if (mounted.current) setMonths([]); });
  }, []);

  useEffect(() => {
    for (const key of open) {
      if (detail[key]) continue;
      setDetail((d) => ({ ...d, [key]: 'loading' }));
      const { start, end } = monthBounds(key);
      Promise.all([
        spendingSummaryApi.get({ start_date: start, end_date: end, group_by: 'top_category' }),
        transactionsApi.getAll({ start_date: start, end_date: end, type: 'expense', per_page: 100 }),
      ])
        .then(([split, list]) => mounted.current && setDetail((d) => ({ ...d, [key]: { groups: split.groups, rows: list.transactions, total: split.total } })))
        .catch(() => { if (mounted.current) setDetail((d) => ({ ...d, [key]: 'failed' })); });
    }
  }, [open, detail]);

  const toggle = (key: string) => setOpen((s) => {
    const next = new Set(s);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <section className="fp-surface fp-mbd" aria-labelledby="mbd-title" data-testid="monthly-breakdown">
      <div className="fp-mbd__head">
        <h2 id="mbd-title" className="fp-mbd__title">{'Monthly expense breakdown'}</h2>
        <span className="fp-mbd__sub">{'The last six months. Open a month to see where it went.'}</span>
      </div>
      {months === null ? (
        <p className="fp-mbd__quiet">{'Loading the months…'}</p>
      ) : months.length === 0 ? (
        <p className="fp-mbd__quiet">{'Nothing has gone out in the last six months.'}</p>
      ) : (
        <ul className="fp-mbd__months">
          {months.map((m) => {
            const key = String(m.key);
            const isOpen = open.has(key);
            const d = detail[key];
            const label = formatDate(monthBounds(key).date, { month: 'long', year: 'numeric' });
            return (
              <li key={key} className={isOpen ? 'fp-mbd__month is-open' : 'fp-mbd__month'}>
                <button type="button" className="fp-mbd__row" aria-expanded={isOpen} aria-controls={`mbd-${key}`}
                  onClick={() => toggle(key)}>
                  <span className="fp-mbd__month-name">{label}</span>
                  <span className="fp-mbd__count">{(m.count === 1 ? `${m.count} transaction` : `${m.count} transactions`)}</span>
                  <span className="fp-mbd__total">{money(m.total)}</span>
                  <ChevronDown size={18} aria-hidden="true" className="fp-mbd__chev" />
                </button>
                {isOpen && (
                  <div id={`mbd-${key}`} className="fp-mbd__detail">
                    {d === 'loading' || d === undefined ? (
                      <p className="fp-mbd__quiet">{'Loading the months…'}</p>
                    ) : d === 'failed' ? (
                      <p className="fp-mbd__quiet">{'We couldn\'t load this month. Try again in a moment.'}</p>
                    ) : (
                      <div className="fp-mbd__split">
                        <div>
                          <h3 className="fp-mbd__h3">{'Where it went'}</h3>
                          <ul className="fp-mbd__cats">
                            {d.groups.map((g, gi) => (
                              <li key={String(g.key ?? g.label)} className="fp-mbd__cat">
                                {typeof g.key === 'number'
                                  ? <Link to={`/transactions?category=${g.key}&window=all`} className="fp-mbd__cat-name fp-mbd__cat-link">{g.label}</Link>
                                  : <span className="fp-mbd__cat-name">{g.label}</span>}
                                <span className="fp-mbd__bar" aria-hidden="true">
                                  <i style={{ width: `${d.total > 0 ? Math.max(2, (g.total / d.total) * 100) : 0}%`, background: typeof g.key === 'number' ? categoryColor(gi) : CATEGORY_REST }} />
                                </span>
                                <span className="fp-mbd__cat-amt">{money(g.total)}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <h3 className="fp-mbd__h3">{(d.rows.length === 1 ? `${d.rows.length} transaction` : `${d.rows.length} transactions`)}</h3>
                          <ul className="fp-mbd__rows" tabIndex={0} aria-label={`Transactions in ${label}`}>
                            {d.rows.map((r) => (
                              <li key={r.id} className="fp-mbd__txn">
                                <span className="fp-mbd__txn-date">{Number.isNaN(new Date(r.date).getTime()) ? '' : formatDate(new Date(r.date), { month: 'short', day: 'numeric' })}</span>
                                <span className="fp-mbd__txn-desc" translate="no">{r.description}</span>
                                <span className="fp-mbd__txn-amt">{money(Math.abs(r.amount))}</span>
                              </li>
                            ))}
                          </ul>
                          <Link to="/transactions" className="fp-mbd__all">{'Open Transactions'}</Link>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default MonthlyBreakdownCard;

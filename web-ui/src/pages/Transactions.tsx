import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Tag, Trash2 } from 'lucide-react';
import {
  transactionsApi, type Transaction, type TransactionDayTotal, type TransactionPagination, type TransactionWindowKey,
} from '../services/api/transactions';
import { useAuthStore } from '../store/authStore';
import { formatMoney } from '../styles/money';
import { SlidePanel } from '../components/SlidePanel';
import { AddTransactionForm } from '../components/forms/AddTransactionForm';
import { MemberFilter } from '../components/MemberFilter';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Surface } from '../components/common/Surface';
import { ListRow, RowGroup } from '../components/list/ListRow';
import { RowMenu } from '../components/list/RowMenu';
import { CategoryGlyph } from '../components/CategoryGlyph';
import { Data } from '../components/common/Data';
import { RowNote } from '../components/RowNote';
import { OwnerBadge } from '../components/OwnerBadge';
import { teamService } from '../services/teamService';
import { accountService, type Account } from '../services/accountService';
import { categoriesApi, type Category } from '../services/api/categories';
import { useSearchParams } from 'react-router-dom';
import type { TeamMember } from '../types/team';
import { householdScopeNote } from '../utils/scope';
import { apiErrorMessage } from '../utils/apiError';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { Count, Swap, ListPresence, QuietEntrance, useFirstVisitThisSession } from '../motion';
import { PageSkeleton } from '../components/PageSkeleton';
import { TransactionsTabs } from '../components/PageTabs';

const PER_PAGE = 50;

type Chip = 'all' | 'expense' | 'income' | 'unsorted';
const CHIPS: Chip[] = ['all', 'expense', 'income', 'unsorted'];
const WINDOWS: TransactionWindowKey[] = ['month', '30d', 'all'];
const WINDOW_LABELS: Record<Exclude<TransactionWindowKey, 'month'>, string> = { '30d': 'Last 30 days', all: 'All time' };
const CHIP_LABELS: Record<Exclude<Chip, 'unsorted'>, string> = { all: 'All', expense: 'Money out', income: 'Money in' };

/** A date in words, in English (core has no languages). */
const formatDate = (d: Date, opts: Intl.DateTimeFormatOptions): string => d.toLocaleDateString('en-US', opts);

/** A row's day, as the server keys it: the stored date's own calendar day (never shifted by the browser's zone). */
const dayKey = (txn: Pick<Transaction, 'date'>): string => String(txn.date).slice(0, 10);

/** "Thursday 19 November", from a day key, read as a calendar day (local noon, so no zone can move it). */
const dayLabel = (key: string): string => {
  const [y, m, d] = key.split('-').map(Number);
  return formatDate(new Date(y, (m || 1) - 1, d || 1, 12), { weekday: 'long', day: 'numeric', month: 'long' });
};

/** Signed for display: an expense is a real minus, money in a plus, a transfer unsigned (the sign says what it is). */
const signedAmount = (txn: Transaction): number =>
  txn.transaction_type === 'expense' ? -Math.abs(txn.amount) : Math.abs(txn.amount);

/**
 * Transactions, as hosted finPal draws it (Wave 1 of the revamp, mockup `W1-Transactions`, 2026-11-20; core port 2026-12-11).
 *
 *   hero         "Transactions", the window as its pill ("November so far"), and the page's one answer: what came in,
 *                what went out and what was kept, all three the SERVER's (`summary`, over every matching row of the
 *                window, never a sum of the rows on screen); the one action, "Add a transaction".
 *   toolbar      whose money (the scope line), the window (This month / Last 30 days / All), the member filter, the "?"
 *   working area search, then chips All / Money out / Money in / Not sorted (N), then the list grouped by day; each
 *                day header carries that day's net from the server (`days`), never added up here.
 *
 * Rows are the shared `ListRow`: a category line icon, the merchant, the account (when there is more than one) and
 * whose it is, the category (or "Not sorted yet"), and the amount: ink with a real minus for money out, the green ink
 * with a plus for money in, a soft unsigned figure for a transfer (O1, 2026-08-09; brief rule 3). Edit and delete live
 * in the row's ⋯; the row itself opens the edit panel.
 */
export const Transactions: React.FC = () => {
  // The server owns which acts a `transactions` mutation can move; the page only names itself (D-106's shape).
  useSurfaceCoins('transactions');
  const { user } = useAuthStore();
  const currency = user?.default_currency_code || 'USD';
  const quietEntrance = !useFirstVisitThisSession('transactions');
  /* The filters live in the address (Navigation A, 2026-11-21), so Dashboard, Budgets, Categories and Analytics can open
     Transactions already filtered: ?category=<id>&account=<id>&window=month|30d|all&type=expense|income&group=category. */
  const [params, setParams] = useSearchParams();
  const num = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
  const [searchTerm, setSearchTerm] = useState('');
  const [chip, setChip] = useState<Chip>(() => {
    const ty = params.get('type');
    return ty === 'expense' || ty === 'income' || ty === 'unsorted' ? ty : 'all';
  });
  const [windowKey, setWindowKey] = useState<TransactionWindowKey>(() => {
    const w = params.get('window');
    return w === '30d' || w === 'all' ? w : 'month';
  });
  const [categoryId, setCategoryId] = useState<number | null>(() => num(params.get('category')));
  const [accountId, setAccountId] = useState<number | null>(() => num(params.get('account')));
  const [groupBy, setGroupBy] = useState<'day' | 'category'>(() => (params.get('group') === 'category' ? 'category' : 'day'));
  const [categoryList, setCategoryList] = useState<Category[]>([]);
  useEffect(() => { categoriesApi.getAll().then((r) => setCategoryList(r.categories || [])).catch(() => setCategoryList([])); }, []);
  // Keep the address in step with the filters (replace, so Back leaves the page rather than stepping through filters).
  useEffect(() => {
    const next = new URLSearchParams();
    if (categoryId) next.set('category', String(categoryId));
    if (accountId) next.set('account', String(accountId));
    if (windowKey !== 'month') next.set('window', windowKey);
    if (chip !== 'all') next.set('type', chip);
    if (groupBy === 'category') next.set('group', 'category');
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [categoryId, accountId, windowKey, chip, groupBy]); // eslint-disable-line react-hooks/exhaustive-deps
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ income: number; expense: number; net: number; unsorted: number | null } | null>(null);
  const [days, setDays] = useState<TransactionDayTotal[] | null>(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<TransactionPagination | null>(null);
  const [isAddPanelOpen, setIsAddPanelOpen] = useState(false);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  /* The household and which member the list is narrowed to (`null` = everyone). The filter and the per-row owner
     badge both hide themselves at one member. */
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memberId, setMemberId] = useState<string | null>(null);
  useEffect(() => { teamService.getMembers().then(setMembers).catch(() => setMembers([])); }, []);

  /* The account axis of "show a dimension only when it varies": `null` is "not answered yet", distinct from `[]`. */
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  useEffect(() => { accountService.getAccounts().then(setAccounts).catch(() => setAccounts([])); }, []);
  const accountCount = accounts?.length ?? 0;
  const pageSubtitle = accounts === null || accountCount === 0
    ? 'Track all your income and expenses'
    : accountCount === 1
      ? accounts[0].name
      : `Across ${accountCount} accounts`;

  const selectedMember = members.find((m) => m.id === memberId) || null;
  const scopePhrase = householdScopeNote(members.length, selectedMember ? (selectedMember.name || selectedMember.email) : null);

  /* Debounced so typing does not fire a request per keystroke; search, type, window and member are server filters. */
  const [appliedSearch, setAppliedSearch] = useState('');
  useEffect(() => {
    // Only a CHANGED search resets to page 1 (2026-11-26: this timer also fired once on load, so a Next pressed in the
    // first 300 ms was undone and the page jumped back to page 1).
    const next = searchTerm.trim();
    if (next === appliedSearch) return undefined;
    const timer = setTimeout(() => { setAppliedSearch(next); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const data = await transactionsApi.getAll({
        page,
        per_page: PER_PAGE,
        window: windowKey,
        search: appliedSearch || undefined,
        type: chip === 'income' || chip === 'expense' ? chip : undefined,
        unsorted: chip === 'unsorted' ? 1 : undefined,
        member_id: memberId || undefined,
        category_id: categoryId ?? undefined,
        account_id: accountId ?? undefined,
      });
      setTransactions(data.transactions);
      setSummary({
        income: data.summary.total_income,
        expense: data.summary.total_expense,
        net: data.summary.net_balance,
        unsorted: data.summary.unsorted_count ?? null,
      });
      setDays(data.days ?? null);
      setPagination(data.pagination);
      setError(null);
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t load your transactions. Try again in a moment.'));
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  };

  useEffect(() => { void fetchTransactions(); }, [page, appliedSearch, chip, memberId, windowKey, categoryId, accountId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaved = () => {
    setIsAddPanelOpen(false);
    setSelectedTransaction(null);
    void fetchTransactions();
  };

  const handleDelete = async (transactionId: number) => {
    if (!window.confirm('Delete this transaction?')) return;
    try {
      await transactionsApi.delete(transactionId);
      void fetchTransactions();
    } catch (err: unknown) {
      window.alert(apiErrorMessage(err, 'We couldn\'t delete that transaction. Try again in a moment.'));
    }
  };

  /* Groups keep the server's order (newest first). Keyed by the stored day, the same key the server totals by. */
  const groups = useMemo(() => {
    const byDay = new Map<string, Transaction[]>();
    for (const txn of transactions) {
      const key = groupBy === 'category'
        ? `cat:${txn.category?.name || 'Not sorted'}`
        : dayKey(txn);
      const rows = byDay.get(key);
      if (rows) rows.push(txn); else byDay.set(key, [txn]);
    }
    return [...byDay].map(([key, rows]) => ({ key, rows }));
  }, [transactions, groupBy]);
  const dayNet = useMemo(() => new Map((days ?? []).map((d) => [d.date, d.net])), [days]);

  const monthName = formatDate(new Date(), { month: 'long' });
  const windowLabel = (key: TransactionWindowKey) => key === 'month'
    ? `${monthName} so far`
    : WINDOW_LABELS[key];

  const sectionTitle = (() => {
    if (!pagination || pagination.total === 0) return 'All Transactions';
    if (pagination.pages <= 1) return `All Transactions (${pagination.total})`;
    const first = (pagination.page - 1) * pagination.per_page + 1;
    const last = first + transactions.length - 1;
    return `Transactions ${first}–${last} of ${pagination.total}`;
  })();

  const chipLabel = (c: Chip) => c === 'unsorted'
    ? (summary?.unsorted != null
      ? `Not sorted (${summary.unsorted})`
      : 'Not sorted')
    : CHIP_LABELS[c];

  const money = (n: number, signed = false) => formatMoney(n, { currency, signed });
  // Counts up on arrival (design standard, Harun 2026-11-21); a withheld figure stays a still dash.
  const heroFigure = (n: number | undefined, f: (n: number) => string) => (summary && n !== undefined ? <Count value={n} format={f} /> : '—');

  if (!loaded) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading your transactions...'} />
      </div>
    );
  }

  return (
    <QuietEntrance.Provider value={quietEntrance}>
      <div className="fp-page">
        <div className="page-container">
          <PageHero
            data-testid="transactions-hero"
            ridge="transactions"
            size="compact"
            title={'Transactions'}
            pill={windowLabel(windowKey)}
            /* Cross-fades when the window or a filter changes the figures; each figure counts up (design standard 2026-11-21). */
            answer={<Swap key={`${windowKey}-${chip}-${memberId ?? 'all'}-${appliedSearch}`}>
              <ul className="fp-hero-figures" data-testid="transactions-figures">
                <li>{'Came in'}{' '}
                  <b className="is-in">{heroFigure(summary?.income, (n) => money(n))}</b></li>
                <li>{'Went out'}{' '}
                  <b>{heroFigure(summary?.expense, (n) => money(n))}</b></li>
                <li>{'Kept'}{' '}
                  <b>{heroFigure(summary?.net, (n) => money(n))}</b></li>
              </ul>
            </Swap>}
            action={<button type="button" className="fp-hero-btn" onClick={() => setIsAddPanelOpen(true)}>
              <Plus size={18} aria-hidden="true" /> {'Add a transaction'}
            </button>}
          />
          <TransactionsTabs />

          {/* Whose money and how many accounts, then the window and the member filter. TWO SPANS for the scope
              (tests read each by its whole text). */}
          <PageToolbar
            guide="transactions"
            scope={scopePhrase ? (<><span>{pageSubtitle}</span>{' · '}<span>{scopePhrase}</span></>) : pageSubtitle}
          >
            <div className="fp-seg" role="group" aria-label={'Which days'}>
              {WINDOWS.map((key) => (
                <button key={key} type="button" className="fp-seg__item mk-press" aria-pressed={windowKey === key}
                  onClick={() => { setWindowKey(key); setPage(1); }}>
                  {key === 'month' ? 'This month' : windowLabel(key)}
                </button>
              ))}
            </div>
            <MemberFilter members={members} value={memberId} onChange={(id) => { setMemberId(id); setPage(1); }} />
          </PageToolbar>


          {/* Search, then the chips: one row, one selected chip at a time (a segmented control, not a second primary). */}
          <div className="fp-filter-bar">
            <label className="fp-search">
              <Search size={18} aria-hidden="true" />
              <span className="sr-only">{'Search'}</span>
              <input type="search" value={searchTerm} placeholder={'Search'}
                onChange={(e) => setSearchTerm(e.target.value)} />
            </label>
            <div className="fp-chips" role="group" aria-label={'Show'}>
              {CHIPS.map((c) => (
                <button key={c} type="button" className="fp-chip-btn mk-press" aria-pressed={chip === c}
                  onClick={() => { setChip(c); setPage(1); }}>
                  {chipLabel(c)}
                </button>
              ))}
            </div>
          </div>
          <div className="fp-filter-row" data-testid="transactions-filters">
            <label className="fp-filter-select">
              <span>{'Category'}</span>
              <select value={categoryId ?? ''} onChange={(e) => { setCategoryId(e.target.value ? Number(e.target.value) : null); setPage(1); }}>
                <option value="">{'All categories'}</option>
                {categoryList.filter((c) => !c.parent_id).sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            {accounts && accounts.length > 1 && (
              <label className="fp-filter-select">
                <span>{'Account'}</span>
                <select value={accountId ?? ''} onChange={(e) => { setAccountId(e.target.value ? Number(e.target.value) : null); setPage(1); }}>
                  <option value="">{'All accounts'}</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            )}
            <label className="fp-filter-select">
              <span>{'Group by'}</span>
              <select value={groupBy} onChange={(e) => setGroupBy(e.target.value === 'category' ? 'category' : 'day')}>
                <option value="day">{'Day'}</option>
                <option value="category">{'Category'}</option>
              </select>
            </label>
            {(categoryId || accountId) && (
              <button type="button" className="fp-filter-clear" onClick={() => { setCategoryId(null); setAccountId(null); setPage(1); }}>
                {'Clear filters'}
              </button>
            )}
          </div>
          {categoryId && summary && (
            <p className="fp-filter-sum" data-testid="category-filter-sum">
              {`${categoryList.find((c) => c.id === categoryId)?.name ?? ''}: ${money(summary.expense)} went out, ${windowKey === 'month' ? 'This month' : windowLabel(windowKey)}`}
            </p>
          )}

          {error && !loading && <div role="alert" className="fp-inline-error">{error}</div>}

          {!error && (
            <Surface className="fp-tx-list" aria-label={sectionTitle} aria-busy={loading || undefined} pad={false}>
              <h2 className="sr-only">{sectionTitle}</h2>
              {transactions.length === 0 ? (
                <p className="fp-empty-line">{chip === 'all' && !appliedSearch && windowKey === 'month'
                  ? `Nothing recorded in ${monthName} yet. Add a transaction, or import a statement from Accounts.`
                  : 'Nothing matches that search. Try fewer words or a wider date range.'}</p>
              ) : (
                groups.map((group) => {
                  const byCategory = group.key.startsWith('cat:');
                  // Grouped by category: a header and a count, no money total (the server totals by day, and the page
                  // never adds money up itself).
                  const net = byCategory ? undefined : dayNet.get(group.key);
                  const label = byCategory ? `${group.key.slice(4)} · ${(group.rows.length === 1 ? `${group.rows.length} transaction` : `${group.rows.length} transactions`)}` : dayLabel(group.key);
                  return (
                    <RowGroup key={group.key} label={label} data-testid="transactions-day"
                      total={net === undefined ? undefined : money(net, net > 0)}
                      totalLabel={net === undefined ? undefined
                        : `Total for ${label}: ${money(net, net > 0)}`}>
                      <ListPresence>{group.rows.map((txn, i) => {
                        const name = txn.description || txn.name || '';
                        const sorted = Boolean(txn.category?.name) || Boolean(txn.has_category_splits);
                        const isTransfer = txn.transaction_type === 'transfer';
                        return (
                          <ListRow
                            key={txn.id}
                            index={i}
                            data-testid="transaction-row"
                            icon={txn.category
                              ? <CategoryGlyph icon={txn.category.icon} iconKey={txn.category.icon_key} size={19} />
                              : <Tag size={19} strokeWidth={1.75} />}
                            title={name}
                            subtitle={(accountCount > 1 && txn.account?.name) || members.length > 1 ? (
                              <>
                                {accountCount > 1 && txn.account?.name && <span translate="no">{txn.account.name}</span>}
                                {/* A real separator, so the account and the owner never read as one word. */}
                                {accountCount > 1 && txn.account?.name && members.length > 1
                                  && <span className="fp-list-row__sep" aria-hidden="true">{' · '}</span>}
                                <OwnerBadge owner={txn.account?.owner} memberCount={members.length} size="sm" />
                              </>
                            ) : undefined}
                            meta={isTransfer ? 'Transfer'
                              : sorted && txn.category?.name ? <Data>{txn.category.name}</Data>
                                : sorted ? 'Split across categories'
                                  : 'Not sorted yet'}
                            metaTone={!sorted && !isTransfer ? 'warn' : 'default'}
                            amount={<span data-testid="transaction-amount" style={{
                              color: txn.transaction_type === 'income' ? 'var(--amount-income)'
                                : isTransfer ? 'var(--text-secondary)' : 'var(--amount-expense)',
                            }}>{money(signedAmount(txn), txn.transaction_type === 'income')}</span>}
                            onOpen={() => setSelectedTransaction(txn)}
                            openLabel={`Open ${name}`}
                            menu={<RowMenu label={`Options for ${name}`} items={[
                              { key: 'edit', label: 'Edit transaction',
                                icon: <Pencil size={16} aria-hidden="true" />, onSelect: () => setSelectedTransaction(txn) },
                              { key: 'delete', label: 'Delete transaction', destructive: true,
                                icon: <Trash2 size={16} aria-hidden="true" />, onSelect: () => { void handleDelete(txn.id); } },
                            ]} />}
                            footer={<RowNote note={txn.notes} />}
                          />
                        );
                      })}</ListPresence>
                    </RowGroup>
                  );
                })
              )}

              {pagination && pagination.pages > 1 && (
                <div className="fp-pager">
                  <button type="button" className="fp-pager__btn" disabled={!pagination.has_prev}
                    onClick={() => setPage((c) => Math.max(1, c - 1))}>{'Previous'}</button>
                  <span className="fp-meta">{`Page ${pagination.page} of ${pagination.pages}`}</span>
                  <button type="button" className="fp-pager__btn" disabled={!pagination.has_next}
                    onClick={() => setPage((c) => c + 1)}>{'Next'}</button>
                </div>
              )}
            </Surface>
          )}

          <p className="fp-list-foot">
            <span>{sectionTitle}.</span>
            {windowKey === 'month' && (
              <> {`Showing ${monthName}.`}{' '}
                <button type="button" className="fp-text-btn" onClick={() => { setWindowKey('all'); setPage(1); }}>
                  {'See earlier months'}
                </button>
              </>
            )}
            {days && <> {'Each day shows its total on the right: money in minus money out.'}</>}
          </p>
        </div>
      </div>

      <SlidePanel isOpen={isAddPanelOpen} onClose={() => setIsAddPanelOpen(false)} title={'Add New Transaction'}>
        <AddTransactionForm onSuccess={handleSaved} onCancel={() => setIsAddPanelOpen(false)} />
      </SlidePanel>

      <SlidePanel isOpen={selectedTransaction !== null} onClose={() => setSelectedTransaction(null)}
        title={'Edit Transaction'}>
        {selectedTransaction && (
          /* `key` is load-bearing: the form seeds its splits editor once per mount, so a second row selected without
             the panel closing must remount, or row A's splits would be written into row B (D-54). */
          <AddTransactionForm key={selectedTransaction.id} transaction={selectedTransaction} onSuccess={handleSaved}
            onCancel={() => setSelectedTransaction(null)} />
        )}
      </SlidePanel>

    </QuietEntrance.Provider>
  );
};

export default Transactions;

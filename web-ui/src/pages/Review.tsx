import { Data, ServerCopy } from '../components/common/Data';
/**
 * Review, as hosted finPal draws it (Wave 2 of the revamp, mockup `W2-Review`, 2026-11-20; core port 2026-12-11):
 * ONE item at a time.
 *
 *   hero         how many things are left to look at (the server's count), and why it matters
 *   working area the item in front of you: what it is, finPal's guess and WHAT THE GUESS IS BASED ON (the server's
 *                `guess.basis`: earlier payments with the same name, or one of your rules; a category or account
 *                guess carries the server's own reason). ONE filled button per view ("Looks right"); "Change ..." and
 *                "Skip" are quieter; "Make it a rule" under a transaction. Beside it,
 *                Up next.
 *
 * *** THE POINT IS STILL THAT THE LIST CAN BE FINISHED. *** Every action re-renders from the server's payload, and
 * when nothing is left the page says so.
 *
 * *** NO DENOMINATOR, ANYWHERE. *** "7 to look at", never "4 of 7" or "3 of 10 done today": the first is momentum,
 * the second a report card (voice rule 8; the server sends no page size for the same reason). The mockup's
 * "4 of 7" and "3 of 10 done today" were left out on purpose.
 *
 * *** A TRANSACTION WITH NO GUESS HAS NO "LOOKS RIGHT". *** finPal had no opinion, so there is nothing to agree with;
 * it asks "which category?" instead (the section's verb on the server is `choose`).
 *
 * Coins are quiet (Harun, 2026-11-20): no coin chips here; the one-line receipt the app shows after an act is enough.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Landmark, Tag, Tags } from 'lucide-react';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { categoriesApi } from '../services/api/categories';
import { transactionsApi } from '../services/api/transactions';
import { transactionRulesApi } from '../services/api/transactionRules';
import { accountService } from '../services/accountService';
import {
  reviewApi, type ReviewAccountRow, type ReviewCategoryRow, type ReviewPayload, type ReviewTransactionRow,
} from '../services/api/review';
import { useReviewStore } from '../store/reviewStore';
import { GROUP_LABELS, GROUP_ORDER, UNSORTED_LABEL, type SpendingType } from '../utils/spendingGroups';
import { useMoney } from '../hooks/useMoney';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Surface } from '../components/common/Surface';
import { CategoryGlyph } from '../components/CategoryGlyph';
import { PageSkeleton } from '../components/PageSkeleton';
import { Swap, QuietEntrance, useFirstVisitThisSession } from '../motion';
import { TransactionsTabs } from '../components/PageTabs';

/** The account types the API accepts (measured against the server: `loan` is refused, D-203). */
const ACCOUNT_TYPES = ['checking', 'savings', 'credit', 'investment', 'cash', 'other'] as const;
const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  checking: 'Checking', savings: 'Savings', credit: 'Credit', investment: 'Investment', loan: 'Loan', cash: 'Cash',
  other: 'Other',
};
const accountTypeLabel = (type: string): string => ACCOUNT_TYPE_LABELS[type] ?? type;

/**
 * A transaction's date, as a person writes one. `Expense.date` is a DateTime and the API sends the whole timestamp
 * (`2026-09-01T07:46:39.847799`); the seconds are an artefact of the importer, not information. Returns the ISO string
 * unchanged if it will not parse, rather than `Invalid Date` over a real value.
 */
export function formatRowDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

type Item =
  | { kind: 'txn'; key: string; row: ReviewTransactionRow }
  | { kind: 'category'; key: string; row: ReviewCategoryRow }
  | { kind: 'account'; key: string; row: ReviewAccountRow };

/** Every item the server sent, in the order a person meets them: what finPal could not sort, then its guesses about
 *  groups and accounts. */
export function reviewQueue(payload: ReviewPayload | null): Item[] {
  if (!payload) return [];
  const s = payload.sections;
  return [
    ...s.uncategorised.rows.map((row) => ({ kind: 'txn' as const, key: `transaction:${row.id}`, row })),
    ...s.categories.rows.map((row) => ({ kind: 'category' as const, key: `category:${row.id}`, row })),
    ...s.accounts.rows.map((row) => ({ kind: 'account' as const, key: `account:${row.id}`, row })),
  ];
}

export default function Review() {
  useSurfaceCoins('review');
  const { money } = useMoney();
  const quietEntrance = !useFirstVisitThisSession('review');
  const [payload, setPayload] = useState<ReviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [changing, setChanging] = useState(false);
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);
  const setFromPayload = useReviewStore((s) => s.setFromPayload);

  const load = useCallback(async () => {
    try {
      const next = await reviewApi.get();
      setPayload(next);
      setFromPayload(next);
      setLoadError(null);
    } catch {
      setLoadError('We couldn\'t load your review list. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  }, [setFromPayload]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    categoriesApi.getAll().then((res) => setCategories(res.categories ?? [])).catch(() => setCategories([]));
  }, []);

  /* Skip moves an item to the back of the line for this visit; nothing is written. */
  const queue = useMemo(() => {
    const all = reviewQueue(payload);
    const later = all.filter((i) => skipped.includes(i.key));
    return [...all.filter((i) => !skipped.includes(i.key)), ...later];
  }, [payload, skipped]);
  const current = queue[0] ?? null;
  const upNext = queue.slice(1, 6);

  const act = useCallback(async (run: () => Promise<ReviewPayload | void>) => {
    setBusy(true);
    setRowError(null);
    try {
      const result = await run();
      setChanging(false);
      if (result) { setPayload(result); setFromPayload(result); } else { await load(); }
    } catch (err: unknown) {
      const response = (err as { response?: { data?: { error?: string } } })?.response;
      setRowError(response?.data?.error ?? 'That did not go through. Try again.');
    } finally {
      setBusy(false);
    }
  }, [load, setFromPayload]);

  const skip = () => { if (current) { setChanging(false); setRowError(null); setSkipped((s) => [...s.filter((k) => k !== current.key), current.key]); } };

  const total = payload?.total ?? 0;
  const income = payload?.sections.uncategorised.income;

  if (loading) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading your review list…'} />
      </div>
    );
  }

  const txnAmount = (row: ReviewTransactionRow) => (row.amount === null ? '—'
    : money(row.transaction_type === 'expense' ? -Math.abs(row.amount) : Math.abs(row.amount), row.currency_code));
  const kindLabel = (k: string | null | undefined) => (k && (GROUP_ORDER as readonly string[]).includes(k)
    ? GROUP_LABELS[k as SpendingType] : UNSORTED_LABEL);

  const card = (item: Item) => {
    if (item.kind === 'txn') {
      const { row } = item;
      const g = row.guess ?? null;
      const name = row.description || 'this transaction';
      return (
        <>
          <div className="fp-rv-item">
            <span className="fp-list-row__icon" aria-hidden="true">
              {g ? <CategoryGlyph icon={null} iconKey={g.icon_key} size={20} /> : <Tag size={20} strokeWidth={1.75} />}
            </span>
            <div className="fp-rv-item__text">
              <h2 className="fp-rv-item__title">{row.description ? <Data>{row.description}</Data> : 'No description'}</h2>
              <p className="fp-rv-item__sub">{formatRowDate(row.date)}</p>
            </div>
            <b className="fp-rv-item__amount">{txnAmount(row)}</b>
          </div>
          {g ? (
            <div className="fp-rv-guess" data-testid="review-guess">
              <span className="fp-rv-guess__label">{'finPal thinks this is'}</span>
              <b className="fp-rv-guess__what"><Data>{g.category_name}</Data>{g.spending_type ? ` · ${kindLabel(g.spending_type).toLowerCase()}` : ''}</b>
              <span className="fp-rv-guess__why">{g.basis === 'history'
                ? ((g.count ?? 0) === 1 ? `Because your earlier ${name} payment is in ${g.category_name}.` : `Because ${g.count ?? 0} earlier ${name} payments are in ${g.category_name}.`)
                : `Because your rule for '${g.pattern ?? ''}' puts it in ${g.category_name}.`}</span>
            </div>
          ) : (
            <p className="fp-rv-guess fp-rv-guess--none">{'finPal has no guess for this one. Which category is it?'}</p>
          )}
          {(changing || !g) && (
            <label className="fp-rv-pick">
              <span>{'Category'}</span>
              <select aria-label={`Category for ${name}`} value="" disabled={busy}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  if (!value) return;
                  void act(async () => { await transactionsApi.update(row.id, { category_id: value }); });
                }}>
                <option value="">{'Choose a category…'}</option>
                {categories.map((c) => <option key={c.id} value={c.id} translate="no">{c.name}</option>)}
              </select>
            </label>
          )}
          <div className="fp-rv-acts">
            {g && (
              <button type="button" className="fp-rv-primary mk-press" disabled={busy} data-testid="review-looks-right"
                onClick={() => void act(async () => { await transactionsApi.update(row.id, { category_id: g.category_id }); })}>
                <Check size={16} aria-hidden="true" /> {'Looks right'}
              </button>
            )}
            {g && !changing && (
              <button type="button" className="fp-rv-quiet mk-press" disabled={busy} onClick={() => setChanging(true)}>
                {'Change category'}
              </button>
            )}
            <button type="button" className="fp-rv-ghost mk-press" disabled={busy} onClick={skip}>{'Skip'}</button>
          </div>
          {g && row.description && (
            <p className="fp-rv-rule">
              {`Always sort ${row.description} as ${g.category_name}?`}{' '}
              <button type="button" className="fp-text-btn" disabled={busy} data-testid="review-make-rule"
                onClick={() => void act(async () => {
                  await transactionRulesApi.create({
                    name: `${row.description} as ${g.category_name}`,
                    pattern: (row.description ?? '').toLowerCase(), pattern_field: 'description',
                    auto_category_id: g.category_id, priority: 50,
                  });
                  await transactionsApi.update(row.id, { category_id: g.category_id });
                })}>
                {'Make it a rule'}
              </button>
            </p>
          )}
        </>
      );
    }
    if (item.kind === 'category') {
      const { row } = item;
      return (
        <>
          <div className="fp-rv-item">
            <span className="fp-list-row__icon" aria-hidden="true"><Tags size={20} strokeWidth={1.75} /></span>
            <div className="fp-rv-item__text">
              <h2 className="fp-rv-item__title"><Data>{row.parent_name ? `${row.parent_name} › ${row.name}` : row.name}</Data></h2>
              <p className="fp-rv-item__sub">{'A category'}</p>
            </div>
          </div>
          <div className="fp-rv-guess" data-testid="review-guess">
            <span className="fp-rv-guess__label">{'finPal sorted this as'}</span>
            <b className="fp-rv-guess__what">{kindLabel(row.spending_type)}</b>
            <span className="fp-rv-guess__why"><ServerCopy>{row.reason}</ServerCopy></span>
          </div>
          {changing && (
            <div className="fp-seg" role="group" aria-label={`Spending group for ${row.name}`}>
              {GROUP_ORDER.map((g) => (
                <button key={g} type="button" className="fp-seg__item mk-press" aria-pressed={row.spending_type === g} disabled={busy}
                  onClick={() => void act(async () => { await categoriesApi.update(row.id, { spending_type: g }); })}>
                  {GROUP_LABELS[g]}
                </button>
              ))}
              {/* Back to unsorted is a correction too, but it is not sorting: no skill. */}
              <button type="button" className="fp-seg__item mk-press" aria-pressed={!row.spending_type} disabled={busy}
                onClick={() => void act(async () => { await categoriesApi.update(row.id, { spending_type: null }); })}>
                {UNSORTED_LABEL}
              </button>
            </div>
          )}
          <div className="fp-rv-acts">
            <button type="button" className="fp-rv-primary mk-press" disabled={busy} data-testid="review-looks-right"
              onClick={() => void act(() => reviewApi.confirmCategory(row.id))}>
              <Check size={16} aria-hidden="true" /> {'Looks right'}
            </button>
            {!changing && (
              <button type="button" className="fp-rv-quiet mk-press" disabled={busy} onClick={() => setChanging(true)}>
                {'Change the kind'}
              </button>
            )}
            <button type="button" className="fp-rv-ghost mk-press" disabled={busy} onClick={skip}>{'Skip'}</button>
          </div>
        </>
      );
    }
    {
      const { row } = item;
      return (
        <>
          <div className="fp-rv-item">
            <span className="fp-list-row__icon" aria-hidden="true"><Landmark size={20} strokeWidth={1.75} /></span>
            <div className="fp-rv-item__text">
              <h2 className="fp-rv-item__title"><Data>{row.name}</Data></h2>
              <p className="fp-rv-item__sub">{'An account'}</p>
            </div>
            {row.balance !== null && <b className="fp-rv-item__amount">{money(row.balance, row.currency_code)}</b>}
          </div>
          <div className="fp-rv-guess" data-testid="review-guess">
            <span className="fp-rv-guess__label">{'finPal thinks this is'}</span>
            <b className="fp-rv-guess__what">{row.type ? accountTypeLabel(row.type) : '—'}</b>
            <span className="fp-rv-guess__why"><ServerCopy>{row.reason}</ServerCopy></span>
          </div>
          {changing && (
            <label className="fp-rv-pick">
              <span>{'Kind of account'}</span>
              <select aria-label={`Account type for ${row.name}`} value={row.type ?? ''} disabled={busy}
                onChange={(e) => {
                  const value = e.target.value;
                  void act(async () => { await accountService.updateAccount(row.id, { account_type: value }); });
                }}>
                {ACCOUNT_TYPES.map((type) => <option key={type} value={type}>{accountTypeLabel(type)}</option>)}
              </select>
            </label>
          )}
          <div className="fp-rv-acts">
            <button type="button" className="fp-rv-primary mk-press" disabled={busy} data-testid="review-looks-right"
              onClick={() => void act(() => reviewApi.confirmAccount(row.id))}>
              <Check size={16} aria-hidden="true" /> {'Looks right'}
            </button>
            {!changing && (
              <button type="button" className="fp-rv-quiet mk-press" disabled={busy} onClick={() => setChanging(true)}>
                {'Change the kind'}
              </button>
            )}
            <button type="button" className="fp-rv-ghost mk-press" disabled={busy} onClick={skip}>{'Skip'}</button>
          </div>
        </>
      );
    }
  };

  const nextTitle = (item: Item) => (item.kind === 'txn' ? (item.row.description || 'No description') : item.row.name);
  const nextMeta = (item: Item) => (item.kind === 'txn' ? txnAmount(item.row)
    : item.kind === 'category' ? 'A category' : 'An account');

  return (
    <QuietEntrance.Provider value={quietEntrance}>
      <div className="fp-page">
        <div className="page-container">
          <PageHero
            data-testid="review-hero"
            ridge="review"
            title={'Review'}
            pill={'One at a time'}
            answer={payload && (
              <Swap key={total}>
                <div className="fp-hero-big">
                  <span className="fp-hero-big__figure" data-testid="review-total">{total}</span>
                  <span className="fp-hero-big__label">{total === 0 ? 'nothing to look at'
                    : (total === 1 ? 'thing to look at' : 'things to look at')}</span>
                </div>
                <p className="fp-hero-line">{'Each one you confirm makes every page, lesson and budget a little more accurate.'}</p>
                {income && income.count > 0 && (
                  <p className="fp-hero-note" data-testid="review-income">
                    {(income.count === 1 ? `${money(income.amount, null)} in ${income.count} unsorted row is counted as money coming in until it is sorted.` : `${money(income.amount, null)} across ${income.count} unsorted rows is counted as money coming in until they are sorted.`)}
                  </p>
                )}
              </Swap>
            )}
          />
          <TransactionsTabs />
          <PageToolbar guide="review" />

          {loadError && <div role="alert" className="fp-inline-error">{loadError}</div>}

          {payload && total === 0 && !loadError && (
            <Surface className="fp-empty" data-testid="review-empty">
              <Check size={28} strokeWidth={1.5} aria-hidden="true" />
              <h2 className="fp-surface__title">{'Nothing to review'}</h2>
              <p>{'Everything finPal guessed, you have already answered.'}</p>
            </Surface>
          )}

          {current && (
            <div className="fp-rv-grid">
              <Surface className="fp-rv-card" aria-label={'One at a time'} data-testid="review-card">
                {/* Says how many are left, so the tab's count matches what the page shows (Harun 2026-11-21); a count, never
                    "1 of N" (the page's no-denominator rule). */}
                <p className="fp-rv-card__eyebrow" data-testid="review-position">{(queue.length === 1 ? 'One at a time · the last one' : `One at a time · ${queue.length} to look at`)}</p>
                <Swap key={current.key}>
                  {card(current)}
                  {rowError && <p role="alert" className="fp-rv-error">{rowError}</p>}
                </Swap>
              </Surface>
              <div className="fp-rv-side">
                {upNext.length > 0 && (
                  <Surface title={'Up next'} titleId="rv-next" data-testid="review-next">
                    <ul className="fp-rv-next">
                      {upNext.map((item) => (
                        <li key={item.key}>
                          <span className="fp-rv-next__name"><Data>{nextTitle(item)}</Data></span>
                          <span className="fp-rv-next__meta">{nextMeta(item)}</span>
                        </li>
                      ))}
                    </ul>
                  </Surface>
                )}
                <p className="fp-rv-foot">
                  Changed your mind later? Everything here is editable from <Link to="/categories">Categories</Link>,{' '}
                  <Link to="/accounts">Accounts</Link> and <Link to="/transactions">Transactions</Link> as usual.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </QuietEntrance.Provider>
  );
}

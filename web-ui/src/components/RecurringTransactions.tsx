import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp, Calendar, CalendarClock, FileText, Pencil, PauseCircle, PlayCircle, Plus, Repeat, Search, Trash2,
} from 'lucide-react';
import { FkActions, FkAmount, FkRow, FkRows } from './forms/kit';
import {
  recurringService, type RecurringExpense, type RecurringPattern, type RecurringRowFigures, type RecurringSummary,
} from '../services/recurringService';
import { apiErrorMessage } from '../utils/apiError';
import { Modal } from './Modal';
import { useAuthStore } from '../store/authStore';
import { formatMoney } from '../styles/money';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { formatDate } from '../utils/formatDate';
import { PageHero } from './PageHero';
import { PageToolbar } from './PageToolbar';
import { WhyCard } from '../modules/learnpal/WhyCard';
import { Surface } from './common/Surface';
import { ListRow } from './list/ListRow';
import { RowMenu } from './list/RowMenu';
import { CategoryGlyph } from './CategoryGlyph';
import { Data } from './common/Data';
import { Swap, ListPresence, QuietEntrance, useFirstVisitThisSession } from '../motion';
import { PageSkeleton } from './PageSkeleton';
import { categoriesApi, type Category } from '../services/api/categories';
import { accountService, type Account } from '../services/accountService';
import { GROUP_LABELS } from '../utils/spendingGroups';
import { TransactionsTabs } from './PageTabs';

/** The calendar day on the person's own clock, as YYYY-MM-DD (the UTC day can be tomorrow in the evening). */
const localISODate = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * What amount to send for a typed string.
 *
 * *** A TYPED MINUS IS A USER SAYING "OUT", NOT INVALID INPUT. *** Direction lives in `transaction_type`, so `-1200`
 * is somebody expressing it the other way round; refusing it teaches a rule they cannot see, and normalising costs
 * nothing. The importer stores `abs(amount)` for the same reason, and the transfer matcher pairs equal amounts with
 * opposite TYPES, so a negative stored here would stop it finding them. Exported and unit-tested.
 */
export const recurringAmount = (typed: string): number => {
  const n = Number(typed);
  return Number.isFinite(n) ? Math.abs(n) : NaN;
};

type Frequency = RecurringExpense['frequency'];

/**
 * Create OR edit a repeating payment (D-193 for create; the Wave 2 ⋯ menu's Edit reuses it).
 *
 * *** THE TYPE SELECTOR IS THE POINT, NOT A FIELD AMONG FIELDS. *** The API has accepted `transaction_type: 'income'`
 * since #133 and planned income is "the sum of ACTIVE recurring rows with transaction_type = 'income'", so without
 * this control nobody could record their pay. Deliberately small: category and account are optional on the API.
 */
const RecurringFormModal: React.FC<{
  item?: RecurringExpense | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}> = ({ item, onClose, onSaved, onError }) => {
  const editing = Boolean(item);
  const [description, setDescription] = useState(item?.description ?? '');
  const [amount, setAmount] = useState(item ? String(item.amount) : '');
  const [frequency, setFrequency] = useState<Frequency>((item?.frequency as Frequency) ?? 'monthly');
  const [transactionType, setTransactionType] = useState<'expense' | 'income'>(
    item?.transaction_type === 'income' ? 'income' : 'expense');
  // Defaults to today rather than empty: `start_date` decides when the first instance is written.
  const [startDate, setStartDate] = useState(() => (item?.start_date ? String(item.start_date).slice(0, 10) : localISODate()));
  const [saving, setSaving] = useState(false);

  const amountValue = recurringAmount(amount);
  const valid = description.trim().length > 0 && Number.isFinite(amountValue) && amountValue > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      const body = {
        description: description.trim(),
        // *** THE AMOUNT IS ALWAYS POSITIVE AND THE DIRECTION IS THE TYPE. ***
        amount: amountValue,
        frequency,
        transaction_type: transactionType,
        start_date: startDate,
      };
      if (item) await recurringService.updateRecurringExpense(item.id, body);
      else await recurringService.createRecurringExpense(body);
      onSaved();
    } catch (err) {
      onError(apiErrorMessage(err, 'We couldn\'t create this recurring transaction. Try again in a moment.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose}
      title={editing ? 'Edit repeating payment' : 'New recurring transaction'}>
      <form onSubmit={submit} className="fk-form">
        <FkAmount id="rec-amount" label={'Amount'}>
          <input id="rec-amount" aria-label={'Amount'} className="fk-amount-input"
            inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        </FkAmount>
        <FkRows>
          <FkRow icon={<FileText size={15} />} green>
            <input id="rec-desc" aria-label={'Description'} className="fk-row-control is-text"
              type="text" value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={'Rent, salary, insurance…'} autoFocus />
          </FkRow>
          {/* *** THE CONTROL D-193 EXISTS FOR. *** Without it every recurring row is an expense. */}
          <FkRow icon={<ArrowDownUp size={15} />} label={'Money in or out'} htmlFor="rec-type">
            <select id="rec-type" aria-label={'Money in or out'} className="fk-row-control"
              value={transactionType} onChange={(e) => setTransactionType(e.target.value as 'expense' | 'income')}>
              <option value="expense">{'Money out — an expense'}</option>
              <option value="income">{'Money in — income'}</option>
            </select>
          </FkRow>
          <FkRow icon={<Repeat size={15} />} label={'How often'} htmlFor="rec-freq">
            <select id="rec-freq" aria-label={'How often'} className="fk-row-control"
              value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
              <option value="daily">{'Daily'}</option>
              <option value="weekly">{'Weekly'}</option>
              <option value="biweekly">{'Every two weeks'}</option>
              <option value="monthly">{'Monthly'}</option>
              <option value="quarterly">{'Every three months'}</option>
              <option value="yearly">{'Yearly'}</option>
            </select>
          </FkRow>
          <FkRow icon={<Calendar size={15} />} label={'Starts'} htmlFor="rec-start">
            <input id="rec-start" aria-label={'Starts'} className="fk-row-control"
              type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </FkRow>
        </FkRows>
        <FkActions
          cancelLabel={'Cancel'} onCancel={onClose} busy={!valid || saving}
          submitLabel={saving ? 'Saving…'
            : editing ? 'Save' : 'Create'}
        />
      </form>
    </Modal>
  );
};

/** "Next on Nov 24", from the server's ISO date, read as a calendar day (local noon, so no zone can move it). */
const nextLabel = (iso: string | null | undefined): string | null => {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return `Next on ${formatDate(new Date(y, (m || 1) - 1, d || 1, 12), { month: 'short', day: 'numeric' })}`;
};

type Row = RecurringExpense & Partial<RecurringRowFigures>;

/**
 * Recurring, rebuilt for Wave 2 of the revamp (Harun approved the mockup `W2-Recurring`, 2026-11-20).
 *
 *   hero         how much goes out on its own each month (the SERVER's monthly equivalents: a weekly row is 52/12 of
 *                it, a yearly row 1/12), and its share of what comes in on its own; the one action, "Add a repeating
 *                payment"
 *   toolbar      the "?" and "Find repeating payments" (detect patterns, an outline button)
 *   lesson slot  the `recurring` screen's lesson (non-monthly costs) when the server has one
 *   working area Going out (by next date, from the server), then Coming in and Once a year (with the set-aside a
 *                month) beside it; each row's edit, pause and delete live in its ⋯ (no red bins, no raw enums)
 *
 * Nothing on this page adds money up: every total and every "about $X a month" is the server's (`?summary=1`).
 */
export const RecurringTransactions: React.FC = () => {
  // The page names its own surface; the server owns which acts a `recurring` mutation can move.
  useSurfaceCoins('recurring');
  const user = useAuthStore((state) => state.user);
  const currency = user?.default_currency_code || 'USD';
  const quietEntrance = !useFirstVisitThisSession('recurring');

  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<RecurringSummary | null>(null);
  const [patterns, setPatterns] = useState<RecurringPattern[] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [formFor, setFormFor] = useState<RecurringExpense | 'new' | null>(null);
  const [categories, setCategories] = useState<Map<number, Category>>(new Map());
  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => {
    categoriesApi.getAll().then((res) => setCategories(new Map((res.categories ?? []).map((c) => [c.id, c]))))
      .catch(() => setCategories(new Map()));
    accountService.getAccounts().then(setAccounts).catch(() => setAccounts([]));
  }, []);

  const load = async () => {
    try {
      const data = await recurringService.getRecurringWithSummary();
      setRows(data.recurring);
      setSummary(data.summary ?? null);
      setError(null);
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t load your recurring transactions. Try again in a moment.'));
    } finally {
      setLoaded(true);
    }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = (message: string) => { setNote(message); window.setTimeout(() => setNote(null), 3000); };

  const detect = async () => {
    try {
      setDetecting(true);
      setError(null);
      const found = await recurringService.detectRecurringPatterns();
      setPatterns(found);
      if (found.length === 0) flash('No recurring patterns detected');
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t detect patterns. Try again in a moment.'));
    } finally {
      setDetecting(false);
    }
  };

  const togglePause = async (item: Row) => {
    try {
      await recurringService.toggleRecurringExpense(item.id);
      await load();
      flash(item.active ? `${item.description} is paused. It no longer counts in what goes out.`
        : `${item.description} counts again.`);
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t change status. Try again in a moment.'));
    }
  };

  const remove = async (item: Row) => {
    if (!window.confirm('Delete this recurring transaction?')) return;
    try {
      await recurringService.deleteRecurringExpense(item.id);
      await load();
      flash('Recurring transaction deleted.');
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t delete that recurring transaction. Try again in a moment.'));
    }
  };

  const fromPattern = async (key: string) => {
    try {
      await recurringService.createFromPattern(key);
      setPatterns((p) => (p ?? []).filter((x) => x.pattern_key !== key));
      await load();
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t create that recurring transaction. Try again in a moment.'));
    }
  };
  const ignorePattern = async (key: string) => {
    try {
      await recurringService.ignorePattern(key);
      setPatterns((p) => (p ?? []).filter((x) => x.pattern_key !== key));
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t ignore that pattern. Try again in a moment.'));
    }
  };

  const money = (n: number, code?: string | null, signed = false) => formatMoney(n, { currency: code || currency, signed });
  const frequencyLabel = (f: string) => ({
    daily: 'Daily', weekly: 'Weekly',
    biweekly: 'Every two weeks', monthly: 'Monthly',
    quarterly: 'Every three months', yearly: 'Yearly',
  } as Record<string, string>)[f] ?? f;

  /* Sections are the server's (`section`); the order inside "Going out" is the server's next date (paused last). */
  const sections = useMemo(() => {
    const by = (s: string) => rows.filter((r) => (r.section ?? (r.transaction_type === 'income' ? 'in'
      : r.frequency === 'yearly' ? 'yearly' : 'out')) === s);
    const byNext = (a: Row, b: Row) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return (a.next_date ?? '9999').localeCompare(b.next_date ?? '9999') || a.description.localeCompare(b.description);
    };
    return { out: by('out').sort(byNext), in: by('in').sort(byNext), yearly: by('yearly').sort(byNext) };
  }, [rows]);

  const accountName = (id?: number) => (accounts.length > 1 && id ? accounts.find((a) => a.id === id)?.name : undefined);

  const row = (item: Row, index: number) => {
    const category = item.category_id ? categories.get(item.category_id) : undefined;
    const isIn = item.transaction_type === 'income';
    const monthly = item.monthly_amount;
    const kindLabel = item.spending_type ? GROUP_LABELS[item.spending_type] : null;
    const parts: React.ReactNode[] = [];
    if (item.section === 'yearly') {
      parts.push(money(item.amount, item.currency_code));
      if (monthly != null) parts.push(`about ${money(monthly)} a month`);
    } else {
      parts.push(frequencyLabel(item.frequency));
      if (item.frequency !== 'monthly' && monthly != null) {
        parts.push(`about ${money(monthly)} a month`);
      }
      const account = accountName(item.account_id);
      if (account) parts.push(<Data key="acct">{account}</Data>);
      if (kindLabel) parts.push(kindLabel);
    }
    if (!item.active) parts.unshift('Paused');
    const subtitle = parts.map((p, i) => <React.Fragment key={i}>{i > 0 ? ' · ' : ''}{p}</React.Fragment>);
    return (
      <ListRow
        key={item.id}
        index={index}
        data-testid="recurring-row"
        icon={category ? <CategoryGlyph icon={category.icon} iconKey={category.icon_key} size={19} />
          : item.section === 'yearly' ? <CalendarClock size={19} strokeWidth={1.75} /> : <Repeat size={19} strokeWidth={1.75} />}
        title={item.description}
        subtitle={<span className={item.active ? undefined : 'fp-muted'}>{subtitle}</span>}
        meta={item.section === 'yearly' ? undefined : (item.active ? nextLabel(item.next_date) ?? '' : '')}
        amount={<span style={{ color: isIn ? 'var(--amount-income)' : 'var(--text-primary)', opacity: item.active ? 1 : 0.6 }}>
          {money(isIn ? item.amount : -item.amount, item.currency_code, isIn)}
        </span>}
        footer={item.section === 'yearly' && item.active && monthly != null ? (
          <p className="fp-rec-setaside">{`Set aside ${money(monthly)} a month and it is already there when it arrives.`}</p>
        ) : undefined}
        menu={<RowMenu label={`Options for ${item.description}`} items={[
          { key: 'edit', label: 'Edit', icon: <Pencil size={16} aria-hidden="true" />,
            onSelect: () => setFormFor(item) },
          item.active
            ? { key: 'pause', label: 'Pause', icon: <PauseCircle size={16} aria-hidden="true" />,
              onSelect: () => { void togglePause(item); } }
            : { key: 'resume', label: 'Resume', icon: <PlayCircle size={16} aria-hidden="true" />,
              onSelect: () => { void togglePause(item); } },
          { key: 'delete', label: 'Delete', destructive: true,
            icon: <Trash2 size={16} aria-hidden="true" />, onSelect: () => { void remove(item); } },
        ]} />}
      />
    );
  };

  if (!loaded) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading recurring transactions...'} />
      </div>
    );
  }

  const out = summary?.going_out_monthly;
  // ONE fixed-share figure on this page: the lesson's (server `fixed_share`), never this list's own percent.
  const fixed = summary?.fixed_share ?? null;
  const shareLine = !summary ? null
    : fixed == null
      ? (sections.out.length + sections.yearly.length > 0 ? 'Add your pay as money coming in, and finPal shows how much of it this takes.' : null)
      : fixed.percent >= 100
        ? `Your fixed costs are more than the ${money(fixed.income)} that came in last month.`
        : `Your fixed costs are ${fixed.percent}% of the ${money(fixed.income)} that came in last month. The other ${100 - fixed.percent}% is still yours to decide.`;

  const empty = rows.length === 0;

  return (
    <QuietEntrance.Provider value={quietEntrance}>
      <div className="fp-page">
        <div className="page-container">
          <PageHero
            data-testid="recurring-hero"
            ridge="recurring"
            title={'Recurring'}
            pill={'Every month, roughly'}
            answer={<Swap key={`${out ?? 'none'}-${fixed?.percent ?? 'none'}`}>
              <div className="fp-hero-big">
                <span className="fp-hero-big__figure" data-testid="recurring-going-out">{out != null ? money(out) : '—'}</span>
                <span className="fp-hero-big__label">{'goes out on its own each month'}</span>
              </div>
              {shareLine && <p className="fp-hero-line" data-testid="recurring-share">{shareLine}</p>}
            </Swap>}
            action={<button type="button" className="fp-hero-btn" onClick={() => setFormFor('new')}>
              <Plus size={18} aria-hidden="true" /> {'Add a repeating payment'}
            </button>}
          />
          <TransactionsTabs />

          <PageToolbar guide="recurring" scope={'What arrives every month before you decide anything. This is the ground you stand on.'}>
            <button type="button" className="fp-pager__btn mk-press" onClick={() => void detect()} disabled={detecting}
              data-testid="recurring-detect">
              <Search size={16} aria-hidden="true" style={{ marginRight: 6, verticalAlign: '-3px' }} />
              {detecting ? 'Detecting...' : 'Find repeating payments'}
            </button>
          </PageToolbar>

          <WhyCard screen="recurring" />

          {error && <div role="alert" className="fp-inline-error">{error}</div>}
          {note && <p role="status" className="fp-list-foot" style={{ marginTop: 0 }}>{note}</p>}

          {patterns && patterns.length > 0 && (
            <Surface title={`Detected Patterns (${patterns.length})`}
              titleId="rec-found" className="fp-rec-found" data-testid="recurring-found">
              <p className="fp-surface__meta" style={{ margin: '0 0 6px' }}>{'We found these recurring transaction patterns. Create automatic recurring transactions or ignore them.'}</p>
              <ul className="fp-list">
                {patterns.map((p, i) => (
                  <ListRow key={p.pattern_key} index={i}
                    icon={<Repeat size={19} strokeWidth={1.75} />}
                    title={p.description}
                    subtitle={`${frequencyLabel(p.frequency)} · ${(p.occurrences === 1 ? 'seen once' : `seen ${p.occurrences} times`)}`}
                    amount={money(p.amount)}
                    footer={<div className="fp-rec-found__acts">
                      <button type="button" className="fp-pager__btn mk-press" onClick={() => void fromPattern(p.pattern_key)}>
                        {'Add it'}
                      </button>
                      <button type="button" className="fp-text-btn" onClick={() => void ignorePattern(p.pattern_key)}>
                        {'Not a repeating payment'}
                      </button>
                    </div>}
                  />
                ))}
              </ul>
            </Surface>
          )}

          {empty ? (
            <Surface className="fp-empty" data-testid="recurring-empty">
              <Repeat size={28} strokeWidth={1.5} aria-hidden="true" />
              {/* The toolbar's "Find repeating payments" is right above: one control, not two. */}
              <p>{'Nothing repeating yet. Rent, bills and pay that arrive on their own go here, and finPal can find them in your transactions.'}</p>
            </Surface>
          ) : (
            <div className="fp-rec-grid">
              <Surface title={'Going out'} titleId="rec-out" data-testid="recurring-out"
                meta={sections.out.length > 0 ? (sections.out.length === 1 ? `${sections.out.length} payment, by next date` : `${sections.out.length} payments, by next date`) : undefined}>
                {sections.out.length === 0
                  ? <p className="fp-empty-line">{'No repeating payments going out yet.'}</p>
                  : <ul className="fp-list"><ListPresence>{sections.out.map(row)}</ListPresence></ul>}
                {summary && summary.unconvertible.length > 0 && (
                  <p className="fp-height-rule">{'Not counted, because finPal cannot turn their schedule into a monthly figure:'}{' '}
                    <Data>{summary.unconvertible.join(', ')}</Data>.</p>
                )}
              </Surface>
              <div className="fp-rec-side">
                <Surface title={'Coming in'} titleId="rec-in" data-testid="recurring-in">
                  {sections.in.length === 0
                    ? <p className="fp-rec-hint">{'Nothing recorded as coming in on its own yet. Add your pay so finPal can measure against it.'}</p>
                    : <ul className="fp-list"><ListPresence>{sections.in.map(row)}</ListPresence></ul>}
                </Surface>
                {sections.yearly.length > 0 && (
                  <Surface title={'Once a year'} titleId="rec-year" data-testid="recurring-yearly">
                    <ul className="fp-list"><ListPresence>{sections.yearly.map(row)}</ListPresence></ul>
                  </Surface>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {formFor && (
        <RecurringFormModal
          item={formFor === 'new' ? null : formFor}
          onClose={() => setFormFor(null)}
          onSaved={() => { setFormFor(null); void load(); }}
          onError={setError}
        />
      )}
    </QuietEntrance.Provider>
  );
};

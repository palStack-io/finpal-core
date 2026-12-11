import { formatDate } from '../utils/formatDate';
import { Data } from './common/Data';
import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Power, PowerOff, Zap, AlertCircle, Check, Play, Tag, Search, FileText, Wallet, ArrowDownUp } from 'lucide-react';
import { FkActions, FkMore, FkRow, FkRows } from './forms/kit';
import { transactionRulesApi, TransactionRule, CreateRuleData, type RuleActivity, type RuleState } from '../services/api/transactionRules';
import { categoriesApi, Category } from '../services/api/categories';
import { accountService, Account } from '../services/accountService';
import { Modal } from './Modal';
import { apiErrorMessage } from '../utils/apiError';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { Swap } from '../motion';
import { PageHero } from './PageHero';
import { PageToolbar } from './PageToolbar';
import { Surface } from './common/Surface';
import { ListRow } from './list/ListRow';
import { RowMenu } from './list/RowMenu';
import { PageSkeleton } from './PageSkeleton';

const TYPE_LABELS: Record<string, string> = { expense: 'Expense', income: 'Income', transfer: 'Transfer' };

/**
 * Rules, revamp Wave 3 (2026-11-20, mockup W3-Rules): the hero answers "how many of my rules matched something this
 * month", from the SERVER (`GET /transaction-rules/activity`: this month's real transactions, read without moving any
 * counter). Then one row per rule (core has no Rules lesson screen yet): Working this month, Waiting (folded behind
 * "Show all N"), Paused. Edit, pause and delete sit in each row's ⋯; priority lives in the form only. "Apply to all"
 * is still here, as a quiet button under the hero. If the activity call fails, every rule is still listed, with no state.
 */
export const TransactionRules: React.FC = () => {
  // The page names its own surface and nothing more; the server owns which acts a `rules` mutation can move.
  useSurfaceCoins('rules');
  const [rules, setRules] = useState<TransactionRule[]>([]);
  const [activity, setActivity] = useState<RuleActivity | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [editingRule, setEditingRule] = useState<TransactionRule | null>(null);
  const [applyingRules, setApplyingRules] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showWaiting, setShowWaiting] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [rulesData, categoriesData, accountsData, activityData] = await Promise.all([
        transactionRulesApi.getAll(),
        categoriesApi.getAll().catch(() => ({ categories: [] })),
        accountService.getAccounts().catch(() => []),
        transactionRulesApi.activity().catch(() => null),
      ]);
      setRules(rulesData.rules);
      setCategories(categoriesData.categories || []);
      setAccounts(accountsData || []);
      setActivity(activityData);
      setError(null);
    } catch (err: any) {
      setError(apiErrorMessage(err, 'We couldn\'t load your rules. Try again in a moment.'));
    } finally {
      setLoading(false);
    }
  };

  const handleToggleActive = async (rule: TransactionRule) => {
    try {
      await transactionRulesApi.update(rule.id, { active: !rule.active });
      loadData();
    } catch (err: any) {
      setError(apiErrorMessage(err, 'We couldn\'t change that rule. Try again in a moment.'));
    }
  };

  const handleDelete = async (ruleId: number) => {
    if (!window.confirm('Delete this rule?')) return;
    try {
      await transactionRulesApi.delete(ruleId);
      loadData();
    } catch (err: any) {
      setError(apiErrorMessage(err, 'We couldn\'t delete that rule. Try again in a moment.'));
    }
  };

  const handleEdit = (rule: TransactionRule) => {
    setEditingRule(rule);
    setShowAddPanel(true);
  };

  const handleClosePanel = () => {
    setShowAddPanel(false);
    setEditingRule(null);
  };

  const handleSuccess = () => {
    handleClosePanel();
    loadData();
  };

  const handleBulkApply = async () => {
    if (!window.confirm('This will apply all active rules to your existing transactions. This may update categories for many transactions. Continue?')) return;
    try {
      setApplyingRules(true);
      setError(null);
      const result = await transactionRulesApi.bulkApply();
      if (result.success) {
        setSuccessMessage(`Rules applied to ${result.transactions_updated} of ${result.transactions_processed} transactions.`);
        setTimeout(() => setSuccessMessage(null), 5000);
        loadData();
      } else {
        setError(result.error || 'We couldn\'t apply your rules. Try again in a moment.');
      }
    } catch (err: any) {
      setError(apiErrorMessage(err, 'We couldn\'t apply your rules. Try again in a moment.'));
    } finally {
      setApplyingRules(false);
    }
  };

  if (loading) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading rules...'} />
      </div>
    );
  }

  const stateOf = new Map((activity?.rules ?? []).map((r) => [r.id, r]));
  const group = (state: RuleState) => rules.filter((r) => stateOf.get(r.id)?.state === state);
  const working = activity ? group('working') : [];
  const waiting = activity ? group('waiting') : [];
  const paused = activity ? group('paused') : [];
  // A rule the server did not report (created a moment ago, or no activity at all) is listed plainly.
  const unreported = rules.filter((r) => !stateOf.has(r.id));
  const monthName = activity ? formatDate(new Date(`${activity.window.start}T12:00:00`), { month: 'long' }) : '';

  const ruleTarget = (rule: TransactionRule) => [rule.auto_category, rule.auto_account, rule.auto_transaction_type
    ? TYPE_LABELS[rule.auto_transaction_type] ?? rule.auto_transaction_type : null].filter(Boolean).join(' · ');

  const row = (rule: TransactionRule, index: number) => {
    const act = stateOf.get(rule.id);
    const subtitle = act?.state === 'working'
      ? `Matched ${act.matched} this month`
      : act?.state === 'paused'
        ? 'Paused, matches nothing'
        : act?.state === 'waiting' ? 'No matches yet' : undefined;
    const target = ruleTarget(rule);
    return (
      <ListRow
        key={rule.id}
        index={index}
        data-testid={`rule-row-${rule.id}`}
        icon={rule.active ? <Zap size={18} /> : <PowerOff size={18} />}
        title={<Data>{rule.name}</Data>}
        subtitle={target ? <>{target}{subtitle ? <span className="fp-list-row__sep" aria-hidden="true">{' · '}</span> : null}{subtitle}</> : subtitle}
        amount={act?.state === 'working'
          ? <span className="fp-rule-count" aria-hidden="true">{act.matched.toLocaleString()}</span> : undefined}
        onOpen={() => handleEdit(rule)}
        openLabel={`Edit ${rule.name}`}
        menu={<RowMenu
          label={`Options for ${rule.name}`}
          items={[
            { key: 'edit', label: 'Edit', icon: <Edit2 size={16} aria-hidden="true" />, onSelect: () => handleEdit(rule) },
            { key: 'toggle', label: rule.active ? 'Pause' : 'Turn on',
              icon: rule.active ? <PowerOff size={16} aria-hidden="true" /> : <Power size={16} aria-hidden="true" />,
              onSelect: () => handleToggleActive(rule) },
            { key: 'delete', label: 'Delete', icon: <Trash2 size={16} aria-hidden="true" />, destructive: true,
              onSelect: () => handleDelete(rule.id) },
          ]}
        />}
      />
    );
  };

  const heroAnswer = activity ? (
    <Swap key={`${activity.window.start}-${activity.counts.working}-${activity.matched_transactions}`}>
      <div className="fp-hero-big">
        <span className="fp-hero-big__figure">{activity.counts.working.toLocaleString()}</span>
        <span className="fp-hero-big__label">
          {`${activity.counts.working === 1 ? 'rule' : 'rules'} matched ${activity.matched_transactions.toLocaleString()} ${activity.matched_transactions === 1 ? 'transaction' : 'transactions'} this month`}
        </span>
      </div>
      <p className="fp-hero-line">
        {activity.counts.waiting > 0
          ? (activity.counts.waiting === 1 ? 'The other rule waits quietly until something matches.' : `The other ${activity.counts.waiting} wait quietly until something matches.`)
          : 'Each rule is one less thing to sort by hand.'}
      </p>
    </Swap>
  ) : (
    <p className="fp-hero-line">{'Teach finPal once and it sorts the same thing for ever.'}</p>
  );

  return (
    <div className="fp-page">
      <div className="page-container">
        <PageHero
          data-testid="rules-hero"
          ridge="rules"
          title={'Rules'}
          pill={activity ? `${monthName} so far` : (rules.length === 1 ? `${rules.length} rule` : `${rules.length} rules`)}
          answer={heroAnswer}
          action={<button type="button" className="fp-hero-btn mk-press" onClick={() => setShowAddPanel(true)}>
            <Plus size={18} aria-hidden="true" /> {'New rule'}
          </button>}
        />
        <PageToolbar guide="rules" scope={<span>{(rules.length === 1 ? `${rules.length} rule` : `${rules.length} rules`)}</span>}>
          <button type="button" className="fp-tool-btn mk-press" onClick={handleBulkApply}
            disabled={applyingRules || rules.length === 0} aria-busy={applyingRules || undefined}>
            <Play size={16} aria-hidden="true" />
            {applyingRules ? 'Applying...' : 'Run on all transactions'}
          </button>
        </PageToolbar>

        {successMessage && <p className="fp-inline-note" role="status">{successMessage}</p>}
        {error && <div className="fp-inline-error" role="alert">{error}</div>}

        {rules.length === 0 ? (
          <Surface data-testid="rules-empty">
            <div className="fp-empty">
              <p>{'No rules yet. Start with one transaction you often sort the same way.'}</p>
              <button type="button" className="fp-text-btn" onClick={() => setShowAddPanel(true)}>{'New rule'}</button>
            </div>
          </Surface>
        ) : (
          <div className="fp-rules">
            {working.length > 0 && (
              <Surface title={'Working this month'} titleId="rules-working-title"
                meta={(working.length === 1 ? `${working.length} rule` : `${working.length} rules`)} data-testid="rules-working">
                <ul className="fp-list">{working.map(row)}</ul>
              </Surface>
            )}
            {waiting.length > 0 && (
              <Surface title={'Waiting'} titleId="rules-waiting-title"
                meta={(waiting.length === 1 ? `${waiting.length} rule` : `${waiting.length} rules`)} data-testid="rules-waiting">
                <p className="fp-surface__lead">{'No matches yet this month. They stay out of your way until a transaction fits.'}</p>
                {showWaiting ? (
                  <ul className="fp-list">{waiting.map(row)}</ul>
                ) : (
                  <button type="button" className="fp-text-btn" aria-expanded={false} onClick={() => setShowWaiting(true)}>
                    {(waiting.length === 1 ? `Show the ${waiting.length} waiting rule` : `Show all ${waiting.length}`)}
                  </button>
                )}
              </Surface>
            )}
            {paused.length > 0 && (
              <Surface title={'Paused'} titleId="rules-paused-title"
                meta={(paused.length === 1 ? `${paused.length} rule` : `${paused.length} rules`)} data-testid="rules-paused">
                <ul className="fp-list">{paused.map(row)}</ul>
              </Surface>
            )}
            {unreported.length > 0 && (
              <Surface title={activity ? 'Just added' : 'Your rules'} titleId="rules-all-title"
                data-testid="rules-all">
                <ul className="fp-list">{unreported.map(row)}</ul>
              </Surface>
            )}
          </div>
        )}

        <Modal
          isOpen={showAddPanel}
          onClose={handleClosePanel}
          title={editingRule ? 'Edit Rule' : 'Add New Rule'}
          maxWidth="700px"
        >
          <RuleForm
            rule={editingRule}
            categories={categories}
            accounts={accounts}
            onSuccess={handleSuccess}
            onCancel={handleClosePanel}
          />
        </Modal>
      </div>
    </div>
  );
};

// Rule Form Component
interface RuleFormProps {
  rule?: TransactionRule | null;
  /** Fields to start a NEW rule with ("Make a rule" from a transaction, a budget or a category, Harun 2026-11-21). */
  initial?: Partial<CreateRuleData>;
  categories: Category[];
  accounts: Account[];
  onSuccess: () => void;
  onCancel: () => void;
}

export const RuleForm: React.FC<RuleFormProps> = ({ rule, initial, categories, accounts, onSuccess, onCancel }) => {
  const [formData, setFormData] = useState<CreateRuleData>({
    name: rule?.name || '',
    pattern: rule?.pattern || '',
    pattern_field: rule?.pattern_field || 'description',
    is_regex: rule?.is_regex || false,
    case_sensitive: rule?.case_sensitive || false,
    amount_min: rule?.amount_min,
    amount_max: rule?.amount_max,
    transaction_type_filter: rule?.transaction_type_filter,
    auto_category_id: rule?.auto_category_id,
    auto_account_id: rule?.auto_account_id,
    auto_transaction_type: rule?.auto_transaction_type,
    auto_tags: rule?.auto_tags || [],
    auto_notes: rule?.auto_notes || '',
    priority: rule?.priority || 50,
    active: rule?.active !== undefined ? rule.active : true,
    ...(rule ? {} : initial),
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;

    let finalValue: any = value;
    if (type === 'checkbox') {
      finalValue = checked;
    } else if (type === 'number') {
      finalValue = value === '' ? undefined : parseFloat(value);
    } else if (value === '') {
      finalValue = undefined;
    }

    setFormData(prev => ({
      ...prev,
      [name]: finalValue
    }));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      if (!formData.name.trim()) {
        throw new Error('Rule name is required');
      }
      if (!formData.pattern.trim()) {
        throw new Error('Pattern is required');
      }

      if (rule) {
        await transactionRulesApi.update(rule.id, formData);
      } else {
        await transactionRulesApi.create(formData);
      }

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
      }, 1000);
    } catch (err: any) {
      // The server's named reason first. axios always populates `err.message`
      // with "Request failed with status code 400", so reading it first meant a
      // 400's `error` was never reachable — every other catch in this file
      // already has this order. The two `throw new Error` checks above carry no
      // `response`, so they still fall through to `err.message`.
      setError(apiErrorMessage(err, 'We couldn\'t save that rule. Try again in a moment.'));
    } finally {
      setIsSubmitting(false);
    }
  };



  return (
    <form onSubmit={handleSubmit} className="fk-form">
      {success && (
        <div style={{ padding: '16px', background: 'rgba(134, 239, 172, 0.1)', border: '1px solid rgba(134, 239, 172, 0.3)', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Check size={20} style={{ color: 'var(--g-ink)' }} />
          <p style={{ color: 'var(--g-ink)', margin: 0 }}>{'Rule saved.'}</p>
        </div>
      )}

      {error && (
        <div className="fp-error-banner">
          <AlertCircle size={20} style={{ color: 'var(--re-ink)' }} />
          <p style={{ color: 'var(--re-ink)', margin: 0 }}>{error}</p>
        </div>
      )}

      <FkRows>
        <FkRow icon={<Tag size={15} />} green label={'Rule Name *'} htmlFor="rule-name">
          <input id="rule-name" type="text" name="name" value={formData.name} onChange={handleChange}
            placeholder={'e.g., Netflix Auto-Categorization'} required disabled={isSubmitting} className="fk-row-control is-text" />
        </FkRow>
        <FkRow icon={<Search size={15} />} label={'Pattern to Match *'} htmlFor="rule-pattern">
          <input id="rule-pattern" type="text" name="pattern" value={formData.pattern} onChange={handleChange}
            placeholder={'e.g., starbucks, netflix, amazon'} required disabled={isSubmitting} className="fk-row-control is-text" />
        </FkRow>
        <FkRow icon={<FileText size={15} />} label={'Match Field'} htmlFor="rule-pattern_field">
          <select id="rule-pattern_field" name="pattern_field" value={formData.pattern_field} onChange={handleChange} disabled={isSubmitting} className="fk-row-control">
            <option value="description">{'Transaction Description/Name'}</option>
            <option value="amount">{'Amount'}</option>
          </select>
        </FkRow>
      </FkRows>

      <div>
        <span className="fk-amount-label" style={{ marginBottom: 8 }}>{'Actions to Apply'}</span>
        <FkRows>
          <FkRow icon={<Tag size={15} />} label={'Auto-assign Category'} htmlFor="rule-auto_category_id">
            <select id="rule-auto_category_id" name="auto_category_id" value={formData.auto_category_id || ''} onChange={handleChange} disabled={isSubmitting} className="fk-row-control">
              <option value="">{'None'}</option>
              {categories.map(cat => (
                <option key={cat.id} value={cat.id} translate="no">{cat.name}</option>
              ))}
            </select>
          </FkRow>
          <FkRow icon={<Wallet size={15} />} label={'Auto-assign Account'} htmlFor="rule-auto_account_id">
            <select id="rule-auto_account_id" name="auto_account_id" value={formData.auto_account_id || ''} onChange={handleChange} disabled={isSubmitting} className="fk-row-control">
              <option value="">{'None'}</option>
              {accounts.map(acc => (
                <option key={acc.id} value={acc.id} translate="no">{acc.name}</option>
              ))}
            </select>
          </FkRow>
          <FkRow icon={<ArrowDownUp size={15} />} label={'Auto-assign Type'} htmlFor="rule-auto_transaction_type">
            <select id="rule-auto_transaction_type" name="auto_transaction_type" value={formData.auto_transaction_type || ''} onChange={handleChange} disabled={isSubmitting} className="fk-row-control">
              <option value="">{'None'}</option>
              <option value="expense">{'Expense'}</option>
              <option value="income">{'Income'}</option>
              <option value="transfer">{'Transfer'}</option>
            </select>
          </FkRow>
        </FkRows>
      </div>

      <FkMore
        id="rule-more" title={'Advanced Matching'}
        defaultOpen={!!rule && (rule.is_regex || rule.case_sensitive || rule.amount_min != null || rule.amount_max != null || !!rule.transaction_type_filter || !rule.active)}
        summary={formData.active ? 'Rule is Active' : undefined}
      >
        <FkRows>
          <label className="fk-check-row">
            <input type="checkbox" name="is_regex" checked={formData.is_regex} onChange={handleChange} disabled={isSubmitting} />
            {'Use Regular Expression'}
          </label>
          <label className="fk-check-row">
            <input type="checkbox" name="case_sensitive" checked={formData.case_sensitive} onChange={handleChange} disabled={isSubmitting} />
            {'Case Sensitive'}
          </label>
          <label className="fk-check-row">
            <input type="checkbox" name="active" checked={formData.active} onChange={handleChange} disabled={isSubmitting} />
            {'Rule is Active'}
          </label>
        </FkRows>
        <FkRows>
          <FkRow label={'Minimum Amount'} htmlFor="rule-amount_min">
            <input id="rule-amount_min" type="number" step="0.01" name="amount_min" value={formData.amount_min || ''} onChange={handleChange}
              placeholder="10.00" disabled={isSubmitting} className="fk-row-control" inputMode="decimal" />
          </FkRow>
          <FkRow label={'Maximum Amount'} htmlFor="rule-amount_max">
            <input id="rule-amount_max" type="number" step="0.01" name="amount_max" value={formData.amount_max || ''} onChange={handleChange}
              placeholder="100.00" disabled={isSubmitting} className="fk-row-control" inputMode="decimal" />
          </FkRow>
          <FkRow label={'Transaction Type Filter'} htmlFor="rule-transaction_type_filter">
            <select id="rule-transaction_type_filter" name="transaction_type_filter" value={formData.transaction_type_filter || ''} onChange={handleChange} disabled={isSubmitting} className="fk-row-control">
              <option value="">{'All Types'}</option>
              <option value="expense">{'Expense Only'}</option>
              <option value="income">{'Income Only'}</option>
              <option value="transfer">{'Transfer Only'}</option>
            </select>
          </FkRow>
          <FkRow label={'Priority (higher = runs first)'} htmlFor="rule-priority">
            <input id="rule-priority" type="number" name="priority" value={formData.priority} onChange={handleChange} disabled={isSubmitting} className="fk-row-control" />
          </FkRow>
        </FkRows>
      </FkMore>

      <FkActions
        cancelLabel={'Cancel'} onCancel={onCancel} busy={isSubmitting}
        submitLabel={isSubmitting ? 'Saving...' : (rule ? 'Update Rule' : 'Create Rule')}
      />
    </form>
  );
};

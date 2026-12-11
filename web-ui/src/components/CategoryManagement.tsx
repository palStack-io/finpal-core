import { Data } from './common/Data';
import React, { useState, useEffect, useMemo } from 'react';
import { Pencil, Plus, Search, Trash2, Wand2 } from 'lucide-react';
import { categoriesApi, type Category, type CategorySummary } from '../services/api/categories';
import { Modal } from './Modal';
import { apiErrorMessage } from '../utils/apiError';
import { formatMoney } from '../styles/money';
import { useAuthStore } from '../store/authStore';
import { formatDate } from '../utils/formatDate';
import { GROUP_LABELS, UNSORTED_LABEL, type SpendingType } from '../utils/spendingGroups';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { CategoryGlyph, categoryLucide } from './CategoryGlyph';
import { PageHero } from './PageHero';
import { PageToolbar } from './PageToolbar';
import { WhyCard } from '../modules/learnpal/WhyCard';
import { Surface } from './common/Surface';
import { ListRow } from './list/ListRow';
import { RowMenu } from './list/RowMenu';
import { PageSkeleton } from './PageSkeleton';
import { ListPresence, QuietEntrance, useFirstVisitThisSession } from '../motion';
import { CategoryTransactionsPanel } from './categories/CategoryTransactionsPanel';
import { MakeRuleModal, type RuleSeed } from './rules/MakeRuleModal';

/**
 * Where the "Hide these" choice for the suggested-categories panel lives (#125). A per-user
 * UI preference with no meaning to the API, so it stays in the browser rather than becoming
 * a `users` column — which on a default deploy `create_all()` would not add to an existing
 * install anyway (D-121).
 */
const SUGGESTIONS_DISMISSED_KEY = 'finpal.categorySuggestions.dismissed';

// Category icons mapping. Keyed on stored category NAMES (data), so not copy.
// i18n-ignore-start
const categoryIcons: Record<string, string> = {
  'Food & Dining': '🍔',
  'Transportation': '🚗',
  'Entertainment': '🎬',
  'Shopping': '🛍️',
  'Utilities': '⚡',
  'Healthcare': '🏥',
  'Housing': '🏠',
  'Income': '💰',
  'Savings': '🐷',
  'Travel': '✈️',
  'Education': '📚',
  'Fitness': '💪',
  'Groceries': '🛒',
  'Coffee & Tea': '☕',
  'Restaurants': '🍽️',
  'Gas': '⛽',
  'Parking': '🅿️',
  'Public Transit': '🚌',
  'Movies': '🎥',
  'Concerts': '🎵',
  'Gaming': '🎮',
  'Clothing': '👕',
  'Electronics': '📱',
  'Home Decor': '🏡',
};
// i18n-ignore-end

const categoryColors = [
  'var(--accent-blue)', 'var(--brand-green-glow)', 'var(--accent-red)', 'var(--accent-yellow)',
  '#8b5cf6', '#ec4899', '#14b8a6', '#f97316',
  '#06b6d4', '#84cc16', '#a855f7', '#eab308'
];

interface CategoryFormProps {
  category: Category | null;
  parentCategories: Category[];
  onSuccess: () => void;
  onCancel: () => void;
}

const CategoryForm: React.FC<CategoryFormProps> = ({ category, parentCategories, onSuccess, onCancel }) => {
  const [formData, setFormData] = useState({
    name: category?.name || '',
    icon: category?.icon || '📁',
    color: category?.color || 'var(--accent-blue)',
    parent_id: category?.parent_id || ''
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      const data: any = {
        name: formData.name,
        icon: formData.icon,
        color: formData.color,
      };

      if (formData.parent_id) {
        data.parent_id = parseInt(String(formData.parent_id), 10);
      }

      if (category?.id) {
        await categoriesApi.update(category.id, data);
      } else {
        await categoriesApi.create(data);
      }

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
      }, 1000);
    } catch (err: any) {
      setError(apiErrorMessage(err, 'We couldn\'t save that category. Try again in a moment.'));
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {/* No heading here: the Modal around this form already titles it (modal audit 2026-11-18, M-05). */}

      {error && (
        <div style={{
          padding: '12px',
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '8px',
          color: 'var(--re-ink)',
          marginBottom: '16px',
          fontSize: '14px'
        }}>
          {error}
        </div>
      )}

      {success && (
        <div style={{
          padding: '12px',
          background: 'rgba(34, 197, 94, 0.1)',
          border: '1px solid rgba(34, 197, 94, 0.3)',
          borderRadius: '8px',
          color: 'var(--brand-green-glow)',
          marginBottom: '16px',
          fontSize: '14px'
        }}>
          {category?.id ? 'Category updated.' : 'Category added.'}
        </div>
      )}

      <div style={{ marginBottom: '20px' }}>
        <label style={fieldLabelStyle}>
          {'Category Name *'}
        </label>
        <input
          type="text"
          name="name"
          value={formData.name}
          onChange={handleChange}
          placeholder={'e.g., Food & Dining'}
          required
          style={{
            width: '100%',
            padding: '12px',
            background: 'var(--input-bg)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            outline: 'none'
          }}
        />
      </div>

      {!category?.parent_id && (
        <div style={{ marginBottom: '20px' }}>
          <label style={fieldLabelStyle}>
            {'Parent Category (optional)'}
          </label>
          <select
            name="parent_id"
            value={formData.parent_id}
            onChange={handleChange}
            style={{
              width: '100%',
              padding: '12px',
              // Room for the chevron — see FINPAL-28.
              paddingRight: '38px',
              backgroundColor: 'var(--input-bg)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '8px',
              color: 'var(--text-primary)',
              fontSize: '14px',
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            <option value="" style={secondaryBgStyle}>{'None - This is a main category'}</option>
            {parentCategories.map(cat => (
              <option key={cat.id} value={cat.id} style={secondaryBgStyle} translate="no">
                {cat.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div style={{ marginBottom: '20px' }}>
        <label style={fieldLabelStyle}>
          {'Icon'}
        </label>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
          {/* *** AN EMOJI IS NOT AN ACCESSIBLE NAME. *** axe reported the whole
              grid as `button-name`: a screen reader announced every swatch as
              "button". The label uses the icon's NAME rather than the glyph,
              because "Use the Groceries icon" is a thing somebody can act on and
              a read-aloud emoji is not. `aria-pressed` carries the selected
              state, which until now the coloured border said only visually. */}
          {Object.entries(categoryIcons).slice(0, 12).map(([name, icon]) => (
            <button
              key={icon}
              type="button"
              aria-label={`Use the ${name} icon`}
              /* The same icon whether the server sent its key or its emoji (Wave 0: `icon_key`). */
              aria-pressed={formData.icon === icon || (categoryLucide(formData.icon) !== null
                && categoryLucide(formData.icon) === categoryLucide(icon))}
              onClick={() => setFormData(prev => ({ ...prev, icon }))}
              style={{
                width: '48px',
                height: '48px',
                background: formData.icon === icon ? 'rgba(34, 197, 94, 0.2)' : 'var(--input-bg)',
                border: formData.icon === icon ? '2px solid #22c55e' : '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '8px',
                fontSize: '24px',
                cursor: 'pointer',
                transition: 'var(--t-ui)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title={name}
            >
              <CategoryGlyph icon={icon} size={22} />
            </button>
          ))}
        </div>
        <input
          type="text"
          name="icon"
          value={formData.icon}
          onChange={handleChange}
          placeholder={'Or enter custom emoji'}
          maxLength={2}
          style={{
            width: '100%',
            padding: '12px',
            background: 'var(--input-bg)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            outline: 'none'
          }}
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={fieldLabelStyle}>
          {'Color'}
        </label>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
          {categoryColors.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setFormData(prev => ({ ...prev, color }))}
              style={{
                width: '40px',
                height: '40px',
                background: color,
                border: formData.color === color ? '3px solid white' : '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: '8px',
                cursor: 'pointer',
                transition: 'var(--t-ui)'
              }}
            />
          ))}
        </div>
        <input
          type="color"
          name="color"
          value={formData.color}
          onChange={handleChange}
          style={{
            width: '100%',
            height: '48px',
            background: 'var(--input-bg)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '8px',
            cursor: 'pointer'
          }}
        />
      </div>

      <div style={{ display: 'flex', gap: '12px', paddingTop: '20px', borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
        <button
          type="submit"
          style={{
            flex: 1,
            padding: '12px 24px',
            background: '#15803d',
            border: 'none',
            borderRadius: '8px',
            /* White, not `--text-primary`: a filled green button's label sits on
               the brand green in BOTH themes while `--text-primary` flips with the
               page, so one theme always loses -- 2.83:1 light, 4.32:1 dark, against
               4.5. White is 5.02:1 on the gradient's first stop. D-103. */
            color: 'white',
            fontSize: '14px',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'var(--t-ui)'
          }}
        >
          {category?.id ? 'Update Category' : 'Create Category'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: '12px 24px',
            background: 'rgba(255, 255, 255, 0.1)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'var(--t-ui)'
          }}
        >
          {'Cancel'}
        </button>
      </div>
    </form>
  );
};

const secondaryBgStyle: React.CSSProperties = { background: 'var(--bg-secondary)' };
const fieldLabelStyle: React.CSSProperties = { display: 'block', color: 'var(--text-secondary)', fontSize: '14px', fontWeight: '500', marginBottom: '8px' };

type Kind = SpendingType | null;
const COLUMNS: SpendingType[] = ['fixed', 'flexible', 'non_monthly'];
/** The drop target and fold key of the Not sorted list. */
const UNSORTED_DROP = 'unsorted';

/**
 * Categories, rebuilt for Wave 2 of the revamp (Harun approved the mockup `W2-Categories`, 2026-11-20).
 *
 *   hero         how much of what came in this month is already decided (fixed), and the fixed / flexible /
 *                non-monthly split of what went out, as one stacked bar: every percent is the SERVER's
 *                (`GET /categories/summary`); the one action, "New category"
 *   toolbar      the "?", and a search over the names
 *   lesson slot  the `categories` screen's lesson (fixed-share) when the server has one
 *   working area three columns, Fixed / Flexible / Non-monthly, each category with what went out in it this month (the
 *                server's figure); categories nothing went out in fold under "N more"; then "Not sorted yet"
 *
 * *** CHANGING A CATEGORY'S KIND NEVER NEEDS A MOUSE. *** Each row's ⋯ holds the kind as a segmented control (and
 * edit, add a subcategory, delete). Dragging a row onto a column does the same, as a shortcut only.
 *
 * Two windows on one page are named apart: the hero says "November so far"; the lesson line names its own month.
 */
export const CategoryManagement: React.FC = () => {
  const { user } = useAuthStore();
  const currency = user?.default_currency_code || 'USD';
  useSurfaceCoins('categories');
  const quietEntrance = !useFirstVisitThisSession('categories');
  const [categories, setCategories] = useState<Category[]>([]);
  const [summary, setSummary] = useState<CategorySummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  /* Filters (Harun 2026-11-21: "categories page needs various filters"): which kind, spending or not, and the order. */
  const [kindFilter, setKindFilter] = useState<'all' | SpendingType | 'none'>('all');
  const [spendFilter, setSpendFilter] = useState<'all' | 'spent' | 'quiet'>('all');
  const [sortBy, setSortBy] = useState<'amount' | 'name'>('amount');
  /** The category whose transactions are open in the side panel (a click on its row). */
  const [openCategory, setOpenCategory] = useState<{ id: number; name: string } | null>(null);
  /** "Make a rule for this category" from a row's ⋯ (Harun 2026-11-21). */
  const [ruleSeed, setRuleSeed] = useState<RuleSeed | null>(null);
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [openFolds, setOpenFolds] = useState<Record<string, boolean>>({});
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState<boolean>(() => {
    try { return localStorage.getItem(SUGGESTIONS_DISMISSED_KEY) === 'true'; } catch { return false; }
  });

  const load = async () => {
    try {
      const [cats, sum] = await Promise.all([
        categoriesApi.getAll(),
        // An older server has no summary: the page still lists and sorts, without the figures.
        Promise.resolve().then(() => categoriesApi.summary()).catch(() => null),
      ]);
      setCategories(cats.categories || []);
      setSummary(sum);
      setError(null);
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t load your categories just now. Try again in a moment.'));
    } finally {
      setLoaded(true);
    }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const figures = useMemo(() => new Map((summary?.categories ?? []).map((r) => [r.id, r])), [summary]);

  /* The kind each category shows: the server's (own, else its parent's); a category the server left out is income. */
  const kindOf = (c: Category): Kind | 'income' => {
    const f = figures.get(c.id);
    if (summary && !f) return 'income';
    return f ? f.kind : (c.spending_type ?? null);
  };

  const setKind = async (c: Category, next: Kind) => {
    try {
      await categoriesApi.update(c.id, { spending_type: next });
      await load();
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t save that. Try again in a moment.'));
    }
  };

  const handleDelete = async (c: Category) => {
    if (!window.confirm('Delete this category? This action cannot be undone.')) return;
    try {
      await categoriesApi.delete(c.id);
      await load();
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'We couldn\'t delete that category. Check whether it has transactions, then try again.'));
    }
  };

  const openForm = (c: Category | null) => { setEditingCategory(c); setShowAddPanel(true); };
  const closeForm = () => { setShowAddPanel(false); setEditingCategory(null); };

  const query = searchTerm.trim().toLowerCase();
  const spentIn = (c: Category) => (figures.get(c.id)?.amount ?? 0) > 0;
  const visible = categories.filter((c) => kindOf(c) !== 'income' && (!query || c.name.toLowerCase().includes(query))
    && (spendFilter === 'all' || (spendFilter === 'spent' ? spentIn(c) : !spentIn(c))));
  const filtering = Boolean(query) || spendFilter !== 'all';
  const showKind = (k: Kind) => kindFilter === 'all' || kindFilter === (k ?? 'none');
  const parentCategories = categories.filter((c) => !c.parent_id);
  const money = (n: number) => formatMoney(n, { currency: summary?.currency || currency });
  const monthName = summary ? formatDate(new Date(`${summary.window.end}T12:00:00`), { month: 'long' }) : '';

  const kindLabel = (k: Kind) => (k ? GROUP_LABELS[k] : UNSORTED_LABEL);
  const blurb: Record<SpendingType, string> = {
    get fixed() { return 'Already decided each month'; },
    get flexible() { return 'The part you can move'; },
    get non_monthly() { return 'Set aside for later'; },
  };

  const row = (c: Category, index: number) => {
    const f = figures.get(c.id);
    const parent = c.parent_id ? byId.get(c.parent_id) : undefined;
    const kind = kindOf(c) as Kind;
    return (
      <ListRow
        key={c.id}
        index={index}
        data-testid="category-row"
        icon={<CategoryGlyph icon={c.icon} iconKey={c.icon_key} size={19} />}
        title={<span draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); e.dataTransfer.effectAllowed = 'move'; }}>
          <Data>{c.name}</Data></span>}
        subtitle={parent ? (f?.inherited
          ? `In ${parent.name}, sorted with it`
          : `In ${parent.name}`) : undefined}
        amount={f ? money(f.amount) : ''}
        onOpen={() => setOpenCategory({ id: c.id, name: c.name })}
        openLabel={`Open the transactions in ${c.name}`}
        menu={<RowMenu label={`Options for ${c.name}`} items={[
          { key: 'edit', label: 'Edit Category', icon: <Pencil size={16} aria-hidden="true" />,
            onSelect: () => openForm(c) },
          ...(!c.parent_id ? [{ key: 'sub', label: 'Add Subcategory',
            icon: <Plus size={16} aria-hidden="true" />,
            onSelect: () => openForm({ id: 0, name: '', icon: 'folder', color: 'var(--accent-blue)', parent_id: c.id, is_system: false }) }] : []),
          { key: 'rule', label: 'Make a rule for this category', icon: <Wand2 size={16} aria-hidden="true" />,
            onSelect: () => setRuleSeed({ categoryId: c.id, name: c.name }) },
          ...(!c.is_system ? [{ key: 'delete', label: 'Delete category', destructive: true,
            icon: <Trash2 size={16} aria-hidden="true" />, onSelect: () => { void handleDelete(c); } }] : []),
        ]}>
          <div className="fp-seg fp-seg--stack" role="group" aria-label={`Kind of spending for ${c.name}`}>
            {[...COLUMNS, null].map((k) => (
              <button key={k ?? UNSORTED_DROP} type="button" className="fp-seg__item mk-press" aria-pressed={kind === k}
                onClick={() => { if (kind !== k) void setKind(c, k); }}>
                {kindLabel(k)}
              </button>
            ))}
          </div>
        </RowMenu>}
      />
    );
  };

  /* One column (or the Not sorted list): the categories something went out in, biggest first (the server's amounts),
     then the rest folded with their count. Search shows every match unfolded. */
  const column = (k: Kind) => {
    const key = k ?? UNSORTED_DROP;
    const mine = visible.filter((c) => kindOf(c) === k);
    const byName = (a: Category, b: Category) => a.name.localeCompare(b.name);
    const spent = mine.filter((c) => (figures.get(c.id)?.amount ?? 0) > 0)
      .sort(sortBy === 'name' ? byName : (a, b) => (figures.get(b.id)?.amount ?? 0) - (figures.get(a.id)?.amount ?? 0));
    const rest = mine.filter((c) => !spent.includes(c)).sort(byName);
    // Never fold a whole column away: on a new account nothing has gone out yet, and these are its only controls.
    const open = filtering || openFolds[key] || spent.length === 0;
    return { key, mine, spent, rest, open };
  };

  const dropProps = (k: Kind) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDropTarget(k ?? UNSORTED_DROP); },
    onDragLeave: () => setDropTarget(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropTarget(null);
      const c = byId.get(Number(e.dataTransfer.getData('text/plain')));
      if (c && kindOf(c) !== k) void setKind(c, k);
    },
  });

  const body = (k: Kind) => {
    const col = column(k);
    return (
      <>
        {col.spent.length === 0 && col.rest.length === 0 ? (
          <p className="fp-cat-none">{'No categories here yet.'}</p>
        ) : (
          <ul className="fp-list"><ListPresence>{col.spent.map(row)}</ListPresence>
            {col.open && col.rest.map((c, i) => row(c, col.spent.length + i))}</ul>
        )}
        {col.rest.length > 0 && col.spent.length > 0 && !filtering && (
          <button type="button" className="fp-text-btn" aria-expanded={col.open} data-testid="category-fold"
            onClick={() => setOpenFolds((o) => ({ ...o, [col.key]: !o[col.key] }))}>
            {col.open ? 'Show fewer'
              : `${col.rest.length} more with nothing in ${monthName}`}
          </button>
        )}
      </>
    );
  };

  const existingNames = new Set(categories.map((c) => (c.name || '').trim().toLowerCase()));
  const unusedSuggestions = Object.entries(categoryIcons).filter(([name]) => !existingNames.has(name.trim().toLowerCase()));
  const dismissSuggestions = () => {
    try { localStorage.setItem(SUGGESTIONS_DISMISSED_KEY, 'true'); } catch { /* the choice lasts this visit */ }
    setSuggestionsDismissed(true);
  };

  if (!loaded) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading categories...'} />
      </div>
    );
  }

  const g = summary?.groups;
  const fixedShare = g?.fixed.share_of_income;
  const notSorted = column(null);

  return (
    <QuietEntrance.Provider value={quietEntrance}>
      <div className="fp-page">
        <div className="page-container">
          <PageHero
            data-testid="categories-hero"
            ridge="categories"
            title={'Categories'}
            pill={summary ? `${monthName} so far` : undefined}
            answer={g ? (
              <div className="fp-cat-hero">
                <div className="fp-hero-big">
                  {fixedShare != null ? (
                    <>
                      <span className="fp-hero-big__figure" data-testid="categories-fixed-share">{fixedShare}%</span>
                      <span className="fp-hero-big__label">{'of what came in is already decided (fixed)'}</span>
                    </>
                  ) : (
                    <>
                      <span className="fp-hero-big__figure" data-testid="categories-fixed-amount">{money(g.fixed.amount)}</span>
                      <span className="fp-hero-big__label">{'is fixed so far this month'}</span>
                    </>
                  )}
                </div>
                {g.fixed.share_of_spending != null ? (
                  <div className="fp-cat-split" data-testid="categories-split">
                    <span className="fp-cat-split__track" aria-hidden="true">
                      {COLUMNS.map((k) => (
                        <i key={k} className="fp-cat-split__seg" data-kind={k} style={{ flexGrow: g[k].share_of_spending ?? 0 }} />
                      ))}
                    </span>
                    <span className="fp-cat-split__legend">
                      {`Of what went out: Fixed ${g.fixed.share_of_spending ?? 0}% · Flexible ${g.flexible.share_of_spending ?? 0}% · Non-monthly ${g.non_monthly.share_of_spending ?? 0}%`}
                    </span>
                  </div>
                ) : (
                  <p className="fp-hero-line">{'Nothing has gone out in a sorted category yet this month.'}</p>
                )}
              </div>
            ) : undefined}
            action={<button type="button" className="fp-hero-btn" onClick={() => openForm(null)}>
              <Plus size={18} aria-hidden="true" /> {'New category'}
            </button>}
          />

          <PageToolbar guide="categories"
            scope={summary && summary.not_sorted.count > 0
              ? (summary.not_sorted.count === 1 ? `${summary.not_sorted.count} category not sorted yet` : `${summary.not_sorted.count} categories not sorted yet`) : undefined}>
            <label className="fp-search fp-search--compact">
              <Search size={18} aria-hidden="true" />
              <span className="sr-only">{'Find a category'}</span>
              <input type="search" value={searchTerm} placeholder={'Find a category'}
                onChange={(e) => setSearchTerm(e.target.value)} />
            </label>
          </PageToolbar>

          <div className="fp-cat-filters" data-testid="category-filters">
            <div className="fp-seg" role="group" aria-label={'Which kind'}>
              {(['all', ...COLUMNS, 'none'] as Array<'all' | SpendingType | 'none'>).map((k) => (
                <button key={k} type="button" className="fp-seg__item mk-press" aria-pressed={kindFilter === k} onClick={() => setKindFilter(k)}>
                  {k === 'all' ? 'All' : k === 'none' ? 'Not sorted yet' : GROUP_LABELS[k]}
                </button>
              ))}
            </div>
            <div className="fp-seg" role="group" aria-label={'Spending'}>
              {(['all', 'spent', 'quiet'] as const).map((k) => (
                <button key={k} type="button" className="fp-seg__item mk-press" aria-pressed={spendFilter === k} onClick={() => setSpendFilter(k)}>
                  {k === 'all' ? 'Any' : k === 'spent' ? `Spent in ${monthName}` : 'Nothing yet'}
                </button>
              ))}
            </div>
            <label className="fp-cat-filters__sort">
              <span>{'Order'}</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'amount' | 'name')}>
                <option value="amount">{'Biggest first'}</option>
                <option value="name">{'A to Z'}</option>
              </select>
            </label>
          </div>

          <WhyCard screen="categories" />

          {error && <div role="alert" className="fp-inline-error">{error}</div>}

          <div className="fp-cat-cols">
            {COLUMNS.filter((k) => showKind(k)).map((k) => (
              <Surface key={k} title={GROUP_LABELS[k]} titleId={`cat-col-${k}`} data-testid={`categories-col-${k}`}
                meta={g ? money(g[k].amount) : undefined}
                className={dropTarget === k ? 'fp-cat-col is-drop' : 'fp-cat-col'} {...dropProps(k)}>
                <p className="fp-cat-col__blurb">{blurb[k]}</p>
                {body(k)}
              </Surface>
            ))}
          </div>

          {notSorted.mine.length > 0 && showKind(null) && (
            <Surface title={'Not sorted yet'} titleId="cat-col-none" data-testid="categories-col-none"
              meta={summary && summary.not_sorted.amount > 0 ? money(summary.not_sorted.amount) : undefined}
              className={dropTarget === UNSORTED_DROP ? 'fp-cat-col fp-cat-unsorted is-drop' : 'fp-cat-col fp-cat-unsorted'}
              {...dropProps(null)}>
              <p className="fp-cat-col__blurb">{'Give each one a kind, and Budgets can show the part you can still change.'}</p>
              {body(null)}
            </Surface>
          )}
          <p className="fp-list-foot">{'Change a category\'s kind from its ⋯ menu, or drag it onto a column.'}</p>

          {!suggestionsDismissed && unusedSuggestions.length > 0 && (
            <Surface quiet title={'Suggested Categories'} titleId="cat-ideas"
              meta={<button type="button" className="fp-text-btn" onClick={dismissSuggestions}
                title={'Stop showing suggested categories'}>
                {'Hide these'}</button>}>
              <div className="fp-cat-ideas">
                {unusedSuggestions.map(([name, icon]) => (
                  <button key={name} type="button" className="fp-chip-btn mk-press"
                    onClick={() => openForm({ id: 0, name, icon, color: categoryColors[0], is_system: false })}>
                    <CategoryGlyph icon={icon} size={16} /> <span translate="no">{name}</span>
                  </button>
                ))}
              </div>
            </Surface>
          )}
        </div>
      </div>

      <MakeRuleModal seed={ruleSeed} onClose={() => setRuleSeed(null)} />
      <CategoryTransactionsPanel category={openCategory} currency={summary?.currency || currency}
        month={summary ? { start: summary.window.start, end: summary.window.end } : null}
        onClose={() => setOpenCategory(null)} />

      <Modal
        isOpen={showAddPanel}
        onClose={closeForm}
        title={editingCategory?.id ? 'Edit Category'
          : editingCategory?.parent_id ? 'Add Subcategory'
            : 'Add Category'}
        maxWidth="600px"
      >
        <CategoryForm
          category={editingCategory}
          parentCategories={parentCategories}
          onSuccess={() => { closeForm(); void load(); }}
          onCancel={closeForm}
        />
      </Modal>
    </QuietEntrance.Provider>
  );
};

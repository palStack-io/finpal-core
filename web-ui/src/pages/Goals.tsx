import { Data, ServerCopy } from '../components/common/Data';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CalendarDays, Loader2, Pencil, Plus, Target, Trash2, Users } from 'lucide-react';
import { FkActions, FkAmount, FkRow, FkRows, FkTiles } from '../components/forms/kit';
import { useAuthStore } from '../store/authStore';
import { formatMoney } from '../styles/money';
import { formatDate } from '../utils/formatDate';
import { goalFigures } from '../utils/goalFigures';
import { goalTrackingLabel } from '../utils/goalTracking';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { WhyCard } from '../modules/learnpal/WhyCard';
import { Surface } from '../components/common/Surface';
import { RowMenu } from '../components/list/RowMenu';
import { MiniPeak } from '../components/goals/MiniPeak';
import { GoalRange } from '../components/dashboard/GoalRange';
import EmptyRange from '../components/dashboard/EmptyRange';
import { useEverest } from '../contexts/CoinAwardContext';
import {
  UNMEASURED_SUBLINE, peakColorVar, peakElevation, peakEyebrow, peakHardestLine,
  peakSubline, peakSummitLine,
} from '../utils/peakCopy';
import { GoalAccountsControl } from '../components/goals/GoalAccountsControl';
import { SlidePanel } from '../components/SlidePanel';
import { learnpalService } from '../modules/learnpal/service';
import { useNavigate } from 'react-router-dom';
import { GoalStrip } from '../modules/learnpal/GoalStrip';
import { RangeHiddenNote, rangeIsHiddenByChoice } from '../modules/learnpal/RangeHiddenNote';
import type { LearnRange, RangeStrip } from '../types/learnpal';
import { goalService, type GoalsSummary } from '../services/goalService';
import { accountService, type Account } from '../services/accountService';
import type { Goal, GoalContribution } from '../types/goal';
import { useToast } from '../contexts/ToastContext';
import { apiErrorMessage } from '../utils/apiError';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { GoalSuggestions } from '../components/goals/GoalSuggestions';
import { BufferCalculator } from '../components/goals/BufferCalculator';
import { SinkingCalculator } from '../components/goals/SinkingCalculator';
import { DebtMethodStep } from '../components/goals/DebtMethodStep';
import { DebtPlanStatus } from '../components/goals/DebtPlanStatus';
import {
  GOAL_KIND_OPTIONS, storedKind, type GoalKindChoice,
} from '../utils/goalKinds';
import { Count, FillBar, QuietEntrance, useFirstVisitThisSession } from '../motion';

/**
 * Goals (core catch-up Task 8): the range in the hero with the server's three totals (`GET /goals?summary=1`), one
 * summit-list row per climb with its mini mountain (`MiniPeak`, sized by `peak.size`, marked at `progress`), the
 * summits reached folded under their own line, and the height rule.
 *
 * Ported from finpal-premium f42f57a: web-ui/src/pages/Goals.tsx, English, without goal sharing, the plan day, the
 * automatic transfer, the milestone ticks or the small-win line (hosted only; core's server has none of them).
 *
 * *** THE PERCENTAGE ON THIS PAGE IS THE SERVER'S. *** `goal.progress`,
 * `goal.direction` and `goal.current_amount` arrive computed and are rendered as
 * they arrive. Deriving any of them here is D-101's shape -- web-ui and mobile
 * spent months disagreeing about the same figure because each worked it out, and a
 * green typecheck was reassuring the whole time.
 *
 * The one thing this page does compute is the *width of a bar*, which is a
 * presentation decision: `progress` is deliberately unclamped by the server, so an
 * overshoot is real information and the bar is what has to stop at 100%.
 */


const mutedSmallStyle: React.CSSProperties = {
  color: 'var(--text-muted)', fontSize: '14px',
};

/* Inline, not a class. *** TAILWIND IS GONE AND A CLASS THAT MATCHES NO RULE
   RENDERS SILENTLY UNSTYLED (D-60). *** The first draft of this page used
   `fp-button-primary`, `fp-icon-button` and `fp-link-button`; none of the three
   exists anywhere in the stylesheets, so all three would have resolved to nothing
   and looked like plain browser buttons. `cssClassesAreDefined.test.ts` catches
   that now, and it caught this. A named role class would be the right home for
   these shells once a SECOND page needs them -- inventing one for a single caller
   is how a rule nothing references drifts from what the app renders. */
const primaryButtonStyle: React.CSSProperties = {
  padding: '10px 20px', background: 'var(--brand-main-green)', border: 'none',
  borderRadius: '10px', color: 'white', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px',
};

const secondaryButtonStyle: React.CSSProperties = {
  padding: '10px 20px', background: 'transparent',
  border: '1px solid var(--border-light)', borderRadius: '10px',
  color: 'var(--text-secondary)', fontWeight: 600, cursor: 'pointer',
  fontSize: '15px',
};


/* `--g-ink`, not `--brand-main-green`. *** THE CONTRAST WALK CAUGHT THIS AND IT IS
   THE SECOND HALF OF D-103's LESSON. *** `--brand-main-green` is #15803d in BOTH
   themes, which reads 4.87:1 on the light page and 3.22:1 on the dark one -- a
   fail. `--g-ink` is the token that THEMES for exactly this job: #166534 light,
   #5fce8b dark, ~7:1 either way. Measure a colour, never match it. */
const linkButtonStyle: React.CSSProperties = {
  padding: 0, background: 'none', border: 'none', color: 'var(--g-ink)',
  cursor: 'pointer', fontSize: '14px', textDecoration: 'underline',
};

/**
 * A goal's bar, capped at 100%.
 *
 * Green for accumulate, blue for paydown -- semantic accents, deliberately not
 * variablized, because they read on both themes. Red is not used: being behind on
 * a savings goal is not an error state, and colouring it like one would make the
 * page nag.
 */
/**
 * *** THE BAR IS THE SCALE'S COLOUR, AND THE COLOUR IS THE NEVER-COMPARE RULE. ***
 * `cost` (monthly interest) and `build` (distance remaining) share no unit, so
 * clay and forest are what stop the two being read against each other -- which
 * means no caption has to say so.
 *
 * Was blue `#3b82f6` for a paydown and `#22c55e` for everything else. The peak
 * variables are theme-aware BECAUSE THEY HAD TO BE: measured against the dark
 * card (#16241A) the mockup's clay is 3.12:1 and its forest 3.22:1 -- large-text
 * only -- so shipping the mockup's literals would have put two AA failures on
 * the eyebrow that states the rule. See `finpal-theme.css`.
 *
 * A goal with NO `peak` (a backend older than mountains) keeps the old colours
 * exactly, because that card must be unchanged.
 */
const progressBarColor = (goal: Goal): string => {
  if (goal.status === 'achieved') return '#22c55e';
  if (goal.peak) return peakColorVar(goal.peak);
  return goal.direction === 'paydown' ? '#3b82f6' : '#22c55e';
};

/** A percentage for display. The server's number, only rounded. */

const percentLabel = (progress: number): string => `${Math.round(progress * 100)}%`;

/**
 * Who put money toward a linked goal (core's own `GET /goals/<id>/contributions`, kept from core's earlier Goals
 * page; hosted finPal shows its deposits list instead). Loaded on request, inside the row's Details.
 */
const GoalContributions: React.FC<{ goal: Goal }> = ({ goal }) => {
  const [contributions, setContributions] = useState<GoalContribution[] | null>(null);
  const [loading, setLoading] = useState(false);
  const toggle = async () => {
    if (contributions !== null) { setContributions(null); return; }
    setLoading(true);
    try {
      setContributions((await goalService.getContributions(goal.id)).contributions);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div style={{ marginTop: 12 }}>
      <button type="button" onClick={toggle} style={linkButtonStyle}>
        {contributions === null ? 'Who contributed?' : 'Hide contributions'}
      </button>
      {loading && <Loader2 size={14} className="animate-spin" />}
      {contributions !== null && (
        contributions.length === 0
          // An empty list, never a row reading $0.00: a zero beside a name reads as a measurement.
          ? <p style={mutedSmallStyle}>No contributions recorded yet. Add one when you move money toward this goal.</p>
          : (
            <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
              {contributions.map((row) => (
                <li key={row.user_id} style={{
                  display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13,
                  color: 'var(--text-secondary)',
                }}>
                  <span>
                    {row.display_name}
                    {/* Shown, not dropped: an imported row credits the importer rather than the payer. */}
                    {row.imported && (
                      <span style={{ ...mutedSmallStyle, marginLeft: 6 }}
                        title="Some of these rows were imported, so they are credited to whoever imported them rather than to whoever paid.">
                        (includes imported rows)
                      </span>
                    )}
                  </span>
                  <span>{formatMoney(row.amount, { currency: goal.currency_code })}</span>
                </li>
              ))}
            </ul>
          )
      )}
    </div>
  );
};

interface GoalRowProps {
  goal: Goal;
  /**
   * *** OPTIONAL BECAUSE learnPal IS OPTIONAL. *** `undefined` means the module
   * is off (or the range has not loaded), and the card must then look exactly as
   * it does without learnPal -- no strip, no border, nothing. Same discipline as
   * `peak` being absent from the payload.
   */
  strip?: RangeStrip;
  /** Opens the shared slide-in panel in edit mode. */
  onEdit: (goal: Goal) => void;
  onArchive: (goal: Goal) => void;
  onDelete: (goal: Goal) => void;
  /** B12. Every account the caller can see; the server re-checks visibility. */
  accounts: Account[];
  /** Refetch, rather than patching local state: the server owns these figures. */
  onAccountsChanged: () => void | Promise<void>;
}

const GoalRow: React.FC<GoalRowProps & { onNew: () => void }> = ({
  goal, strip, onEdit, onArchive, onDelete, accounts, onAccountsChanged, onNew,
}) => {
  void onDelete; void accounts; // delete lives in the edit panel's two-step confirm; accounts in its control
  // Research wave 5 (4d): real progress from the first dollar. Any real progress is at least a visible sliver
  // (presentation only: the label still says exactly what is in).
  const rawWidth = Math.min(100, Math.max(0, goal.progress * 100));
  const barWidth = goal.progress > 0 ? Math.max(rawWidth, 1.5) : rawWidth;
  const figures = goalFigures(goal, (amount) => formatMoney(amount, { currency: goal.currency_code }));
  const peak = goal.peak;
  // The summit note reads the WATERMARK, never the current band.
  const cleared = goal.status === 'achieved';
  const summitLine = peak && cleared ? peakSummitLine(peak) : null;
  const hardestLine = peak && cleared ? peakHardestLine(peak) : null;
  const editable = goal.status !== 'archived';

  const menu = editable ? (
    <RowMenu label={`Options for ${goal.name}`} items={[
      { key: 'edit', label: `Edit ${goal.name}`, icon: <Pencil size={16} aria-hidden="true" />,
        onSelect: () => onEdit(goal) },
      { key: 'archive', label: `Archive ${goal.name}`, icon: <Archive size={16} aria-hidden="true" />,
        onSelect: () => onArchive(goal) },
    ]} />
  ) : null;

  const pills = (
    <>
      {goal.scope === 'household' && (
        <span className="fp-goal-pill" title={'Shared with everyone in your household'}>
          <Users size={12} aria-hidden="true" /> {'Shared'}
        </span>
      )}
      {goal.status === 'archived' && <span className="fp-goal-pill">{'Archived'}</span>}
    </>
  );

  /* *** A CALM SUMMIT CARD (brief: celebrations are quiet; mockup W1-Goals). *** A reached goal says so once, in green
     ink, with its summit note (the watermark) and the next step, and no bar: there is nothing left to climb. */
  if (cleared) {
    return (
      <article className="fp-goal-row fp-goal-row--summit" data-testid={`goal-${goal.id}`}>
        <div className="fp-goal-card__head">
          <div className="fp-goal-card__text">
            <h2 className="fp-goal-card__name" translate="no">{goal.name}</h2>
            <p className="fp-goal-card__summit-label">{'Summit reached'} {pills}</p>
          </div>
          <MiniPeak goal={goal} />
          {menu}
        </div>
        <p className="fp-goal-card__sentence">
          {summitLine
            ? (peak?.hardest_mountain?.summit_note ? <ServerCopy>{summitLine}</ServerCopy> : summitLine)
            : `${figures.primary}, all of it. That one is yours to spend, or to roll into the next climb.`}
          {hardestLine && <span className="fp-goal-card__quiet">{' · '}<ServerCopy>{hardestLine}</ServerCopy></span>}
        </p>
        <div className="fp-goal-card__actions">
          <button type="button" className="fp-text-btn" onClick={onNew}>{'Start a new climb'}</button>
        </div>
      </article>
    );
  }

  return (
    <article
      className="fp-goal-row"
      data-testid={`goal-${goal.id}`}
      /* A progressive enhancement for a mouse: a click on the card opens the editor; the ⋯ is the keyboard path, and
         a click on any control inside the card is left to that control. */
      style={{ cursor: editable ? 'pointer' : undefined }}
      onClick={(event) => {
        if (!editable) return;
        const target = event.target as HTMLElement;
        if (target.closest('button, a, input, select, textarea, label, summary, details, [role="group"]')) return;
        onEdit(goal);
      }}
    >
      {/* GOALS OPTION A, "SUMMIT LIST" (Harun 2026-11-21, "love the summit A"): one row per goal, the essentials only
          (peak, name, progress, amount, menu); everything else a goal carries sits in its Details fold, nothing lost. */}
      <div className="fp-goal-row__main">
        <span className="fp-goal-row__peak"><MiniPeak goal={goal} /></span>
        <div className="fp-goal-row__text">
          <h2 className="fp-goal-card__name" translate="no">{goal.name}</h2>
          <p className="fp-goal-card__sub">
            {peak && <span style={{ color: peakColorVar(peak), fontWeight: 600 }}>{peakEyebrow(peak)}</span>}
            {peak && ' · '}
            {/* B12: names every linked account (`goalTrackingLabel`, duplicated in mobile on purpose). */}
            <span>{goalTrackingLabel(goal)}</span>
            {pills}
          </p>
          {/* The mountain this goal is, with its checked fact (Harun 2026-11-21: "in goals we do tell them some facts
              about the mountain they climb"; the summit-list redesign had dropped it). Server copy, verbatim. */}
          {peak?.mountain?.fact && (
            <p className="fp-goal-row__fact" data-testid={`goal-fact-${goal.id}`}>
              <b translate="no">{peak.mountain.name} · {peakElevation(peak.mountain.elevation_m)}.</b>{' '}
              <ServerCopy>{peak.mountain.fact}</ServerCopy>
            </p>
          )}
        </div>
        <div className="fp-goal-progress fp-goal-row__progress">
          <div className="fp-goal-bar">
            <div
              className="fp-goal-bar__track"
              role="progressbar"
              aria-valuenow={Math.round(goal.progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${goal.name} progress`}
            >
              <FillBar value={barWidth / 100} style={{ background: progressBarColor(goal) }} />
            </div>
          </div>
          <div className="fp-goal-card__line">
            {/* The server's percentage, rounded for display and nothing else. */}
            <span className="fp-goal-card__pct">{goal.progress > 0 && goal.progress < 0.005 ? 'Started' : percentLabel(goal.progress)}</span>
            <span>{goal.target_date ? `by ${formatDate(goal.target_date)}` : ''}</span>
          </div>
        </div>
        {/* D-179: the phrasing follows `direction` ("X of Y" or "X still to pay"), from `goalFigures`. */}
        <p className="fp-goal-card__figures fp-goal-row__figures">
          <b>{figures.primary}</b>
          {figures.separator !== null && <span>{`${figures.separator} ${figures.secondary}`}</span>}
        </p>
        <span className="fp-goal-row__menu">{menu}</span>
      </div>

      <details className="fp-goal-row__more">
        <summary>{'Details'}</summary>
        <div className="fp-goal-row__more-body">
          {/* The mountain in words: its name, real elevation and what is left (or the rate to ask for). */}
          {peak && (
            <p className="fp-goal-card__quiet" style={{ fontStyle: peak.unmeasured ? 'italic' : undefined }}>
              {peak.unmeasured ? UNMEASURED_SUBLINE : peakSubline(peak, (amount) => formatMoney(amount, { currency: goal.currency_code }))}
            </p>
          )}
          {/* The percentage counts from where the goal started; say so when something was already there (rule 9). */}
          {goal.direction === 'accumulate' && goal.start_amount > 0 && goal.current_amount > goal.start_amount && (
            <p className="fp-goal-card__quiet" data-testid={`goal-added-${goal.id}`}>
              {`${formatMoney(goal.current_amount - goal.start_amount, { currency: goal.currency_code })} added since you began`}
            </p>
          )}
          {strip && <GoalStrip strip={strip} goalId={goal.id} />}
          {goal.direction === 'paydown' && goal.status !== 'archived' && (
            <DebtPlanStatus currency={goal.currency_code} onChangePlan={() => onEdit(goal)} />
          )}
          {goal.account_id !== null && <GoalContributions goal={goal} />}
        </div>
      </details>
    </article>
  );
};

export const Goals: React.FC = () => {
  // Goals is where `has_a_goal` is earned. The page names its surface and
  // nothing more; the server owns which acts a goals mutation can move.
  useSurfaceCoins('goals');
  const { user } = useAuthStore();
  const { showToast } = useToast();
  const [goals, setGoals] = useState<Goal[]>([]);
  /** The hero's three totals, from the server (null on an older server: the hero then shows only its line). */
  const [summary, setSummary] = useState<GoalsSummary | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  /**
   * *** `null` MEANS learnPal IS NOT INSTALLED, AND THAT IS NOT AN ERROR. ***
   * The service resolves 404 to null rather than throwing, so a deployment that
   * does not run learnPal gets the goals page it always had -- no banner, no
   * strips -- instead of a red error on a page that works.
   */
  const [range, setRange] = useState<LearnRange | null>(null);
  const navigate = useNavigate();
  // Two-step delete: this holds the id awaiting confirmation, never a boolean,
  // so a confirm left armed on one goal cannot apply to the next one opened.
  const [confirmingDelete, setConfirmingDelete] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [accountIds, setAccountIds] = useState<number[]>([]);
  const [targetAmount, setTargetAmount] = useState('');
  const [scope, setScope] = useState<'personal' | 'household'>('personal');
  /* *** THE FORM NEVER ASKED WHAT KIND OF GOAL THIS WAS. *** It defaulted to
     `savings` on the server, so every goal made through this UI — including
     the ones paying a card off — was recorded as savings. The arithmetic
     survived because `direction` is derived from the amounts, which is
     precisely why it went unnoticed. It is the FIRST field now, because it
     decides what the rest of the form shows. */
  const [kind, setKind] = useState<GoalKindChoice>('buffer');
  const [targetDate, setTargetDate] = useState('');

  const currency = user?.default_currency_code || 'USD';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fetchedList, fetchedAccounts, fetchedRange] = await Promise.all([
        goalService.getGoalsWithSummary(),
        // Only to populate the link picker. A failure here must not hide the goals.
        accountService.getAccounts().catch(() => [] as Account[]),
        /*
         * *** learnPal MUST NOT BE ABLE TO BREAK THE GOALS PAGE. *** The service
         * already resolves a 404 to `null` (module off), and this `catch`
         * covers the rest: a 500 from the range, a timeout, anything. Goals are
         * CORE and the mountains on the cards come from the goal payload, so a
         * learnPal failure costs the banner and the strips and nothing else.
         */
        learnpalService.getRange().catch(() => null),
      ]);

      const fetchedGoals = fetchedList.goals;
      setSummary(fetchedList.summary);
      setGoals(fetchedGoals);
      setAccounts(fetchedAccounts);
      setRange(fetchedRange);
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn\'t load your goals just now. Try again in a minute.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const active = useMemo(() => goals.filter((g) => g.status !== 'archived'), [goals]);
  const archived = useMemo(() => goals.filter((g) => g.status === 'archived'), [goals]);

  /**
   * *** NULL MEANS CREATE; A NUMBER MEANS EDIT. *** One panel, two modes, so the
   * two forms cannot drift apart the way a duplicated one would.
   */
  /**
   * *** CALL IT AS `() => openCreate()`, NEVER AS `onClick={openCreate}`. ***
   * A default parameter applies only when the argument is ABSENT, and a React
   * click handler always supplies one — so the bare reference would pass the
   * MouseEvent in as the kind and the panel would open on no valid choice.
   */
  const openCreate = (choice: GoalKindChoice = 'buffer') => {
    setEditingId(null);
    setName(''); setAccountIds([]); setTargetAmount(''); setTargetDate('');
    setScope('personal'); setFormError(null);
    /* A suggestion opens the panel with its own kind already chosen — that is
       what makes the one-line suggestion part of this flow rather than a
       competing card. */
    setKind(choice);
    setShowForm(true);
  };

  const openEdit = (goal: Goal) => {
    setEditingId(goal.id);
    setName(goal.name);
    setScope(goal.scope);
    setTargetAmount(String(goal.target_amount));
    // `<input type="date">` wants YYYY-MM-DD and the payload may carry a full
    // timestamp; an unsliced value renders the field EMPTY, silently losing a
    // date the user never touched.
    setTargetDate(goal.target_date ? goal.target_date.slice(0, 10) : '');
    setAccountIds([]);
    setFormError(null);
    setShowForm(true);
  };

  const closePanel = () => {
    setShowForm(false);
    setEditingId(null);
    setConfirmingDelete(null);
    setFormError(null);
  };

  /*
   * The panel STAYS OPEN after an account change, unlike a save. Adding two
   * cards is one task, and closing the panel between them would make it two --
   * and the control is showing a list the reload is about to refresh, which is
   * the reason to reload rather than patch local state.
   */
  const onAccountsChangedInPanel = async () => {
    await load();
  };

  const handleDeleteFromPanel = async () => {
    if (editingId === null) return;
    setSaving(true);
    setFormError(null);
    try {
      await goalService.deleteGoal(editingId);
      closePanel();
      await load();
    } catch (err) {
      setFormError(apiErrorMessage(err, 'We couldn\'t delete this goal. Try again in a moment.'));
      setConfirmingDelete(null);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (editingId === null) return;
    setSaving(true);
    setFormError(null);
    try {
      /*
       * *** ONLY WHAT THE SERVER WILL ACTUALLY APPLY. *** `PUT /goals/<id>`
       * refuses `account_ids` and silently ignores `account_id`, because either
       * would rewrite the denominator of a percentage already shown to the user.
       * `start_amount` is likewise the server's snapshot. Sending any of them
       * would be a payload whose values are discarded — so they are not sent,
       * and the panel does not offer them on an edit.
       */
      await goalService.updateGoal(editingId, {
        name,
        scope,
        target_amount: Number(targetAmount),
        target_date: targetDate === '' ? null : targetDate,
      });
      closePanel();
      await load();
    } catch (err) {
      setFormError(apiErrorMessage(err, 'We couldn\'t save this goal. Try again in a moment.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      // `start_amount` is NOT sent for a linked goal, and the server would ignore it
      // anyway: the snapshot is taken from the balance the server reads, which is the
      // whole reason a linked goal's progress cannot be inflated.
      await goalService.createGoal({
        name,
        scope,
        /*
         * *** `account_ids`, AND AN EMPTY LIST MEANS "TRACKED BY HAND". *** The
         * server treats [] as a manual goal rather than falling back to the
         * singular `account_id`, so this is a positive statement and not an
         * omission. The singular is not sent at all: a client that has migrated
         * says what it means with one key.
         */
        account_ids: accountIds,
        /* Four choices, three stored values — see `utils/goalKinds.ts` for
           why the collapse is deliberate. */
        kind: storedKind(kind),
        target_amount: Number(targetAmount),
        target_date: targetDate === '' ? null : targetDate,
      });
      setShowForm(false);
      setName(''); setAccountIds([]); setTargetAmount(''); setTargetDate('');
      setScope('personal');
      await load();
    } catch (err) {
      setFormError(apiErrorMessage(err, 'We couldn\'t create this goal. Try again in a moment.'));
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (goal: Goal) => {
    try {
      await goalService.archiveGoal(goal.id);
      await load();
    } catch (err) {
      showToast(apiErrorMessage(err, 'We couldn\'t archive this goal. Try again in a moment.'), 'error');
    }
  };

  const handleDelete = async (goal: Goal) => {
    try {
      await goalService.deleteGoal(goal.id);
      await load();
    } catch (err) {
      showToast(apiErrorMessage(err, 'We couldn\'t delete this goal. Try again in a moment.'), 'error');
    }
  };

  /*
   * DERIVED, never stored. After a save the page reloads from the server, and a
   * copy taken when the panel opened would show the figures the goal had BEFORE
   * the write -- so the accounts control inside the panel would be editing a
   * stale link set.
   */
  /*
   * Derived, not stored: the range reloads with the goals, and a map rebuilt on
   * render cannot drift from the list it is drawn beside.
   */
  const stripsByGoal = new Map<number, RangeStrip>();
  if (range) {
    for (const side of [range.cost, range.build]) {
      for (const entry of side.peaks) stripsByGoal.set(entry.goal_id, entry.strip);
    }
  }

  /* Active climbs first, nearest finish first (no date last), then the summits reached. Ordering only, no figures. */
  const ordered = useMemo(() => {
    const climbing = active.filter((g) => g.status !== 'achieved');
    const done = active.filter((g) => g.status === 'achieved');
    const when = (g: Goal) => (g.target_date ? new Date(g.target_date).getTime() : Number.POSITIVE_INFINITY);
    return [...climbing.sort((x, y) => when(x) - when(y)), ...done];
  }, [active]);
  const climbing = ordered.filter((g) => g.status !== 'achieved');
  const reached = ordered.filter((g) => g.status === 'achieved');
  const climbs = climbing.length;
  const summits = ordered.length - climbs;
  const heroLine = ordered.length === 0
    ? 'No goals yet. Each goal is a mountain: pick one and start climbing.'
    : summits > 0
      ? `${climbs === 1 ? 'One climb on the way' : `${climbs} climbs on the way`}, ${summits === 1 ? 'one summit reached' : `${summits} summits reached`}.`
      : (climbs === 1 ? 'One climb on the way' : `${climbs} climbs on the way`);
  const everest = useEverest();
  const quietEntrance = !useFirstVisitThisSession('goals');

  const editingGoal = editingId === null
    ? null
    : goals.find((candidate) => candidate.id === editingId) ?? null;

  return (
    /* *** GOALS WAS THE ONE PAGE THAT NEVER ADOPTED THE SHARED SHELL. ***
       Every other page wraps its content in `pageContainerStyle` (24px of
       padding) plus `.page-container` (max-width 1400px, centred). Goals used a
       bare `<div>`, so its heading sat 24px closer to the side nav than every
       other page's -- measured on the deployed demo at 1440px: goals 240px,
       accounts/budgets/transactions 264px. The owner saw it as "padded to the
       side nav weirdly", which is exactly what a missing gutter looks like when
       only one page is missing it. */
    <QuietEntrance.Provider value={quietEntrance}>
    <div className="fp-page">
      <div className="page-container">
      {/* THE HERO (Wave 1, approved mockup W1-Goals): the page's one answer is how many climbs are under way and how
          many summits are reached (counts, not money), with "New goal" under it; the art is the person's own range,
          the same drawing as the Dashboard's (sized by each goal, marked by its progress; Everest's climber from acts). */}
      <PageHero
        data-testid="goals-hero"
        title={'Goals'}
        answer={<p className="fp-hero-line" data-testid="goals-hero-line">{heroLine}</p>}
        /* Goals option A (Harun 2026-11-21): the three totals ride the hero's bottom edge, all from the server. */
        foot={summary && summary.count > 0 ? (
          <dl className="fp-goals-totals" data-testid="goals-totals">
            <div><dt>{'Saved toward goals'}</dt><dd><Count value={summary.saved} format={(n: number) => formatMoney(n, { currency: summary.currency })} /></dd></div>
            <div><dt>{'Still to go'}</dt><dd><Count value={summary.to_go} format={(n: number) => formatMoney(n, { currency: summary.currency })} /></dd></div>
            {summary.debt_left > 0 && (
              <div><dt>{'Debt left'}</dt><dd><Count value={summary.debt_left} format={(n: number) => formatMoney(n, { currency: summary.currency })} /></dd></div>
            )}
          </dl>
        ) : undefined}
        art={<div style={{ height: '100%' }} data-testid="goals-range">
          {(active.length > 0 || everest) ? (
            <GoalRange goals={active} currency={currency} everest={everest} />
          ) : (
            <EmptyRange />
          )}
        </div>}
      />
      {/* The tips card only on request (the "?"): Goals was three cards deep before the first goal (Harun 2026-11-21). */}
      <PageToolbar guide="goals" guideOnDemand scope={'Link a goal to an account and finPal works the progress out from the balance, so the number is never one you typed.'}>
        <button type="button" data-guide="goal-new" className="btn-brand fp-goals-new" onClick={() => openCreate()}>
          <Plus size={18} aria-hidden="true" /> {'New goal'}
        </button>
      </PageToolbar>

      {/* *** THE FORM COMES IN FROM THE SIDE, LIKE EVERY OTHER PAGE'S. ***
          `SlidePanel` is already used by Accounts, Transactions, Budgets, Groups
          and GroupDetail; Goals pushed an inline card into the page instead,
          shoving the list down and giving the owner two different mental models
          for "add something". One panel serves create AND edit -- the title and
          the submit handler are what differ. */}
      <SlidePanel
        isOpen={showForm}
        onClose={closePanel}
        title={editingId === null ? 'New goal' : 'Edit goal'}
      >
        <form onSubmit={editingId === null ? handleCreate : handleUpdate}>
          <div className="fk-form">
            {/* *** THE KIND COMES FIRST, BECAUSE IT DECIDES WHAT THE REST OF
                THE FORM SHOWS. *** Owner, 2026-09-20. It is create-only for
                the same reason the accounts control is: `PUT /goals/<id>`
                does not take a kind, so offering it on an edit would be a
                field that looks saved and is not — D-05's class. */}
            {editingId === null && (
            <div>
              <FkTiles<GoalKindChoice>
                name="goal-kind" label={'What kind of goal is this'}
                options={GOAL_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                value={kind} onChange={(next) => {
                  setKind(next);
                  // A life goal starts with a name the person can keep or change; never over what they already typed.
                  const suggested = GOAL_KIND_OPTIONS.find((o) => o.value === next)?.suggestedName;
                  if (suggested && !name.trim()) setName(suggested);
                }}
              />
              <p className="fk-hint">{GOAL_KIND_OPTIONS.find((o) => o.value === kind)?.hint}</p>
            </div>
            )}

            {/* *** THE HELPER FOR THE CHOSEN KIND, AND EACH ONE STILL DRAWS
                NOTHING WHEN IT HAS NOTHING TO SAY. *** Moving them in here did
                not make them louder: a user with no classified spending sees
                no calculator, exactly as before. What changed is that the
                target field is now directly below, so a figure these state is
                a figure you can take. */}
            {/* *** SHOWN ON EDIT TOO, AND IT IS THE ONE HELPER THAT MAY BE.
                *** The other two set the TARGET, which `PUT /goals/<id>` owns
                and which must not be quietly rewritten under somebody who has
                already been shown a percentage. The debt plan is different:
                it is USER-level, it writes through its own
                `/goals/debt-plan` route, and the card's "Change plan →" opens
                this panel — so without it here that link would lead to a
                panel with no plan in it, which is the affordance-that-does-
                nothing shape (D-05). */}
            {(kind === 'payoff' || editingGoal?.direction === 'paydown') && (
              <DebtMethodStep
                accounts={accounts}
                currency={currency}
                /* *** THE LESSON LINK APPEARS ONLY WHEN learnPal IS ACTUALLY
                   ON. *** `range` is non-null exactly when the module
                   answered — the same condition `RangeBanner` is gated on
                   below. A deployment that does not run learnPal would
                   otherwise get a link to a 404, which is the
                   affordance-that-does-nothing shape this file keeps
                   refusing. There is no per-lesson deep link (the reader is a
                   SlidePanel on the lessons page), so it goes to the list. */
                onOpenLesson={range ? () => navigate('/learnpal/lessons') : undefined}
              />
            )}
            {editingId === null && kind === 'buffer' && (
              <BufferCalculator
                currency={currency}
                onPickTarget={(target) => setTargetAmount(String(target))}
                /* Same gate as the debt step's: only when learnPal answered. */
                onOpenLesson={range ? () => navigate('/learnpal/lessons') : undefined}
              />
            )}
            {editingId === null && kind === 'sinking' && (
              <SinkingCalculator
                currency={currency}
                onPickTarget={(target) => setTargetAmount(String(target))}
              />
            )}

            <FkRows>
              <FkRow icon={<Pencil size={15} />} green label={'Name'} htmlFor="goal-name">
                <input
                  id="goal-name" className="fk-row-control is-text" value={name} required
                  onChange={(e) => setName(e.target.value)}
                  placeholder={'Pay off Chase Amazon'}
                />
              </FkRow>
            </FkRows>
            {/* *** ONLY WHEN CREATING, BECAUSE `PUT /goals/<id>` DELIBERATELY
                IGNORES ACCOUNT CHANGES. *** Moving a goal's accounts would
                rewrite the denominator of a percentage the user has already been
                shown, so the server refuses `account_ids` and silently drops
                `account_id`. Offering the checkboxes on an edit would be an
                affordance whose changes are thrown away -- D-05's class, a field
                that looks saved and is not. The card's own
                `GoalAccountsControl` is the real path, through its own routes. */}
            {editingId === null && (
            <div>
              <span className="fk-amount-label" style={{ marginBottom: 8 }}>{'Accounts'}</span>
              {/* *** A CHECKBOX LIST, NOT `<select multiple>`. *** The native
                  multi-select needs a modifier key nobody discovers, shows two
                  rows by default, and has no accessible name per option. A goal
                  spanning three cards is the case this feature exists for, so
                  the control that expresses it has to be obvious. */}
              {accounts.length === 0 ? (
                <p className="fp-hint">
                  {'No accounts yet. You can still track this goal by hand.'}
                </p>
              ) : (
                <div
                  role="group"
                  aria-label={'Accounts this goal tracks'}
                  className="fk-rows"
                >
                  {accounts.map((account) => (
                    <label
                      key={account.id}
                      htmlFor={`goal-account-${account.id}`}
                      className="fk-check-row"
                    >
                      <input
                        id={`goal-account-${account.id}`}
                        type="checkbox"
                        checked={accountIds.includes(account.id)}
                        onChange={(e) => setAccountIds((current) => (
                          e.target.checked
                            ? [...current, account.id]
                            : current.filter((id) => id !== account.id)
                        ))}
                      />
                      <Data>{account.name}</Data>
                    </label>
                  ))}
                </div>
              )}
              <p className="fp-hint">
                {/* *** THE ONE SENTENCE THAT MAKES THE FEATURE COMPREHENSIBLE. ***
                    Several accounts, one percentage — and they must be on the
                    same side of zero, which the server enforces and names.
                    Unticking everything is a positive choice, not an omission. */}
                {'Pick as many as you like — three cards under one payoff goal, or two savings accounts under one fund. They must all be the same kind: money you are paying down, or money you are building up. finPal snapshots where each account starts from now, and that snapshot never changes. Leave them all unticked to track this goal by hand.'}
              </p>
            </div>
            )}
            <div>
              <FkAmount id="goal-target" label={`Target amount (${currency})`}>
                <input
                  id="goal-target" className="fk-amount-input" value={targetAmount} required
                  inputMode="decimal"
                  onChange={(e) => setTargetAmount(e.target.value)}
                  placeholder="10,000"
                />
              </FkAmount>
              <p className="fk-hint">
                {'For paying a card off, the target is 0 — a card you owe money on has a negative balance.'}
              </p>
            </div>
            <div>
              <FkRows>
              <FkRow icon={<Users size={15} />} label={'Who is this for'} htmlFor="goal-scope">
              <select
                id="goal-scope" className="fk-row-control"
                value={scope}
                onChange={(e) => setScope(e.target.value as 'personal' | 'household')}
              >
                <option value="personal">{'Just me'}</option>
                <option value="household">{'Everyone in my household'}</option>
              </select>
              </FkRow>
              <FkRow icon={<CalendarDays size={15} />} label={'Target date (optional)'} htmlFor="goal-target-date">
                <input
                  id="goal-target-date" className="fk-row-control" type="date" value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              </FkRow>
              </FkRows>
              {/* *** SAYS WHAT THIS DOES AND, BY OMISSION, WHAT IT DOES NOT. ***
                  The owner asked to "reassign it to others". finPal has no owner
                  transfer -- `GoalInput` accepts name, kind, scope, accounts,
                  target and date, and there is no `user_id` -- so sharing is the
                  real answer and the hint has to be honest about being sharing
                  rather than handing over. Promising a transfer here would be a
                  field whose effect nobody built (D-05's class). */}
              <p className="fk-hint">
                {'Sharing shows this goal to everyone in your household and lets an admin change it. It stays yours — finPal cannot hand a goal over to somebody else.'}
              </p>
            </div>
            {/* *** CHANGING ACCOUNTS GOES THROUGH ITS OWN ROUTES, NOT THE PUT. ***
                `PUT /goals/<id>` refuses `account_ids` and ignores `account_id`,
                because either would rewrite the denominator of a percentage the
                user has already been shown. `GoalAccountsControl` uses
                `POST /goals/<id>/accounts` and `DELETE .../accounts/<id>`, which
                snapshot each account as it joins -- so it can live here beside a
                form whose own submit sends no account keys at all.

                Only on an ACTIVE goal: an archived or achieved one has released
                its accounts, and adding one back would silently make it hold them
                again. Archiving is how a goal lets go. */}
            {editingGoal && editingGoal.status === 'active'
              && editingGoal.account_id !== null && (
              <div>
                <span className="fk-amount-label" style={{ marginBottom: 8 }}>{'Accounts this goal tracks'}</span>
                <GoalAccountsControl
                  goal={editingGoal}
                  accounts={accounts}
                  onChanged={onAccountsChangedInPanel}
                />
              </div>
            )}
            {formError && (
              <div role="alert" style={{ color: '#ef4444', fontSize: 14 }}>{formError}</div>
            )}

              {/* *** DELETE LIVES HERE, BEHIND TWO CLICKS, AND IT REPLACES A BARE
                  TRASH ICON THAT HAD NO CONFIRMATION AT ALL. *** One mis-click on
                  the card used to destroy a goal and its contribution history with
                  nothing to undo it. Two steps rather than a `window.confirm`: a
                  native dialog blocks the page, cannot be styled to say WHAT is
                  being deleted, and cannot be driven by the walks.

                  The armed state holds the goal's ID and not a boolean, so a
                  confirm left armed on one goal cannot fire on the next one
                  opened. */}
              {editingId !== null && (
                <div className="fk-danger-zone">
                  {confirmingDelete === editingId ? (
                    <div style={{ display: 'grid', gap: 10 }}>
                      <p style={{ ...mutedSmallStyle, color: 'var(--text-primary)' }}>
                        <>Delete <strong>{name || 'this goal'}</strong> for good? Its contribution history goes with it and this cannot be undone.</>
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={handleDeleteFromPanel}
                          disabled={saving}
                          style={{
                            ...primaryButtonStyle, background: 'var(--danger-fill)',
                          }}
                        >
                          <Trash2 size={16} /> {saving ? 'Deleting…' : 'Yes, delete it'}
                        </button>
                        <button
                          type="button"
                          style={secondaryButtonStyle}
                          onClick={() => setConfirmingDelete(null)}
                        >
                          {'Keep it'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(editingId)}
                      style={{ ...secondaryButtonStyle, color: 'var(--danger-text)' }}
                    >
                      <Trash2 size={16} /> {'Delete this goal'}
                    </button>
                  )}
                </div>
              )}
            <FkActions
              cancelLabel={'Cancel'} onCancel={closePanel} busy={saving}
              submitLabel={saving ? 'Saving…' : editingId === null ? 'Create goal' : 'Save changes'}
            />
          </div>
        </form>
      </SlidePanel>

      {/* The range banner left this page (critique: it is folded into the hero, which draws the range itself).
          A person who hid the range in Settings is told so, and only they are. */}
      {!range && rangeIsHiddenByChoice(user) && <RangeHiddenNote />}

      {loading && <Loader2 size={20} className="animate-spin" aria-label={'Loading goals'} />}
      {error && <div role="alert" className="fp-inline-error">{error}</div>}

      {!loading && !error && goals.length === 0 && (
        <Surface>
          <div className="fp-empty">
            <Target size={28} aria-hidden="true" />
            <p>{'No goals yet. Choose one thing to work toward, then link it to an account or track it by hand.'}</p>
          </div>
        </Surface>
      )}

      {/* Goals option A, "Summit list": one row per climb in one surface, nearest finish first; the summits reached fold
          away under their own line (Harun 2026-11-21). */}
      {climbing.length > 0 && (
        <div data-guide="goal-list" className="fp-goal-list" data-testid="goal-list">
          {climbing.map((goal) => (
            <GoalRow
              key={goal.id}
              goal={goal}
              strip={stripsByGoal.get(goal.id)}
              onEdit={openEdit}
              onArchive={handleArchive}
              onDelete={handleDelete}
              accounts={accounts}
              onAccountsChanged={load}
              onNew={() => openCreate()}
            />
          ))}
        </div>
      )}
      {reached.length > 0 && (
        <details className="fp-goal-summits" data-testid="goal-summits">
          <summary>{(reached.length === 1 ? `Summit reached (${reached.length})` : `Summits reached (${reached.length})`)}</summary>
          <div className="fp-goal-list">
            {reached.map((goal) => (
              <GoalRow
                key={goal.id}
                goal={goal}
                strip={stripsByGoal.get(goal.id)}
                onEdit={openEdit}
                onArchive={handleArchive}
                onDelete={handleDelete}
                accounts={accounts}
                onAccountsChanged={load}
                onNew={() => openCreate()}
              />
            ))}
          </div>
        </details>
      )}

      {/* ONE lesson line at the foot, then the one-line suggestion (Goals option A). */}
      <div className="fp-lesson-slot"><WhyCard screen="goals" /></div>
      <GoalSuggestions onStart={openCreate} />

      {goals.length > 0 && <p className="fp-height-rule" data-testid="goals-height-rule">{'Each goal is a mountain sized by the goal. How far up you are is your progress. Your height on Everest comes only from what you do, never from your money.'}</p>}

      {archived.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <h2 style={{ fontSize: 16, color: 'var(--text-secondary)', marginBottom: 12 }}>
            {'Archived'}
          </h2>
          <div className="fp-goal-grid">
            {/* *** NO STRIP ON AN ARCHIVED GOAL, DELIBERATELY. *** The range
                excludes archived goals server-side, so `stripsByGoal` would
                answer `undefined` here regardless -- but it is passed nowhere
                rather than passed-and-empty so the intent is readable: an
                archived goal has released its accounts and is not being
                climbed, so "next at 25%" would be inviting the user somewhere
                they have deliberately stopped going. */}
            {archived.map((goal) => (
              <GoalRow
                key={goal.id}
                goal={goal}
                onEdit={openEdit}
                onArchive={handleArchive}
                onDelete={handleDelete}
                accounts={accounts}
                onAccountsChanged={load}
                onNew={() => openCreate()}
              />
            ))}
          </div>
        </div>
      )}
      </div>
    </div>
    </QuietEntrance.Provider>
  );
};

export default Goals;

import { formatDate } from '../utils/formatDate';
import { Data } from '../components/common/Data';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { groupsApi, type GroupBalance, type GroupSettlement } from '../services/api/groups';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Surface } from '../components/common/Surface';
import { ListRow } from '../components/list/ListRow';
import { PageSkeleton } from '../components/PageSkeleton';
import { formatMoney } from '../styles/money';
import { Swap } from '../motion';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Users, CheckCircle, Settings, UserPlus, Receipt, X, Trash2 } from 'lucide-react';
import { getBranding } from '../config/branding';
import { useToast } from '../contexts/ToastContext';
import { api } from '../services/api';
import { SlidePanel } from '../components/SlidePanel';
import { AddTransactionForm } from '../components/forms/AddTransactionForm';
import { Transaction } from '../services/api/transactions';
import { flexRowGap8, flexRowGap12, flexRowBetween, flexColGap12, flexColGap16, flexColGap20, sectionHeaderStyle, pageContainerStyle, pageMaxWidthStyle, cardStyle, tableStyle } from '../styles/layoutStyles';
// `formActionsStyle` is used by the settings modal's button row and was never
// imported — a plain undefined-name error that nothing reported, because the
// typecheck gate compiled zero files (D-45).
import { formActionsStyle } from '../styles/formStyles';
import { apiErrorMessage } from '../utils/apiError';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { Modal } from '../components/Modal';

interface Member {
  id: string;
  name: string;
  email: string;
  balance: number; // positive = they owe, negative = they're owed
}

/**
 * *** `Balance` IS NOW THE SHARED `GroupBalance`, IDS AND ALL. *** The local
 * copy declared `from`/`to`/`amount` only, so this page could not tell WHICH
 * member a debt belonged to and had to fall back to the per-member `balance`
 * field for that — which is how the same debt came to be on screen twice. See
 * the settlement note below.
 */
type Balance = GroupBalance;

interface GroupData {
  id: number;
  name: string;
  description: string;
  created_by: string;
  /**
   * How many expenses are recorded against this group.
   *
   * *** OPTIONAL BECAUSE A SELF-HOSTER'S SERVER MAY NOT SEND IT. *** The field
   * was added to `GET /groups/<id>` on 2026-09-16; a deployment on an older
   * image omits it, and `undefined` must render as "we were not told", never as
   * the number 0. An empty group and an unanswerable question are different
   * statements and only one of them is about the group.
   */
  expense_count?: number;
  members: Member[];
}

const sectionCardStyle: React.CSSProperties = { background: 'var(--bg-card)', backdropFilter: 'blur(8px)', border: '1px solid var(--border-light)', borderRadius: '16px', padding: '24px' };
const secondaryBodyStyle: React.CSSProperties = { color: 'var(--text-secondary)', marginBottom: '24px' };
const fieldLabelStyle: React.CSSProperties = { display: 'block', color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '8px' };
const secondaryBgStyle: React.CSSProperties = { background: 'var(--bg-secondary)' };
const truncatedTextStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px', flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

const subheadStyle: React.CSSProperties = { fontSize: '18px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' };
const smallBodyStyle: React.CSSProperties = { fontSize: '14px', color: 'var(--text-secondary)' };
const labelStyle: React.CSSProperties = { color: 'var(--text-primary)', fontWeight: '500', marginBottom: '4px' };
const smallMetaStyle: React.CSSProperties = { fontSize: '14px', color: 'var(--text-secondary)' };

/* Lifted out of the render: an object literal in JSX is a new object on every
   keystroke in the group-name field, and `sidebarAndStatCardsMeasured` reads
   these as declarations rather than as inline noise. */
/* *** `--g-wash` / `--g-ink`, BECAUSE THIS BUTTON MOVED ONTO A DIFFERENT
   SURFACE AND THAT IS THE WHOLE OF D-229. *** It was
   `rgba(21, 128, 61, 0.2)` with `--brand-main-green` on top, which is legible
   on the page card (5.27:1) and NOT on a page head's sky: the translucent wash
   composites to #b4d2be there, and #15803d on that is 4.38:1. Moving
   Investments' actions into `PageHead` failed exactly this way, and the opaque
   token was created for it. Moving these actions into `PageHead` failed the
   same way within one run of the contrast walk — the second time, on a surface
   the walk could only see because `groupdetail` was added to the capture in the
   same commit. */
const addMemberButtonStyle: React.CSSProperties = {
  padding: '10px 20px',
  background: 'var(--g-wash)',
  border: '1px solid var(--g-wash)',
  borderRadius: '8px',
  color: 'var(--g-ink)',
  cursor: 'pointer',
  fontWeight: '600',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  fontSize: '14px',
};

const groupSettingsButtonStyle: React.CSSProperties = {
  padding: '10px',
  background: 'var(--surface-hover)',
  border: 'none',
  borderRadius: '8px',
  color: 'var(--text-primary)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
};

/** Marks which member the reader is. A fact, not a figure. */
const youTagStyle: React.CSSProperties = {
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  border: '1px solid var(--border-medium)',
  borderRadius: '999px',
  padding: '3px 9px',
};

export const GroupDetail: React.FC = () => {
  // The page names its own surface and nothing more; the server owns
  // which acts a `groups` mutation can move. Fires on mount as well as
  // on demand, so an unwired mutation handler still gets its moment.
  useSurfaceCoins('groups');
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const branding = getBranding(user?.default_currency_code || 'USD' /* i18n-ignore: currency code */);
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<GroupData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [serverSettlement, setServerSettlement] = useState<GroupSettlement | null>(null);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [selectedBalance, setSelectedBalance] = useState<Balance | null>(null);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [defaultSplitMethod, setDefaultSplitMethod] = useState('equal');
  const [customSplitValues, setCustomSplitValues] = useState<{ [email: string]: string }>({});
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  /**
   * *** ONE FIGURE PER FACT, AND THAT IS THE WHOLE FIX. ***
   *
   * This page showed one debt as two different numbers, eight lines apart. On
   * the live demo `/groups/1` listed Alex Demo at **$178.03** in Members and
   * said *"Alex Demo owes Jordan Demo $178.02"* in Balances directly below it.
   * Neither was a bug in isolation: the true figure is `-178.025`, the members
   * list rounded half-up from `members[].balance`, and `simplified_debts`
   * arrives from the server already rounded to 178.02. Two roundings of one
   * half-cent, rendered next to each other. AUDIT D-235.
   *
   * The fix is not a rounding mode — a rounding mode makes the two agree today
   * and leaves two sources to disagree tomorrow. It is to stop showing the same
   * debt twice: `simplified_debts` is the server's canonical answer and the one
   * `/groups` already sums, so the settlement comes from there and the members
   * list lists PEOPLE. There is no second source left on the screen for the
   * first one to disagree with.
   *
   * Since Wave 3 (2026-11-20) the caller's totals are summed on the SERVER (`GET /groups/settlement?group_id=`,
   * `src/services/group/settlement.py`), the same code the Groups page reads: one arithmetic, no browser sum. A group
   * with any id-less line is refused whole rather than partly counted.
   */
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const currency = user?.default_currency_code || 'USD';

  /** Pluralised once, because "1 members" is the tell of a count printed raw. */
  const memberCount = group?.members?.length ?? 0;
  const memberCountLabel = (memberCount === 1 ? `${memberCount} member` : `${memberCount} members`);

  useEffect(() => {
    loadGroupData();
  }, [id]);

  const loadGroupData = async () => {
    try {
      setLoading(true);

      // Load group details
      const groupRes = await api.get(`/api/v1/groups/${id}`);
      setGroup(groupRes.data.group);
      setGroupName(groupRes.data.group.name);
      setGroupDescription(groupRes.data.group.description);
      setDefaultSplitMethod(groupRes.data.group.default_split_method || 'equal');

      // Load group balances
      const balancesRes = await api.get(`/api/v1/groups/${id}/balances`);
      setBalances(balancesRes.data.balances || []);
      // Where the caller stands in this group: summed on the server, never here (brief rule 5).
      setServerSettlement(await groupsApi.settlement(Number(id)).catch(() => null));

      // Load group transactions (using transactions API filtered by group)
      const transactionsRes = await api.get(`/api/v1/transactions/?group_id=${id}`);
      setTransactions(transactionsRes.data.transactions || []);

    } catch (error: any) {
      console.error('Failed to load group data:', error);
      showToast('We couldn\'t load group data. Try again in a moment.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSettle = async (balance: Balance) => {
    setSelectedBalance(balance);
    setShowSettleModal(true);
  };

  const confirmSettle = async () => {
    if (!selectedBalance) return;

    try {
      // Core records a settlement the way it always has: a payment in the group. Hosted finPal moved this to a
      // Settlement row by user id (POST /groups/<id>/settlements); core has no such route yet.
      await api.post('/api/v1/transactions/', {
        description: `Settlement: ${selectedBalance.from} paid ${selectedBalance.to}`,
        amount: selectedBalance.amount,
        date: new Date().toISOString(),
        transaction_type: 'expense',
        group_id: parseInt(id || '0'),
        paid_by: selectedBalance.from,
        split_method: 'custom',
        splits: {
          [selectedBalance.to]: selectedBalance.amount
        }
      });

      showToast('Settlement recorded.', 'success');
      setShowSettleModal(false);
      setSelectedBalance(null);
      loadGroupData(); // Refresh data
    } catch (error: any) {
      console.error('Failed to record settlement:', error);
      showToast(apiErrorMessage(error, 'We couldn\'t record settlement. Try again in a moment.'), 'error');
    }
  };

  const handleAddMember = async () => {
    if (!newMemberEmail.trim()) {
      showToast('Please enter an email address', 'error');
      return;
    }

    try {
      await api.post(`/api/v1/groups/${id}/members`, {
        email: newMemberEmail.trim()
      });

      showToast('Member added.', 'success');
      setShowAddMemberModal(false);
      setNewMemberEmail('');
      loadGroupData(); // Refresh data
    } catch (error: any) {
      console.error('Failed to add member:', error);
      showToast(apiErrorMessage(error, 'We couldn\'t add that member. Try again in a moment.'), 'error');
    }
  };

  const handleUpdateGroup = async () => {
    if (!groupName.trim()) {
      showToast('Group name is required', 'error');
      return;
    }

    // Validate percentage splits if percentage method is selected
    if (defaultSplitMethod === 'percentage' && group?.members) {
      const totalPercentage = group.members.reduce((sum, member) => {
        const value = parseFloat(customSplitValues[member.email] || '0');
        return sum + value;
      }, 0);

      if (totalPercentage > 0 && Math.abs(totalPercentage - 100) > 0.01) {
        showToast('Percentage splits must add up to 100%', 'error');
        return;
      }
    }

    try {
      // Build default_split_values based on split method
      let defaultSplitValues = undefined;
      if (defaultSplitMethod !== 'equal' && group?.members) {
        const hasValues = Object.keys(customSplitValues).some(email =>
          customSplitValues[email] && parseFloat(customSplitValues[email]) > 0
        );

        if (hasValues) {
          defaultSplitValues = {};
          group.members.forEach(member => {
            if (customSplitValues[member.email] && parseFloat(customSplitValues[member.email]) > 0) {
              defaultSplitValues[member.email] = parseFloat(customSplitValues[member.email]);
            }
          });
        }
      }

      await api.put(`/api/v1/groups/${id}`, {
        name: groupName.trim(),
        description: groupDescription.trim(),
        default_split_method: defaultSplitMethod,
        default_split_values: defaultSplitValues
      });

      showToast('Group updated.', 'success');
      setShowSettingsModal(false);
      loadGroupData(); // Refresh data
    } catch (error: any) {
      console.error('Failed to update group:', error);
      showToast(apiErrorMessage(error, 'We couldn\'t update that group. Try again in a moment.'), 'error');
    }
  };

  const handleTransactionSuccess = () => {
    setEditingTransaction(null);
    loadGroupData(); // Refresh data
  };

  const handleCloseTransactionPanel = () => {
    setEditingTransaction(null);
  };

  if (loading) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading...'} />
      </div>
    );
  }

  if (!group) {
    return (
      <div className="fp-page">
        <div className="page-container">
          <p className="fp-empty-line">{'Group not found'}</p>
          <button type="button" className="fp-text-btn" onClick={() => navigate('/groups')}>{'Back to groups'}</button>
        </div>
      </div>
    );
  }

  /* Revamp Wave 3 (2026-11-20, mockup W3-Groups): the hero says where YOU stand in this group, from the server
     (`GET /groups/settlement?group_id=`), with the one primary: settle up with the first person on your side of a
     line. Then the group's recent shared costs (payer by name), who owes whom (every line can still be settled), and
     the members. Add member and the group settings are quiet tools under the hero. */
  const money = (n: number) => formatMoney(n, { currency });
  const nameOf = (id?: string) => group.members?.find((m) => m.id === id || m.email === id)?.name || id || '';
  const mine = balances.filter((b) => b.from_id === currentUserId || b.to_id === currentUserId);
  const firstMine = mine[0];
  const other = (b: Balance) => (b.from_id === currentUserId ? b.to : b.from);
  const owedBy = serverSettlement?.owed_by ?? [];
  const oweTo = serverSettlement?.you_owe_to ?? [];
  const heroAnswer = !serverSettlement || serverSettlement.unreadable.length > 0 ? (
    <p className="fp-hero-line">{'We couldn\'t work out who owes whom in this group just now.'}</p>
  ) : owedBy.length === 0 && oweTo.length === 0 ? (
    <div className="fp-hero-big"><span className="fp-hero-big__figure">{'All settled up'}</span></div>
  ) : (
    <Swap key={`${serverSettlement.you_are_owed}-${serverSettlement.you_owe}`}>
      <ul className="fp-hero-figures">
        {owedBy.map((l) => (
          <li key={`in-${l.user_id}`}>{`${l.name} owes you`} <b className="is-in">{money(l.amount)}</b></li>
        ))}
        {oweTo.map((l) => (
          <li key={`out-${l.user_id}`}>{`You owe ${l.name}`} <b>{money(l.amount)}</b></li>
        ))}
      </ul>
    </Swap>
  );

  return (
    <>
      <div className="fp-page">
        <div className="page-container">
          <button type="button" className="fp-text-btn fp-back-link" onClick={() => navigate('/groups')}>
            <ArrowLeft size={16} aria-hidden="true" /> {'Back to groups'}
          </button>
          <PageHero
            data-testid="group-hero"
            ridge="groups"
            title={<Data>{group.name}</Data>}
            pill={memberCountLabel}
            answer={<>
              {heroAnswer}
              <p className="fp-hero-line">{group.description ? <><Data>{group.description}</Data>{' \u00b7 '}</> : null}{'A bill you are splitting is not money you spent, so none of this touches your budgets or your goals.'}</p>
            </>}
            action={firstMine ? (
              <button type="button" className="fp-hero-btn mk-press" onClick={() => handleSettle(firstMine)}>
                <CheckCircle size={18} aria-hidden="true" /> {`Settle up with ${other(firstMine)}`}
              </button>
            ) : undefined}
          />
          <PageToolbar scope={<span>{memberCountLabel}</span>}>
            <button type="button" className="fp-tool-btn mk-press" onClick={() => setShowAddMemberModal(true)}>
              <UserPlus size={16} aria-hidden="true" /> {'Add Member'}
            </button>
            <button type="button" className="fp-tool-btn mk-press" onClick={() => setShowSettingsModal(true)}
              aria-label={'Group settings'}>
              <Settings size={16} aria-hidden="true" />
            </button>
          </PageToolbar>

          <div className="fp-group-grid">
            <Surface title={'Recent shared costs'} titleId="group-costs-title" data-testid="group-costs">
              {transactions.length === 0 ? (
                <p className="fp-empty-line">
                  {group.expense_count === undefined
                    ? 'We can\'t show this group\'s expenses. The server doesn\'t report whether there are any. Try refreshing in a moment.'
                    : group.expense_count > 0
                      ? (group.expense_count === 1 ? `This group has ${group.expense_count} expense recorded, and none of them could be listed here. They are still counted in the balances above.` : `This group has ${group.expense_count} expenses recorded, and none of them could be listed here. They are still counted in the balances above.`)
                      : 'No shared expenses yet. Add one when you have something to split.'}
                </p>
              ) : (
                <ul className="fp-list">
                  {transactions.slice(0, 10).map((tx, i) => {
                    const payer = tx.paid_by
                      ? (tx.paid_by === currentUserId ? 'You paid' : `${nameOf(tx.paid_by)} paid`)
                      : null;
                    const category = tx.category && typeof tx.category === 'object' && tx.category.name ? tx.category.name : null;
                    return (
                      <ListRow
                        key={tx.id}
                        index={i}
                        icon={<Receipt size={18} />}
                        title={<Data>{tx.description}</Data>}
                        subtitle={[payer, formatDate(new Date(tx.date)), category].filter(Boolean).join(' \u00b7 ')}
                        amount={money(tx.amount)}
                        onOpen={() => setEditingTransaction(tx)}
                        openLabel={`Edit ${tx.description}`}
                      />
                    );
                  })}
                </ul>
              )}
            </Surface>

            <div className="fp-group-side">
              <Surface title={'Who owes whom'} titleId="group-owes-title" data-testid="group-owes">
                {balances.length === 0 ? (
                  <p className="fp-empty-line">{'All settled up. Nobody owes anyone here.'}</p>
                ) : (
                  <ul className="fp-list">
                    {balances.map((balance, index) => (
                      <ListRow
                        key={index}
                        index={index}
                        icon={<Users size={18} />}
                        title={`${balance.from} owes ${balance.to}`}
                        amount={money(balance.amount)}
                        menu={<button type="button" className="fp-tool-btn mk-press" onClick={() => handleSettle(balance)}
                          aria-label={`Record that ${balance.from} paid ${balance.to}`}>
                          {'Settle'}
                        </button>}
                      />
                    ))}
                  </ul>
                )}
              </Surface>

              <Surface title={'Members'} titleId="group-members-title" meta={memberCountLabel}>
                <ul className="fp-list">
                  {group.members?.map((member, i) => (
                    <ListRow
                      key={member.id}
                      index={i}
                      icon={<Users size={18} />}
                      title={member.name || member.email}
                      subtitle={member.email}
                      amount={member.id === currentUserId ? <span className="fp-you-tag">{'you'}</span> : undefined}
                    />
                  ))}
                </ul>
              </Surface>
            </div>
          </div>

          {showSettleModal && selectedBalance && (
            <Modal isOpen onClose={() => setShowSettleModal(false)} title='Record Settlement' maxWidth="500px">
              <div style={{ padding: '8px 4px' }}>
                <p style={secondaryBodyStyle}>
                  Confirm that <strong>{selectedBalance.from}</strong> has paid <strong>{selectedBalance.to}</strong>{' '}
                  <strong>{branding.currencySymbol}{selectedBalance.amount.toFixed(2)}</strong>
                </p>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button
                    type="button"
                    onClick={() => setShowSettleModal(false)}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: 'var(--surface-hover)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    {'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      confirmSettle();
                    }}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: '#15803d',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    {'Record payment'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* Add Member Modal */}
          {showAddMemberModal && (
            <Modal isOpen onClose={() => setShowAddMemberModal(false)} title='Add Member' maxWidth="500px">
              <div style={{ padding: '8px 4px' }}>
                <p style={secondaryBodyStyle}>
                  {'Groups are for splitting costs with your household, so you can only add someone who already has an account in your household.'}
                </p>
                <input
                  type="email"
                  placeholder={'Email address'}
                  value={newMemberEmail}
                  onChange={(e) => setNewMemberEmail(e.target.value)}
                  className="fp-input"
                  style={{ marginBottom: '24px' }}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') {
                      handleAddMember();
                    }
                  }}
                />
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button
                    onClick={() => {
                      setShowAddMemberModal(false);
                      setNewMemberEmail('');
                    }}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: 'var(--surface-hover)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    {'Cancel'}
                  </button>
                  <button
                    onClick={handleAddMember}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: '#15803d',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    {'Add Member'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* Settings Modal */}
          {showSettingsModal && (
            <Modal isOpen onClose={() => setShowSettingsModal(false)} title='Group Settings' maxWidth="500px">
              <div style={{ padding: '8px 4px' }}>
                <p style={secondaryBodyStyle}>
                  {'Update the group name and description.'}
                </p>
                <div style={{ marginBottom: '16px' }}>
                  <label style={fieldLabelStyle}>
                    {'Group Name'}
                  </label>
                  <input
                    type="text"
                    placeholder={'Group name'}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="fp-input"
                  />
                </div>
                <div style={{ marginBottom: '16px' }}>
                  <label style={fieldLabelStyle}>
                    {'Description'}
                  </label>
                  <textarea
                    placeholder={'Group description'}
                    value={groupDescription}
                    onChange={(e) => setGroupDescription(e.target.value)}
                    rows={3}
                    className="fp-input"
                    style={{ resize: 'vertical' }}
                  />
                </div>
                <div style={{ marginBottom: '24px' }}>
                  <label style={fieldLabelStyle}>
                    {'Default Split Method'}
                  </label>
                  <select
                    value={defaultSplitMethod}
                    onChange={(e) => setDefaultSplitMethod(e.target.value)}
                    className="fp-input"
                    style={{ cursor: 'pointer' }}
                  >
                    <option value="equal" style={secondaryBgStyle}>{'Equal Split'}</option>
                    <option value="percentage" style={secondaryBgStyle}>{'Percentage Split'}</option>
                    <option value="custom" style={secondaryBgStyle}>{'Custom Split'}</option>
                  </select>
                  <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '8px' }}>
                    {'This will be the default method for splitting expenses in this group'}
                  </p>

                  {/* Custom Split Values */}
                  {defaultSplitMethod === 'custom' && group?.members && (
                    <div style={{ marginTop: '16px', padding: '16px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '8px' }}>
                      <p style={{ color: '#93c5fd', fontSize: '14px', marginBottom: '12px', fontWeight: '500' }}>
                        {'Specify default custom amounts for each member'}
                      </p>
                      {group.members.map((member) => (
                        <div key={member.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                          <span style={truncatedTextStyle}>
                            {member.name || member.email}
                          </span>
                          <input
                            type="number"
                            placeholder={'Amount'}
                            step="0.01"
                            min="0"
                            value={customSplitValues[member.email] || ''}
                            onChange={(e) => setCustomSplitValues(prev => ({ ...prev, [member.email]: e.target.value }))}
                            style={{
                              width: '120px',
                              padding: '8px 12px',
                              background: 'var(--input-bg)',
                              border: '1px solid var(--input-border)',
                              borderRadius: '6px',
                              color: 'var(--text-primary)',
                              fontSize: '14px',
                              outline: 'none'
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Percentage Split Values */}
                  {defaultSplitMethod === 'percentage' && group?.members && (
                    <div style={{ marginTop: '16px', padding: '16px', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.2)', borderRadius: '8px' }}>
                      <p style={{ color: '#c4b5fd', fontSize: '14px', marginBottom: '12px', fontWeight: '500' }}>
                        {'Specify default percentage split for each member'}
                      </p>
                      {group.members.map((member) => (
                        <div key={member.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                          <span style={truncatedTextStyle}>
                            {member.name || member.email}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <input
                              type="number"
                              placeholder="50"
                              step="0.1"
                              min="0"
                              max="100"
                              value={customSplitValues[member.email] || ''}
                              onChange={(e) => setCustomSplitValues(prev => ({ ...prev, [member.email]: e.target.value }))}
                              style={{
                                width: '80px',
                                padding: '8px 12px',
                                background: 'var(--input-bg)',
                                border: '1px solid var(--input-border)',
                                borderRadius: '6px',
                                color: 'var(--text-primary)',
                                fontSize: '14px',
                                outline: 'none'
                              }}
                            />
                            <span style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                </div>
                <div style={formActionsStyle}>
                  <button
                    type="button"
                    onClick={() => setShowSettingsModal(false)}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: 'var(--surface-hover)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    {'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleUpdateGroup();
                    }}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: '#15803d',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    {'Save Changes'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* Edit Transaction Panel */}
          <SlidePanel
            isOpen={!!editingTransaction}
            onClose={handleCloseTransactionPanel}
            title={'Edit Transaction'}
          >
            <AddTransactionForm
              transaction={editingTransaction || undefined}
              onSuccess={handleTransactionSuccess}
              onCancel={handleCloseTransactionPanel}
            />
          </SlidePanel>
        </div>
      </div>
    </>
  );
};

export default GroupDetail;

import { formatDate } from '../utils/formatDate';
import React, { useState, useEffect } from 'react';
import { Plus, Wallet, CreditCard, PiggyBank, TrendingUp, Edit2, Trash2, RefreshCw, Upload, Landmark, Receipt, Banknote } from 'lucide-react';
import { AddAccountChooser } from '../components/accounts/AddAccountChooser';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { accountService, type AccountSummary } from '../services/accountService';
import { useToast } from '../contexts/ToastContext';
import { useAuthStore } from '../store/authStore';
import { formatMoney } from '../styles/money';
import { getBranding } from '../config/branding';
import { getDefaultColorForType } from '../constants/accountColors';
import { SlidePanel } from '../components/SlidePanel';
import { AddAccountForm } from '../components/forms/AddAccountForm';
import { RowNote } from '../components/RowNote';
import { EditAccountForm } from '../components/forms/EditAccountForm';
import { CSVImportModal } from '../components/import/CSVImportModal';
import { BankSyncCallout } from '../components/accounts/BankSyncCallout';
import { FirstVisitCard } from '../components/onboarding/FirstVisitCard';
import { useGuideStore, isGuideOpen } from '../store/guideStore';
import { OwnerBadge } from '../components/OwnerBadge';
import { CoOwnerControl } from '../components/accounts/CoOwnerControl';
import { WhatYouOwe } from '../components/accounts/WhatYouOwe';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { WhyCard } from '../modules/learnpal/WhyCard';
import { Surface } from '../components/common/Surface';
import { ListRow } from '../components/list/ListRow';
import { RowMenu } from '../components/list/RowMenu';
import { PageSkeleton } from '../components/PageSkeleton';
import { teamService } from '../services/teamService';
import { householdScopeNote } from '../utils/scope';
import { TeamMember } from '../types/team';
import { apiErrorMessage } from '../utils/apiError';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { AccountsTabs } from '../components/PageTabs';

/* Accounts, What you have | What you owe (core catch-up Task 8). Ported from finpal-premium f42f57a:
   web-ui/src/pages/Accounts.tsx, English, without hosted finPal's bank connections (core links a bank through
   SimpleFin in Settings), the small-win line or the moment lesson link. */


/**
 * How long since this account last pulled anything, and how worried to look.
 *
 * *** THE ACCOUNTS PAGE ALREADY RENDERED A SYNC LINE AND IT ALWAYS SAID
 * "Never". *** `Account.last_sync` has existed and been maintained since the
 * SimpleFin integration shipped; it was simply never serialized (D-191 §4). So
 * this is not new information, it is information that was always there.
 *
 * *** THE COLOURS ARE THE THEME'S OWN TOKENS, NOT LITERALS, AND WERE MEASURED
 * IN BOTH THEMES. *** `--au-ink` is 4.88:1 light and 9.67:1 dark; `--re-ink` is
 * 6.28 and 5.83. A hardcoded amber that passes on the light card fails on the
 * dark one -- that exact pair failed at 3.12:1 on the goal card in September.
 */
const DAY = 86400000;

const syncAgeDays = (iso: string | null): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / DAY);
};

/** A connected account that has NEVER synced is the worrying case, not a quiet
 *  one: it is linked and has pulled nothing. Manual accounts never reach here. */
export const syncLabel = (iso: string | null): string => {
  const days = syncAgeDays(iso);
  if (days === null) return 'Connected, but never synced';
  if (days <= 0) return 'Synced today';
  if (days === 1) return 'Synced yesterday';
  if (days <= 7) return `Synced ${days} days ago`;
  return `Not synced for ${days} days`;
};

/** The account type in words, when a row has nothing else to say under its name. */
const ACCOUNT_TYPE_LABEL: Record<string, string> = {
  checking: 'Checking', savings: 'Savings', credit: 'Credit', investment: 'Investment', loan: 'Loan', cash: 'Cash',
  other: 'Other',
};

export const syncTone = (iso: string | null): string => {
  const days = syncAgeDays(iso);
  if (days === null) return 'var(--re-ink)';
  // Seven days, because a daily sync missing one day is a blip and missing a
  // week is a broken connection. Below the threshold this must look like
  // ordinary metadata -- a page where everything is amber says nothing.
  return days > 7 ? 'var(--au-ink)' : 'var(--text-muted)';
};


export const Accounts = () => {
  // The older data-boundary card never stacks with the guide: it waits until the guide is dismissed.
  const guideOpen = useGuideStore((s) => isGuideOpen(s, 'accounts'));
  // *** THE ONLY THING THIS PAGE DECIDES IS ITS OWN NAME. *** The
  // server owns which acts a `accounts` mutation can move; a client-side
  // map would be a second list to keep in step with `acts.py`. The hook
  // fires on mount too, so a mutation handler nobody remembered to wire
  // still gets its moment on the next paint (D-106's shape).
  useSurfaceCoins('accounts');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const branding = getBranding(user?.default_currency_code || 'USD');
  const [showBalances, setShowBalances] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showChooser, setShowChooser] = useState(false);
  // `?add=1` opens the chooser: the end of onboarding sends people here. Synced
  // with an effect, not read once in `useState`, because the router can land on
  // this page from another route without remounting it.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('add') === '1') {
      setShowChooser(true);
      const next = new URLSearchParams(searchParams);
      next.delete('add');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showCSVImport, setShowCSVImport] = useState(false);
  const [editingAccount, setEditingAccount] = useState<any>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  // The household, used to decide whether "whose account" is worth showing at all.
  const [members, setMembers] = useState<TeamMember[]>([]);

  useEffect(() => {
    loadAccounts();
    teamService.getMembers().then(setMembers).catch(() => setMembers([]));
  }, []);

  const loadAccounts = async () => {
    try {
      setLoading(true);
      const data = await accountService.getAccounts();

      // Format accounts data with additional fields
      const formattedAccounts = (data || []).map((acc: any) => ({
        id: acc.id,
        name: acc.name,
        type: acc.account_type || 'checking',
        balance: acc.balance || 0,
        // An account that names no currency is read in the profile's, never silently in dollars.
        currency: acc.currency_code || useAuthStore.getState().user?.default_currency_code || 'USD',
        // *** THIS LINE WAS ALWAYS CORRECT AND ALWAYS READ 'Never'. *** The
        // column has existed and been maintained by `SimpleFinService` since the
        // integration shipped; it was simply never SERIALIZED, so the client had
        // been ready for this data the whole time and had nothing to render
        // (D-191 §4). The schema now carries it.
        lastSync: acc.last_sync ? formatDate(new Date(acc.last_sync)) : 'Never',
        lastSyncAt: acc.last_sync || null,
        importSource: acc.import_source || null,
        // Whether `type` was a decision or a default. See `Account.type_source`.
        typeSource: acc.type_source || null,
        // D-307: <EditAccountForm> pre-fills from this and sends it on every save,
        // so leaving it out of the mapping made every edit erase the account's note.
        description: acc.description || '',
        // No `trend` here any more. It was `{ value: 2.3, direction: 'up' }` for
        // every account on every load, rendered as a green upward 2.3% beside
        // each balance. There is no balance history to derive one from.
        institution: acc.institution || 'Manual',
        // *** `'N/A'` WAS BEING SHOWN TO USERS. *** Every account on the demo
        // has no `account_number`, so every row read "Manual • N/A" — a
        // placeholder rendered as content. A field nobody filled in should
        // produce nothing, not an abbreviation for nothing.
        accountNumber: acc.account_number || null,
        // *** THE CREDIT TERMS WERE ALREADY MAPPED, 40 LINES BELOW — apr,
        // creditLimit and minPayment, with deliberate `??` handling so a real
        // 0% is not turned into null. Nothing needed adding here; what was
        // missing was any RENDER of them. My first attempt duplicated all three
        // and the typecheck caught it immediately. ***
        // Who this account belongs to. The list is household-wide, so without this
        // every row looks like the signed-in user's — and under the settled model a
        // transaction's attribution comes from its account, which makes this the
        // difference between a figure you can explain and one you cannot.
        owner: acc.owner || null,
        // B3. Co-owners, for the "Joint" label and the manager below it. `?? []`
        // rather than `|| []` is not the point -- the point is that this must be a
        // LIST even for an old payload, because every consumer reads `.length`.
        owners: acc.owners || [],
        ownerId: acc.user_id || '',
        // #123's third copy. This is DATA, not styling: it feeds the row handed to
        // <EditAccountForm>, so a `var(--...)` fallback here meant that for any account
        // with a NULL colour the edit form opened holding a value no swatch matched and
        // saving posted a 18-23 character string into a String(7) column. The alpha
        // concatenation below (`${account.color}20`) only works on a hex, too.
        color: acc.color || getDefaultColorForType(acc.account_type || 'checking'),
        // `??`, NOT `||`, and it changed with C1a. While this row was READ-ONLY,
        // coercing a stored 0 to null was harmless. It is not any more: the edit
        // panel now round-trips through here, so `0 -> null -> '' -> null` meant
        // opening a 0-limit card to RENAME it and pressing Save wrote NULL over
        // the limit — a value destroyed by an edit the user did not make.
        //
        // The type's "a 0 credit limit would make every card look maxed out"
        // note is about not treating UNSTATED as zero; it does not license
        // discarding a real one. The available-credit block below is gated on
        // `account.creditLimit &&`, so 0 is falsy either way and nothing on the
        // page renders differently.
        creditLimit: acc.credit_limit ?? null,
        // C1a. Carried through so <EditAccountForm> opens showing what is stored
        // rather than three empty boxes -- an edit form that silently forgets a
        // field is how a value gets cleared by someone who only came to rename
        // the account.
        //
        // `??`, NOT `||`, and the difference is the whole point: `0` is a real
        // 0% intro APR and a real minimum payment, and `||` would turn both into
        // `null`, blank the box, and then write NULL back on the next save.
        // `creditLimit` above also uses `??` now -- see the note on it.
        apr: acc.apr ?? null,
        minPayment: acc.min_payment ?? null,
        // The weekly story: a paused card. Carried so the edit form opens showing it.
        spendPaused: acc.spend_paused === true,
        // `+ balance`, NOT `- Math.abs(balance)`. Card debt is a NEGATIVE balance
        // (verified: `balances.py::_move` applies one rule for every account type),
        // so adding it subtracts what is owed and there is no special case to get
        // wrong. `Math.abs` treated an OVERPAID card -- a positive balance, where
        // the bank owes the user -- as more debt, understating available credit by
        // twice the overpayment: $200 credit on a $5,000 card read $4,800 instead
        // of $5,200.
        //
        // This arithmetic had never run: the block that renders it is gated on
        // `creditLimit`, and `credit_limit` was not in the account payload until
        // B1 added the column. Proven behaviourally before being changed, because
        // D-90 was a defect reported from a read that turned out not to exist.
        availableCredit: acc.credit_limit != null
          ? acc.credit_limit + (acc.balance || 0)
          : null
      }));

      setAccounts(formattedAccounts);
    } catch (error: any) {
      showToast('We couldn\'t load your accounts. Try again in a moment.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const getAccountIcon = (type: string) => {
    switch(type) {
      case 'checking': return <Landmark size={19} strokeWidth={1.75} />;
      case 'savings': return <PiggyBank size={19} strokeWidth={1.75} />;
      case 'credit': return <CreditCard size={19} strokeWidth={1.75} />;
      case 'loan': return <Receipt size={19} strokeWidth={1.75} />;
      case 'investment': return <TrendingUp size={19} strokeWidth={1.75} />;
      case 'cash': return <Banknote size={19} strokeWidth={1.75} />;
      default: return <Wallet size={19} strokeWidth={1.75} />;
    }
  };

  // One formatter for the whole app. This copy also hardcoded USD and took
  // Math.abs, so a negative balance rendered as positive — the sign is the
  // caller's business, since a credit card balance means the opposite of a
  // current account's.
  const currency = user?.default_currency_code || 'USD';
  const formatCurrency = (amount: number) => formatMoney(Math.abs(amount), { currency });
  // *** AN ACCOUNT IS DRAWN IN ITS OWN CURRENCY. *** A USD card on a euro profile used to read
  // "€600.00" here while its minimum payment said "$35.00" and Review said "−$600.00". Showing the
  // account's own unit states no conversion that never happened.
  const inOwn = (amount: number, code?: string | null) =>
    formatMoney(Math.abs(amount), { currency: code || currency });

  const handleDeleteAccount = async (accountId: number) => {
    if (!window.confirm('Delete this account?')) return;

    try {
      await accountService.deleteAccount(accountId);
      showToast('Account deleted.', 'success');
      loadAccounts();
    } catch (error: any) {
      showToast('We couldn\'t delete that account. Try again in a moment.', 'error');
    }
  };

  /**
   * Sync connected accounts and report what actually happened.
   *
   * This used to be `// TODO: Implement sync functionality` followed by a reload
   * and then "Accounts synced successfully" — it claimed to have done something
   * it had not even attempted. Sync only means anything for SimpleFin-linked
   * accounts, so the server's own answer (including "not enabled") is what the
   * toast reports.
   */
  const handleSyncAll = async () => {
    try {
      setSyncing(true);
      showToast('Syncing accounts…', 'info');
      const result = await accountService.syncAllSimpleFin();
      await loadAccounts();
      showToast(
        result.message || (result.success ? 'Accounts synced' : 'Nothing to sync'),
        result.success ? 'success' : 'error',
      );
    } catch (error: any) {
      showToast(
        apiErrorMessage(error, 'We couldn\'t reach your bank this time. Try syncing again in a moment.'),
        'error',
      );
    } finally {
      setSyncing(false);
    }
  };

  /* *** ONE NET WORTH, FROM THE SERVER (UI audit 2026-11-20, P1-5). *** This page used to sum
     the balances it listed, with no investments, while the Dashboard (and Ask) counted the
     investment portfolios: the demo persona read -$7,650.00 here and -$3,521.80 there, both
     called "Net worth". With mixed currencies it asked the dashboard endpoint instead, so the
     same page gave either figure depending on the currencies. Now every case reads
     `/accounts/summary`, the function the Dashboard and Ask share, and shows a dash until it
     answers rather than a second figure. */
  const mixedCurrencies = new Set(accounts.map((a: any) => a.currency)).size > 1;
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const balancesKey = accounts.map((a) => `${a.id}:${a.balance}:${(a as any).currency}`).join('|');
  useEffect(() => {
    let live = true;
    accountService.getSummary()
      .then((s) => { if (live) setSummary(s); })
      .catch(() => { if (live) setSummary(null); });
    return () => { live = false; };
  }, [balancesKey]);
  const totalsKnown = summary !== null;
  const totalBalance = summary?.net_worth ?? 0;
  const totalAssets = summary?.total_assets ?? 0;
  const totalLiabilities = Math.abs(summary?.total_debts ?? 0);
  const invested = (summary?.investment_total ?? 0) > 0;
  // The note says what the figure covers, in the Dashboard's words when investments are in it.
  const totalsNote = mixedCurrencies
    ? `Converted to ${currency}`
    : invested ? 'Accounts and investments' : 'Across all your accounts';


  /* *** WHAT YOU HAVE, WHAT YOU OWE (Wave 1, 2026-11-20, approved mockup W1-Accounts). *** Two cards side by side.
     An account is OWED when its balance is below zero or it is a card or a loan (a card at 0 is still a card); every
     other account is something you have. The card totals are the server's (`/accounts/summary`), never a sum here. */
  const isOwed = (a: { balance: number; type: string }) => a.balance < 0 || a.type === 'credit' || a.type === 'loan';
  const haveRows = accounts.filter((a: any) => !isOwed(a));
  const oweRows = accounts.filter((a: any) => isOwed(a));
  const investmentTotal = summary?.investment_total ?? 0;
  const mask = (text: string) => (showBalances ? text : '••••••');
  /* The have/owe bar is a picture of the two server totals (a length, not a figure): it is drawn only when both are
     known, and each side is labelled with its own server figure. */
  const barTotal = totalAssets + totalLiabilities;
  const haveShare = totalsKnown && barTotal > 0 ? totalAssets / barTotal : 0;

  const metaLine = (account: any) => [
    account.institution !== 'Manual' ? account.institution : null,
    account.accountNumber,
    account.apr !== null && account.apr > 0 ? `${account.apr}% APR` : null,
    account.minPayment !== null && account.minPayment > 0
      ? `${formatMoney(account.minPayment, { currency: account.currency })} minimum`
      : null,
  ].filter(Boolean).join(' · ') || (ACCOUNT_TYPE_LABEL[account.type] ?? account.type);

  const accountRow = (account: any, index: number) => {
    const owed = isOwed(account);
    const credit = account.type === 'credit' && account.creditLimit ? (() => {
      const used = Math.abs(account.balance);
      const pct = (used / account.creditLimit) * 100;
      return { used, pct, healthy: pct < 30 };
    })() : null;
    return (
      <ListRow
        key={account.id}
        index={index}
        data-testid={`account-row-${account.id}`}
        icon={getAccountIcon(account.type)}
        iconTone={owed ? 'debt' : 'default'}
        title={account.name}
        subtitle={<>
          <span>{metaLine(account)}</span>
          {account.importSource && <span style={{ color: syncTone(account.lastSyncAt) }}>{' · '}{syncLabel(account.lastSyncAt)}</span>}
          {members.length > 1 && <span className="fp-list-row__sep" aria-hidden="true">{' · '}</span>}
          <OwnerBadge owner={account.owner} coOwners={account.owners} memberCount={members.length} />
        </>}
        amount={showBalances
          /* Money in the account's own currency, ink with a real minus; rust only for money owed (brief rule 3). */
          ? <span data-testid="account-balance" style={{ color: account.balance < 0 ? 'var(--status-over)' : 'var(--text-primary)' }}>
              {formatMoney(account.balance, { currency: account.currency })}
            </span>
          : '••••••'}
        onOpen={() => { setEditingAccount(account); setShowEditModal(true); }}
        openLabel={`Open ${account.name}`}
        menu={<RowMenu label={`Options for ${account.name}`} items={[
          { key: 'edit', label: 'Edit account', icon: <Edit2 size={16} aria-hidden="true" />,
            onSelect: () => { setEditingAccount(account); setShowEditModal(true); } },
          { key: 'delete', label: 'Delete account', destructive: true, icon: <Trash2 size={16} aria-hidden="true" />,
            onSelect: () => { void handleDeleteAccount(account.id); } },
        ]}>
          {/* Co-owners (B3), only when there is somebody to share with. */}
          {members.length > 1 ? (
            <CoOwnerControl account={account} members={members} onChanged={loadAccounts}
              onError={(message) => showToast(message, 'error')} />
          ) : null}
        </RowMenu>}
        footer={<>
          {/* Utilisation leads on a card (what a credit file reads), and the available credit stays (D-176: its only
              proof is that it is rendered). */}
          {credit && (
            <p className="fp-acct-credit" data-testid={`credit-${account.id}`}>
              <span style={{ color: credit.healthy ? 'var(--text-secondary)' : 'var(--au-ink)' }}>
                {mask(`${credit.pct.toFixed(0)}% of the limit in use`)}
                {!credit.healthy && showBalances ? ' · lower usually reads better to lenders' : ''}
              </span>
              <span className="fp-acct-credit__avail">
                <span>{'Available credit'}</span>{' '}
                <b>{mask(inOwn(account.availableCredit, account.currency))}</b>
              </span>
            </p>
          )}
          {/* A guess reads as a question, never as a fact (D-191). */}
          {account.typeSource && account.typeSource !== 'user' && (
            <p className="fp-acct-note">
              {account.typeSource === 'inferred'
                ? <>we think this is a <strong>{account.type}</strong> account — <button
                    type="button" onClick={() => { setEditingAccount(account); setShowEditModal(true); }} className="fp-acct-note__link">change it</button></>
                : <>type not set — <button
                    type="button" onClick={() => { setEditingAccount(account); setShowEditModal(true); }} className="fp-acct-note__link">set it</button></>}
            </p>
          )}
          <RowNote note={account.description} />
        </>}
      />
    );
  };

  if (loading) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading accounts...'} />
      </div>
    );
  }

  return (
    <>
      <div className="fp-page">
        <div className="page-container">
          {/* THE HERO: the one answer is net worth, the server's one figure (`/accounts/summary`, shared with the
              Dashboard and Ask), with the have/owe bar under it. The one action: Add an account. */}
          <PageHero
            data-testid="accounts-hero"
            ridge="accounts"
            title={'Accounts'}
            pill={totalsNote}
            answer={<div className="fp-acct-hero">
              <p className="fp-hero-big">
                <span className="fp-hero-big__figure" data-testid="accounts-net-worth">
                  {showBalances ? (totalsKnown ? formatMoney(totalBalance, { currency }) : '—') : '••••••'}
                </span>
                <span className="fp-hero-big__label">{'net worth'}</span>
              </p>
              {totalsKnown && showBalances && barTotal > 0 && (
                <div className="fp-havebar">
                  <span className="fp-havebar__track" aria-hidden="true">
                    <span className="fp-havebar__have" style={{ flexGrow: haveShare }} />
                    <span className="fp-havebar__owe" style={{ flexGrow: 1 - haveShare }} />
                  </span>
                  <span className="fp-havebar__legend">
                    <span>{`You have ${formatCurrency(totalAssets)}`}</span>
                    <span>{`You owe ${formatCurrency(totalLiabilities)}`}</span>
                  </span>
                </div>
              )}
            </div>}
            action={<button type="button" className="fp-hero-btn" onClick={() => setShowChooser(true)}>
              <Plus size={18} aria-hidden="true" /> {'Add an account'}
            </button>}
          />
          <AccountsTabs />

          {/* Whose money (once, for every figure), the "?", and the two secondary actions behind one ⋯. */}
          <PageToolbar
            guide="accounts"
            scope={(() => {
              const note = householdScopeNote(members.length);
              return note ? <span>{note}.</span> : <span>{'Your accounts, by hand or from your bank.'}</span>;
            })()}
          >
            <RowMenu label={'More account actions'} items={[
              { key: 'csv', label: 'Import CSV', icon: <Upload size={16} aria-hidden="true" />,
                onSelect: () => setShowCSVImport(true) },
              { key: 'sync', label: syncing ? 'Syncing…' : 'Sync All',
                icon: <RefreshCw size={16} aria-hidden="true" />, onSelect: () => { if (!syncing) void handleSyncAll(); } },
            ]} />
          </PageToolbar>

          {/* The lesson: core's Why card for the debt screen, one line under the hero. */}
          <div className="fp-lesson-slot"><WhyCard screen="debt" /></div>

          {/* The pointer to bank sync, and what happens once a bank is connected (shown once, never stacked with the
              tips card). */}
          {!guideOpen && <FirstVisitCard page="accounts" />}
          <BankSyncCallout />

          {accounts.length === 0 ? (
            <Surface>
              <div className="fp-empty">
                <Wallet size={28} aria-hidden="true" />
                <p>{'No accounts yet. Add one, by bank or by hand, and finPal starts from there.'}</p>
                <button type="button" className="fp-text-btn" onClick={() => setShowChooser(true)}>{'Add an account'}</button>
              </div>
            </Surface>
          ) : (
            <div className="fp-acct-grid">
              <Surface title={'What you have'} titleId="what-you-have" data-testid="what-you-have"
                meta={<b className="fp-surface__total">{totalsKnown ? mask(formatCurrency(totalAssets)) : '—'}</b>}>
                <ul className="fp-list">
                  {haveRows.map((a: any, i: number) => accountRow(a, i))}
                  {investmentTotal > 0 && (
                    <ListRow index={haveRows.length} data-testid="investments-row" icon={<TrendingUp size={19} strokeWidth={1.75} />}
                      title={'Investments'} subtitle={'Your portfolios, at their last prices'}
                      amount={mask(formatCurrency(investmentTotal))}
                      onOpen={() => navigate('/investments')} openLabel={'Open your investments'} />
                  )}
                </ul>
                {haveRows.length === 0 && investmentTotal <= 0 && <p className="fp-empty-line">{'Nothing here yet. Add the account your pay lands in first.'}</p>}
              </Surface>

              <Surface title={'What you owe'} titleId="what-you-owe-card" data-testid="what-you-owe"
                meta={<b className="fp-surface__total" style={{ color: totalLiabilities > 0 ? 'var(--status-over)' : undefined }}>
                  {totalsKnown ? mask(formatMoney(-totalLiabilities, { currency })) : '—'}
                </b>}>
                {oweRows.length > 0 ? (
                  <ul className="fp-list">{oweRows.map((a: any, i: number) => accountRow(a, i))}</ul>
                ) : (
                  <p className="fp-empty-line">{'Nothing owed on these accounts.'}</p>
                )}
                {/* Both payoff orders, neither recommended, inside this card (core's own `debt_compare.py`): keyed on
                    the debts so an edit (a balance, a rate) reloads it. */}
                <WhatYouOwe key={oweRows.map((a: any) => `${a.id}:${a.balance}:${a.apr ?? ''}`).join('|')} />
              </Surface>
            </div>
          )}
        </div>
      </div>

      <AddAccountChooser
        isOpen={showChooser}
        onClose={() => setShowChooser(false)}
        onBank={() => { setShowChooser(false); navigate('/settings?tab=integrations'); }}
        onManual={() => { setShowChooser(false); setShowAddModal(true); }}
      />

      <SlidePanel isOpen={showAddModal} onClose={() => setShowAddModal(false)} title={'Add New Account'}>
        <AddAccountForm
          onSuccess={() => { setShowAddModal(false); loadAccounts(); }}
          onCancel={() => setShowAddModal(false)}
        />
      </SlidePanel>

      {editingAccount && (
        <SlidePanel
          isOpen={showEditModal}
          onClose={() => { setShowEditModal(false); setEditingAccount(null); }}
          title={'Edit Account'}
        >
          <EditAccountForm
            account={editingAccount}
            onSuccess={() => { setShowEditModal(false); setEditingAccount(null); loadAccounts(); }}
            onCancel={() => { setShowEditModal(false); setEditingAccount(null); }}
          />
        </SlidePanel>
      )}

      <CSVImportModal
        isOpen={showCSVImport}
        onClose={() => setShowCSVImport(false)}
        onSuccess={() => {
          setShowCSVImport(false);
          showToast('CSV imported.', 'success');
          loadAccounts();
        }}
        accounts={accounts}
      />
    </>
  );
};

export default Accounts;

import React, { useState, useEffect, useRef } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Lock, Bell, Globe, Palette, Database, Shield, Mail, Key, Eye, EyeOff, Check, Save, Zap, Link, AlertCircle, Info, Download, Trash2, X, Users, Home, ArrowLeft, Tags } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { NUMBER_FORMATS } from '../constants/numberFormats';
import { Currency } from '../types/user';
import { getBranding } from '../config/branding';
import { SimpleFinSettings } from '../components/import/SimpleFinSettings';
import { InvestmentSettings } from '../components/investment/InvestmentSettings';
import { TeamManagement } from '../components/settings/TeamManagement';
import { teamService } from '../services/teamService';
import { railTag, type RailFacts } from '../utils/settingsRailTags';
import { ImportSources } from '../components/settings/ImportSources';
import { AgentAccess } from '../components/settings/AgentAccess';
import { LearningSwitch } from '../components/settings/LearningSwitch';
import { Switch } from '../components/common/Switch';
import { userService } from '../services/userService';
import { useTheme } from '../contexts/ThemeContext';
import { moduleRegistry } from '../modules';
import { moduleService } from '../services/moduleService';
import type { ModuleManifest } from '../modules/registry';
import { DataStatement } from '../components/privacy/DataStatement';
import { FINPAL_PRIVACY, FINPAL_TERMS } from '../constants/links';
import { flexRowGap8, flexRowGap12, flexRowBetween, flexColGap12, flexColGap16, flexColGap20, sectionHeaderStyle, pageContainerStyle, pageMaxWidthStyle, cardStyle, tableStyle } from '../styles/layoutStyles';
import { apiErrorMessage } from '../utils/apiError';
import { useToast } from '../contexts/ToastContext';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { PageGuide } from '../components/guide/PageGuide';
import { GuideButton } from '../components/guide/GuideButton';

// ---------------------------------------------------------------------------
// ModuleCard — per-module hide/show toggle card for Settings > Modules tab
// ---------------------------------------------------------------------------
const ModuleCard: React.FC<{ manifest: ModuleManifest }> = ({ manifest }) => {
  // *** SERVER-SIDE SINCE 2026-09-11. *** This held `module_hidden_${slug}` in
  // localStorage, which meant the choice was per-BROWSER: it did not follow the
  // user to another device and mobile could not see it at all. That is the
  // prerequisite C1f's module chooser was blocked on.
  //
  // Read from the auth store rather than local state, so the sidebar and this
  // card cannot disagree — they now read one value.
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const hidden = (user?.hidden_modules ?? []).includes(manifest.slug);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const toggle = async () => {
    if (saving) return;
    const next = !hidden;
    setSaving(true);
    try {
      // The server returns the WHOLE list, so there is nothing to reconstruct
      // here and no chance of this drifting from what `/me` would say.
      const hiddenNow = await moduleService.setVisible(manifest.slug, !next);
      updateUser({ hidden_modules: hiddenNow });
    } catch (err) {
      // *** NO OPTIMISTIC UPDATE. *** The old localStorage write could not fail;
      // a request can. Flipping the switch first and rolling it back on error
      // shows the user a state the server never accepted.
      showToast(apiErrorMessage(err, "We couldn't save that preference. Try again in a moment."), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 16,
      padding: '16px 20px', borderRadius: 12,
      background: 'var(--bg-card)', border: '1px solid var(--border-light)',
    }}>
      <span style={{ fontSize: 24 }}>{manifest.icon}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{manifest.label}</div>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{manifest.description}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          {hidden ? 'Hidden in sidebar' : 'Visible in sidebar'}
        </span>
        {/* *** A REAL <button role="switch">, NOT A BARE <div onClick>. *** It was a div: no role, no
            keyboard access, no accessible name. Now the shared `Switch`, the same control as "Learn as
            you go" on Preferences (UX audit 2026-11-20 P1-8). */}
        <Switch
          checked={!hidden}
          onChange={() => { void toggle(); }}
          label={`${manifest.label} in sidebar`}
          busy={saving}
        />
      </div>
    </div>
  );
};

const fieldLabelStyle: React.CSSProperties = { display: 'block', color: 'var(--text-secondary)', fontSize: '14px', fontWeight: '500', marginBottom: '8px' };
const sectionTitleStyle: React.CSSProperties = { fontSize: '24px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '24px' };
const bodyTextStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px' };

/* The rail's state tag. Pushed to the right of the label by `marginLeft: auto`
   inside the existing `.nav-item` flex row, so it needs no change to that rule.
   `--text-muted` on `--bg-card`: quieter than the label on purpose, because the
   label is what you click and the tag is what you read. */
const railTagStyle: React.CSSProperties = {
  marginLeft: 'auto',
  fontSize: '11px',
  fontWeight: 600,
  color: 'var(--text-muted)',
  letterSpacing: '0.02em',
  whiteSpace: 'nowrap',
};
const redTextStyle: React.CSSProperties = { color: 'var(--accent-red)', fontSize: '14px', margin: 0 };
const successBannerStyle: React.CSSProperties = { marginTop: '16px', padding: '12px', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', borderRadius: '8px', color: 'var(--brand-green-glow)', fontSize: '14px' };

export const Settings: React.FC = () => {
  // *** SETTINGS EARNS NOTHING AND STILL NEEDS THIS, WHICH IS NOT A
  // CONTRADICTION. *** Spec §5.2 says no act is ADVERTISED here — no act
  // line, no cairn. But a surface is where a mutation can MOVE an act, and
  // a user connects their bank from `SimpleFinSettings.tsx`, so
  // `bank_connected`'s 2,400 coins have to land where they did it.
  useSurfaceCoins('settings');
  const navigate = useNavigate();
  const { user, features } = useAuthStore();
  const { theme } = useTheme();
  const branding = getBranding(user?.default_currency_code || 'USD');
  const [searchParams] = useSearchParams();
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  /**
   * Switch tabs and drop whatever the last form said (#145).
   *
   * *** `saveError` AND `saveSuccess` ARE ONE PIECE OF STATE SHOWN IN THREE TAB
   * BODIES *** — profile, security and data each render `{saveError && ...}` — so a
   * failed password change put "Failed to change password" on the Profile and
   * Data & Privacy tabs too, which is exactly the pair the reporter named. Nothing
   * cleared it: the only effect keyed to `saveError` restores scroll position, and
   * there is no auto-dismiss.
   *
   * Cleared on navigation rather than scoped per form on purpose. Giving each of the
   * three panels its own error state is the tidier fix and a much larger diff across
   * six handlers, and it would leave the same stale message sitting on a tab the user
   * comes back to. A message about a form you have navigated away from is not
   * information.
   */
  const changeTab = (tabId: string) => {
    setSaveError(null);
    setSaveSuccess(false);
    setActiveTab(tabId);
  };
  const [isSaving, setIsSaving] = useState(false);

  const [profileData, setProfileData] = useState({
    name: user?.name || '',
    email: user?.email || '',
    userColor: user?.user_color || 'var(--accent-blue)',
    profileEmoji: user?.profile_emoji || '😊',
    timezone: user?.timezone || 'America/New_York',
    numberLocale: user?.number_locale ?? null,  // #132
    currency: user?.default_currency_code || 'USD'
  });

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  /**
   * *** THESE ARE THE COLUMNS THE API ACTUALLY HAS. D-148. ***
   *
   * The four keys here used to be `budgetAlerts`, `monthlyReports`,
   * `transactionNotifications` and `goalReminders` — hardcoded, never loaded from
   * the user, never sent anywhere. Only ONE of them named a field the API accepts,
   * and two named features that do not exist: there is no goal reminder because
   * there are no savings goals, and "monthly reports" is not a separate preference
   * (the periodic report honours `email`). So Settings and Onboarding, in the same
   * app, did not agree on what a notification preference is.
   *
   * `push` is deliberately NOT offered. finPal has no push stack of any kind — no
   * `expo-notifications`, no APNs entitlement, no device-token column, no sender —
   * and mobile's switch saying "Push Notifications" is being removed for the same
   * reason (owner decision B2). The column stays because removing it is a
   * migration; offering a control for it would be the third lying affordance in
   * this file's history.
   *
   * Seeded from the stored preferences rather than from `true`, so the screen shows
   * what the account actually holds.
   */
  /**
   * *** ONE TOGGLE, BECAUSE ONE PREFERENCE HAS A CONSUMER. D-172. ***
   *
   * D-148 replaced four invented toggles with three real column names and wired
   * them to `PUT /users/profile`. That was better and still wrong: measured across
   * `src/` and `api/`, outside the model and the read/write endpoints,
   * `notification_email` has FIVE consumers (the CSV import review, and the weekly
   * and monthly reports) and `notification_budget_alerts`,
   * `notification_transaction_alerts` and `notification_push` have **zero**.
   *
   * So two of the three toggles persisted a value nothing would ever read — which
   * is arguably worse than the fakes they replaced, because they now SAVE and the
   * screen looks like it worked. That is B2's own sentence ("a control that
   * persists nothing is worse than no control") and D-167's shape, reintroduced by
   * the fix for D-148.
   *
   * There is no sender behind either one: the budget overspend alert (E-10) was
   * DELETED on 2026-09-08, deliberately, and nothing has ever alerted per
   * transaction. The columns stay — dropping them is a migration, and the API still
   * accepts all four so a client with a real use can set them. Only the UI claim is
   * withdrawn.
   *
   * *** RE-ADD A TOGGLE WHEN, AND ONLY WHEN, SOMETHING READS ITS COLUMN. *** The
   * check is one command:
   *   grep -rn --include='*.py' notification_budget_alerts src/ api/
   */
  const NOTIFICATION_LABELS = {
    email: 'Email notifications',
  } as const;

  const [notificationSettings, setNotificationSettings] = useState({
    email: user?.notifications?.email ?? true,
  });

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  /**
   * The household count for the rail's tag, or null.
   *
   * *** FETCHED ONLY FOR AN ADMIN, BECAUSE ONLY AN ADMIN HAS THE SECTION. ***
   * The Household row is filtered out of `tabs` for everyone else — demo1 is
   * not an admin and never sees it — so requesting the member list for them
   * would be a round trip for a tag that cannot render.
   *
   * `TeamManagement` fetches the same list again when the section opens. That is
   * deliberate rather than lifted state: this page needs a COUNT on mount and
   * that component needs the rows plus its own loading and error handling, and
   * coupling them would make the rail's tag depend on a component being
   * mounted. A failure here leaves the count null, which renders no tag at all
   * — never "0 people".
   */
  const [householdCount, setHouseholdCount] = useState<number | null>(null);

  /* *** THE RAIL CARRIES EACH SECTION'S STATE, AND THAT IS THE WHOLE CHANGE. ***
     Settings is nine subjects on one scroll, so the rail was the thing already
     solving it — except it threw away everything it knew, and you had to open a
     section to find out whether it was doing anything. `railTag` supplies the
     fact; see `utils/settingsRailTags.ts` for why each one returns null rather
     than a zero when it does not have the answer.

     *** THIS PAGE DELIBERATELY DOES NOT GET `PageHead`. *** Every other page
     opens with a 27px title, a sentence and a 52px ridge band because every
     other page is ONE subject. Settings has its own two-pane shell, and a band
     inside a 232px rail would be absurd. That is a recorded design decision,
     not a page that was missed — `pageShells.test.ts` says so too. */
  useEffect(() => {
    if (!user?.is_admin) return;
    let cancelled = false;
    (async () => {
      try {
        const members = await teamService.getMembers();
        if (!cancelled) setHouseholdCount(members.length);
      } catch {
        // Left null on purpose: no tag beats a wrong one, and this is a
        // decoration on a rail — it must not raise a toast over a section the
        // user has not asked for.
      }
    })();
    return () => { cancelled = true; };
  }, [user?.is_admin]);

  const railFacts: RailFacts = {
    memberCount: householdCount,
    modules: user?.modules,
    hiddenModules: user?.hidden_modules,
    currency: user?.default_currency_code,
  };

  const tabs = [
    /* *** "Account", NOT "Profile" — THERE ARE TWO OF THOSE AND THE OWNER
       HIT IT. *** `/profile` is the page about what you have done: the shelf
       of gear you own and the badges you have kept up. This tab is where you
       EDIT who you are. Owner, 2026-09-20, after looking for the shelf under
       Settings > Profile and finding a name field: the tab is renamed rather
       than the two being merged, because a Save-changes form does not belong
       on a page about achievements. The `id` stays `profile` so existing
       `?tab=profile` links keep working. */
    { id: 'profile', label: 'Account', icon: <User size={18} /> },
    { id: 'security', label: 'Security', icon: <Lock size={18} /> },
    ...(user?.is_admin ? [{ id: 'household', label: 'Household', icon: <Home size={18} /> }] : []),
    { id: 'integrations', label: 'Integrations', icon: <Link size={18} /> },
    ...(user?.modules && user.modules.length > 0
      ? [{ id: 'modules', label: 'Modules', icon: <Zap size={18} /> }]
      : []),
    // Categories, Transaction Rules and Recurring were tabs here until 2026-08-07.
    // They are FEATURES, not preferences, and they are now first-class nav entries
    // under PLAN at /categories, /rules and /recurring. Settings keeps only actual
    // settings. `settingsHasNoFeatures.test.ts` fails if any of them comes back.
    { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
    { id: 'preferences', label: 'Preferences', icon: <Palette size={18} /> },
    // Navigation A (hosted finPal 2026-11-21, core 2026-12-11): Categories and Rules left the menu and are found here.
    // They stay their own pages (the features-not-settings rule holds): this tab only links to them.
    { id: 'categories-rules', label: 'Categories and rules', icon: <Tags size={18} /> },
    { id: 'data', label: 'Data & Privacy', icon: <Database size={18} /> },
    { id: 'about', label: 'About', icon: <Info size={18} /> }
  ];

  // ?tab=integrations lets another page link straight to a section — the
  // dashboard's import review banner does. Validated against the tabs actually
  // built for this user: `tabs` filters out household/modules by entitlement,
  // but the render guards below are bare `activeTab === ...` equality, so an
  // unchecked param would render a section the tab rail deliberately hides.
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    tabs.some((tab) => tab.id === requestedTab) ? requestedTab! : 'profile'
  );

  const currencies = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD', 'AUD'];
  const timezones = [
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'Europe/London',
    'Europe/Paris',
    'Asia/Tokyo',
    'Asia/Dubai'
  ];

  const profileEmojis = [
    '😊', '😎', '🤓', '🦊', '🐱', '🐶', '🦁', '🐼',
    '🦄', '🐉', '🌟', '🔥', '💎', '🎯', '🚀', '💰',
    '🌈', '🎨', '🎵', '🏆', '⚡', '🍀', '🌺', '🦋',
  ];

  const savedScrollY = useRef(0);

  // Load user data on mount
  useEffect(() => {
    if (user) {
      setProfileData({
        name: user.name || '',
        email: user.email || '',
        userColor: user.user_color || 'var(--accent-blue)',
        profileEmoji: user.profile_emoji || '😊',
        timezone: user.timezone || 'UTC',
        numberLocale: user.number_locale ?? null,  // #132
        currency: user.default_currency_code || 'USD'
      });
    }
  }, [user]);

  // Restore scroll position after save feedback appears (prevents layout-shift jump)
  useEffect(() => {
    if (saveSuccess || saveError) {
      requestAnimationFrame(() => window.scrollTo(0, savedScrollY.current));
    }
  }, [saveSuccess, saveError]);

  const handleProfileSave = async () => {
    savedScrollY.current = window.scrollY;
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      await userService.updateProfile({
        name: profileData.name,
        user_color: profileData.userColor,
        profile_emoji: profileData.profileEmoji,
        timezone: profileData.timezone,
        default_currency_code: profileData.currency as any,
        // #132. Sent even when null: null is a real choice (back to the app default),
        // not an omission, and the API distinguishes the two.
        number_locale: profileData.numberLocale,
      });

      // Update auth store with new user data
      useAuthStore.setState({
        user: {
          ...user!,
          name: profileData.name,
          user_color: profileData.userColor,
          profile_emoji: profileData.profileEmoji,
          timezone: profileData.timezone,
          default_currency_code: profileData.currency as any,
          number_locale: profileData.numberLocale,
        }
      });

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error: any) {
      setSaveError(apiErrorMessage(error, "We couldn't save your account changes. Try again in a moment."));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    savedScrollY.current = window.scrollY;
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    // Validation
    if (!passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword) {
      setSaveError('All password fields are required');
      setIsSaving(false);
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setSaveError('New passwords do not match');
      setIsSaving(false);
      return;
    }

    if (passwordData.newPassword.length < 8) {
      setSaveError('New password must be at least 8 characters long');
      setIsSaving(false);
      return;
    }

    try {
      await userService.changePassword(passwordData.currentPassword, passwordData.newPassword);

      // Clear password fields
      setPasswordData({
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
      });

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error: any) {
      setSaveError(apiErrorMessage(error, "We couldn't change your password. Check your current one and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleNotificationsSave = async () => {
    savedScrollY.current = window.scrollY;
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      // D-148. This used to be the TODO comment above `setSaveSuccess(true)` — the
      // user was shown a success state for a request that was never made.
      const updated = await userService.updateProfile({
        notifications: notificationSettings,
      });
      // Keep the store in step, or navigating away and back re-renders the toggles
      // from a stale user and silently undoes what was just saved.
      useAuthStore.setState({
        user: { ...user!, notifications: { ...user!.notifications, ...notificationSettings } },
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error: any) {
      setSaveError(apiErrorMessage(error, "We couldn't save notification settings. Try again in a moment."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const blob = await userService.exportData();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `finpal-export-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error: any) {
      setSaveError(apiErrorMessage(error, "We couldn't export data. Try again in a moment."));
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      setSaveError('Please enter your password to confirm deletion');
      return;
    }

    setIsDeleting(true);
    setSaveError(null);

    try {
      await userService.deleteAccount(deletePassword);
      // Logout and redirect
      useAuthStore.getState().logout();
      window.location.href = '/login';
    } catch (error: any) {
      setSaveError(apiErrorMessage(error, "We couldn't delete that account. Try again in a moment."));
      setIsDeleting(false);
    }
  };

  return (
    <div className="fp-settings-shell">

      {/* Settings sidebar — mirrors main nav style. Layout lives in finpal-theme.css (D-313): a fixed
          240px pane left the content a ~100px strip at 390px, so under 768px it stacks above it. */}
      <aside className="fp-settings-aside">
        {/* Header */}
        <div style={{ padding: '24px 20px', borderBottom: '1px solid var(--border-light)' }}>
          <button
            onClick={() => navigate('/dashboard')}
            style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 500,
              padding: '8px', borderRadius: '8px', width: '100%',
              transition: 'background 0.15s, color 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--nav-hover)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
          >
            <ArrowLeft size={18} />
            <span>Back</span>
          </button>
          <div style={{ marginTop: '16px', paddingLeft: '8px' }}>
            {/* *** THIS WAS A BARE <div>, SO SETTINGS HAD NO HEADING AT ALL ***
                while its sections were <h2>s underneath nothing. A screen reader
                reading the outline found five level-2 sections and no page.
                Styling is unchanged. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Settings</h1>
              <GuideButton page="settings" />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>Account & preferences</div>
          </div>
        </div>

        {/* Nav */}
        <nav className="fp-settings-nav">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => changeTab(tab.id)}
              className={`nav-item${activeTab === tab.id ? ' active' : ''}`}
              style={{
                border: 'none', cursor: 'pointer',
                background: 'transparent', textAlign: 'left',
              }}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {/* Rendered only when there IS a tag. `railTag` returns null, and
                  a null tag must occupy nothing — an empty chip reads as a
                  value that failed to load. */}
              {railTag(tab.id, railFacts) !== null && (
                <span style={railTagStyle}>{railTag(tab.id, railFacts)}</span>
              )}
            </button>
          ))}
        </nav>

        {/* Footer branding */}
        <div className="fp-settings-aside-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <img src="/finPal.png?v=2611" alt="finPal" style={{ height: '22px', width: 'auto' }} />
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>finPal</span>
          </div>
        </div>
      </aside>

      {/* Content area */}
      <div className="fp-settings-content">
        <div style={{ maxWidth: '860px' }}>
          {/* Settings has no PageHead (a two-pane layout), so it mounts its guide directly. */}
          <PageGuide page="settings" />
          <div style={{ background: 'var(--bg-card)', backdropFilter: 'blur(8px)', border: '1px solid var(--border-light)', borderRadius: '16px', padding: '32px' }}>
              {activeTab === 'profile' && (
                <div>
                  <h2 style={sectionTitleStyle}>Account</h2>

                  {/* Error Message */}
                  {saveError && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '16px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      borderRadius: '8px',
                      marginBottom: '20px'
                    }}>
                      <AlertCircle size={20} style={{ color: 'var(--accent-red)' }} />
                      <p style={redTextStyle}>{saveError}</p>
                    </div>
                  )}

                  <div style={{ marginBottom: '24px' }}>
                    <label style={fieldLabelStyle} htmlFor="settings-name">
                      Full Name
                    </label>
                    <input
                      id="settings-name"
                      type="text"
                      value={profileData.name}
                      onChange={(e) => setProfileData({...profileData, name: e.target.value})}
                      className="fp-input"
                    />
                  </div>

                  <div style={{ marginBottom: '24px' }}>
                    <label style={fieldLabelStyle} htmlFor="settings-email">
                      Email Address
                    </label>
                    <input
                      id="settings-email"
                      type="email"
                      value={profileData.email}
                      disabled
                      style={{
                        width: '100%',
                        padding: '12px',
                        background: 'var(--input-bg)',
                        border: '1px solid var(--input-border)',
                        borderRadius: '8px',
                        color: 'var(--text-muted)',
                        fontSize: '14px',
                        outline: 'none',
                        cursor: 'not-allowed'
                      }}
                    />
                    <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '4px' }}>Email cannot be changed</p>
                  </div>

                  <div style={{ marginBottom: '24px' }}>
                    <label style={fieldLabelStyle}>
                      Your emoji
                    </label>
                    <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginBottom: '12px' }}>
                      Pick an emoji to use as your picture
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '16px' }}>
                      <div style={{
                        width: '64px',
                        height: '64px',
                        borderRadius: '16px',
                        background: 'rgba(21, 128, 61, 0.15)',
                        border: '2px solid rgba(21, 128, 61, 0.3)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '36px',
                        lineHeight: 1
                      }}>
                        {profileData.profileEmoji}
                      </div>
                      <span style={bodyTextStyle}>Current emoji</span>
                    </div>
                    {/* auto-fill, not a fixed 8 columns: 8 x 44px + gaps is 408px, wider than a 390px phone's content area (the overflow walk found it the first time it measured Settings). */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))', gap: '8px' }}>
                      {profileEmojis.map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => setProfileData({...profileData, profileEmoji: emoji})}
                          style={{
                            width: '44px',
                            height: '44px',
                            fontSize: '24px',
                            lineHeight: 1,
                            // A <button> inherits the browser's black, not the theme's text colour: 1.43:1 on the
                            // dark card, which the contrast walk found the first time it captured Settings.
                            color: 'var(--text-primary)',
                            background: profileData.profileEmoji === emoji ? 'rgba(21, 128, 61, 0.2)' : 'var(--surface-hover)',
                            border: profileData.profileEmoji === emoji ? '2px solid #15803d' : '1px solid var(--border-light)',
                            borderRadius: '10px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transition: 'all 0.2s'
                          }}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>


                  <button
                    onClick={handleProfileSave}
                    disabled={isSaving}
                    style={{
                      padding: '12px 24px',
                      background: isSaving ? 'var(--brand-dark-green)' : 'var(--brand-main-green)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '14px',
                      fontWeight: '600',
                      cursor: isSaving ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      transition: 'all 0.3s',
                      opacity: isSaving ? 0.7 : 1
                    }}
                    onMouseEnter={(e) => !isSaving && ((e.target as HTMLButtonElement).style.background = 'var(--brand-dark-green)')}
                    onMouseLeave={(e) => !isSaving && ((e.target as HTMLButtonElement).style.background = 'var(--brand-main-green)')}
                  >
                    <Save size={16} />
                    {isSaving ? 'Saving...' : 'Save Changes'}
                  </button>

                  {saveSuccess && (
                    <div style={successBannerStyle}>
                      Settings saved.
                    </div>
                  )}

                  {/* The other half of the Basecamp rename: this tab is WHO YOU
                      ARE; what you have earned is one link away. */}
                  <p className="fp-hint" style={{
                    margin: '20px 0 0', paddingTop: 16, borderTop: '1px solid var(--border-light)',
                  }}>
                    Your badges and gear live on your basecamp.{' '}
                    <a href="/basecamp" data-testid="settings-to-basecamp"
                      onClick={(e) => { e.preventDefault(); navigate('/basecamp'); }}
                      style={{ color: 'var(--g-ink)', fontWeight: 600 }}>
                      See your basecamp →
                    </a>
                  </p>
                </div>
              )}

              {activeTab === 'security' && (
                <div>
                  <h2 style={sectionTitleStyle}>Security Settings</h2>

                  {/* Error Message */}
                  {saveError && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '16px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      borderRadius: '8px',
                      marginBottom: '20px'
                    }}>
                      <AlertCircle size={20} style={{ color: 'var(--accent-red)' }} />
                      <p style={redTextStyle}>{saveError}</p>
                    </div>
                  )}

                  {/* Success Message */}
                  {saveSuccess && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '16px',
                      background: 'rgba(34, 197, 94, 0.1)',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      borderRadius: '8px',
                      marginBottom: '20px'
                    }}>
                      <Check size={20} style={{ color: 'var(--brand-green-glow)' }} />
                      <p style={{ color: 'var(--brand-green-glow)', fontSize: '14px', fontWeight: '600', margin: 0 }}>Password changed.</p>
                    </div>
                  )}

                  <div style={{ marginBottom: '24px' }}>
                    <label style={fieldLabelStyle}>
                      Current Password
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showCurrentPassword ? 'text' : 'password'}
                        value={passwordData.currentPassword}
                        onChange={(e) => setPasswordData({...passwordData, currentPassword: e.target.value})}
                        placeholder="Enter current password"
                        style={{
                          width: '100%',
                          padding: '12px 44px 12px 12px',
                          background: 'var(--input-bg)',
                          border: '1px solid var(--input-border)',
                          borderRadius: '8px',
                          color: 'var(--text-primary)',
                          fontSize: '14px',
                          outline: 'none'
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                        style={{
                          position: 'absolute',
                          right: '12px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: '4px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                      >
                        {showCurrentPassword ? <EyeOff size={20} color="#64748b" /> : <Eye size={20} color="#64748b" />}
                      </button>
                    </div>
                  </div>

                  <div style={{ marginBottom: '24px' }}>
                    <label style={fieldLabelStyle}>
                      New Password
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={passwordData.newPassword}
                        onChange={(e) => setPasswordData({...passwordData, newPassword: e.target.value})}
                        placeholder="Enter new password"
                        style={{
                          width: '100%',
                          padding: '12px 44px 12px 12px',
                          background: 'var(--input-bg)',
                          border: '1px solid var(--input-border)',
                          borderRadius: '8px',
                          color: 'var(--text-primary)',
                          fontSize: '14px',
                          outline: 'none'
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        style={{
                          position: 'absolute',
                          right: '12px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: '4px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                      >
                        {showNewPassword ? <EyeOff size={20} color="#64748b" /> : <Eye size={20} color="#64748b" />}
                      </button>
                    </div>
                  </div>

                  <div style={{ marginBottom: '32px' }}>
                    <label style={fieldLabelStyle}>
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      value={passwordData.confirmPassword}
                      onChange={(e) => setPasswordData({...passwordData, confirmPassword: e.target.value})}
                      placeholder="Confirm new password"
                      className="fp-input"
                    />
                  </div>

                  <button
                    onClick={handlePasswordChange}
                    disabled={isSaving}
                    style={{
                      padding: '12px 24px',
                      background: isSaving ? 'var(--brand-dark-green)' : 'var(--brand-main-green)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '14px',
                      fontWeight: '600',
                      cursor: isSaving ? 'not-allowed' : 'pointer',
                      transition: 'all 0.3s',
                      opacity: isSaving ? 0.7 : 1
                    }}
                    onMouseEnter={(e) => !isSaving && ((e.target as HTMLButtonElement).style.background = 'var(--brand-dark-green)')}
                    onMouseLeave={(e) => !isSaving && ((e.target as HTMLButtonElement).style.background = 'var(--brand-main-green)')}
                  >
                    {isSaving ? 'Updating...' : 'Update Password'}
                  </button>

                  <div style={{ marginTop: '32px', padding: '16px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', gap: '12px' }}>
                      <Shield size={20} color="#3b82f6" style={{ flexShrink: 0 }} />
                      <div>
                        <p style={{ color: 'var(--accent-blue)', fontWeight: '600', fontSize: '14px', marginBottom: '4px' }}>Password Requirements</p>
                        <ul style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.6', margin: 0, paddingLeft: '20px' }}>
                          <li>At least 8 characters long</li>
                          <li>Contains uppercase and lowercase letters</li>
                          <li>Includes at least one number</li>
                          <li>Has at least one special character</li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'household' && (
                <TeamManagement />
              )}

              {activeTab === 'integrations' && (
                <div>
                  <h2 style={sectionTitleStyle}>
                    Integrations
                  </h2>
                  {/* A one-line contents list. Everything below was already here and was
                      still asked for as a new feature, because the panel names did not
                      use the words people search for. */}
                  <p className="fp-hint-block" style={{ marginBottom: '24px' }}>
                    Bank sync, investment prices, <strong>folder watch</strong> for
                    automatic CSV import, and access tokens for the API and{' '}
                    <strong>MCP</strong> clients.
                  </p>

                  {/* SimpleFin */}
                  {features?.simplefin !== false ? (
                    <div style={{ marginBottom: '32px' }}>
                      <h3 className="fp-section-title">
                        SimpleFin
                      </h3>
                      <p className="fp-hint-block">
                        Connect your bank accounts automatically with SimpleFin. Import transactions and keep your accounts in sync.
                      </p>
                      <SimpleFinSettings />
                    </div>
                  ) : (
                    <div style={{ marginBottom: '32px', padding: '16px', background: 'var(--surface-hover)', border: '1px solid var(--border-light)', borderRadius: '8px' }}>
                      <h3 style={{ fontSize: '18px', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '8px' }}>SimpleFin</h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>SimpleFin is not enabled on this server. Set <code>SIMPLEFIN_ENABLED=true</code> to activate it.</p>
                    </div>
                  )}

                  {/* Investment Tracking */}
                  {features?.investments !== false ? (
                    <div style={{ marginBottom: '32px' }}>
                      <h3 className="fp-section-title">
                        Investment Tracking
                      </h3>
                      <p className="fp-hint-block">
                        Track your stocks, ETFs, and other investments. Monitor portfolio performance and get real-time quotes.
                      </p>
                      <InvestmentSettings />
                    </div>
                  ) : (
                    <div style={{ marginBottom: '32px', padding: '16px', background: 'var(--surface-hover)', border: '1px solid var(--border-light)', borderRadius: '8px' }}>
                      <h3 style={{ fontSize: '18px', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '8px' }}>Investment Tracking</h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Investment tracking is not enabled on this server. Set <code>INVESTMENT_TRACKING_ENABLED=true</code> to activate it.</p>
                    </div>
                  )}

                  {/* Automatic CSV import — admin only, mirroring the server's
                      _require_admin gate on /api/v1/import-sources */}
                  {user?.is_admin && (
                    <div style={{ marginBottom: '32px' }}>
                      <h3 className="fp-section-title">
                        Automatic CSV Import
                      </h3>
                      <p className="fp-hint-block">
                        Watch a folder on the server and import any CSV dropped into it. Import the
                        first file of a new bank format manually so the column mapping is learned.
                      </p>
                      <ImportSources />
                    </div>
                  )}

                  {/* Agent access — deliberately not admin-gated: tokens are
                      per-user and reach only that user's own data */}
                  <div style={{ marginBottom: '32px' }}>
                    <h3 className="fp-section-title">
                      Agent Access
                    </h3>
                    <p className="fp-hint-block">
                      Give an LLM or a script read access to your data, and let it
                      propose corrections. Changes that create transactions or move
                      budgets wait for your approval.
                    </p>
                    <AgentAccess />
                  </div>
                </div>
              )}

              {activeTab === 'modules' && (
                <div>
                  <h2 style={{ fontSize: '24px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '8px' }}>Modules</h2>
                  <p style={{ color: 'var(--text-secondary)', marginBottom: '24px', fontSize: '14px' }}>
                    Modules are features granted by your plan. You can hide them from the sidebar without losing access.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {moduleRegistry
                      .filter(m => user?.modules?.includes(m.slug))
                      .map(m => <ModuleCard key={m.slug} manifest={m} />)}
                  </div>
                </div>
              )}

              {activeTab === 'notifications' && (
                <div>
                  <h2 style={sectionTitleStyle}>Notification Preferences</h2>

                  {Object.entries(notificationSettings).map(([key, value]) => (
                    <div key={key} style={{
                      padding: '16px',
                      background: 'var(--surface-hover)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '8px',
                      marginBottom: '12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <div>
                        <p style={{ color: 'var(--text-primary)', fontWeight: '500', fontSize: '14px', marginBottom: '4px' }}>
                          {NOTIFICATION_LABELS[key as keyof typeof NOTIFICATION_LABELS]}
                        </p>
                        <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                          {key === 'email' && 'Import reviews and your weekly and monthly spending report'}
                        </p>
                      </div>
                      {/* *** A LABEL WRAPPING ONLY A SWITCH NAMES NOTHING. ***
                          The visible text sits in a sibling <p>, so the toggle
                          itself reached the accessibility tree unnamed and axe
                          reported `label`. The name is the notification's own
                          label rather than "toggle", because a row of five
                          switches all called "toggle" is the same problem in a
                          different shape. */}
                      <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '24px' }}>
                        <input
                          type="checkbox"
                          aria-label={NOTIFICATION_LABELS[key as keyof typeof NOTIFICATION_LABELS]}
                          checked={value}
                          onChange={(e) => setNotificationSettings({...notificationSettings, [key]: e.target.checked})}
                          style={{ opacity: 0, width: 0, height: 0 }}
                        />
                        <span style={{
                          position: 'absolute',
                          cursor: 'pointer',
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          background: value ? 'var(--brand-main-green)' : 'var(--border-medium)',
                          borderRadius: '24px',
                          transition: '0.3s'
                        }}>
                          <span style={{
                            position: 'absolute',
                            content: '',
                            height: '18px',
                            width: '18px',
                            left: value ? '26px' : '3px',
                            bottom: '3px',
                            background: 'white',
                            borderRadius: '50%',
                            transition: '0.3s'
                          }}></span>
                        </span>
                      </label>
                    </div>
                  ))}

                  <button
                    onClick={handleNotificationsSave}
                    disabled={isSaving}
                    style={{
                      marginTop: '20px',
                      padding: '12px 24px',
                      background: isSaving ? 'var(--brand-dark-green)' : 'var(--brand-main-green)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '14px',
                      fontWeight: '600',
                      cursor: isSaving ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      transition: 'all 0.3s',
                      opacity: isSaving ? 0.7 : 1
                    }}
                    onMouseEnter={(e) => !isSaving && ((e.target as HTMLButtonElement).style.background = 'var(--brand-dark-green)')}
                    onMouseLeave={(e) => !isSaving && ((e.target as HTMLButtonElement).style.background = 'var(--brand-main-green)')}
                  >
                    <Save size={16} />
                    {isSaving ? 'Saving...' : 'Save Preferences'}
                  </button>

                  {saveSuccess && (
                    <div style={successBannerStyle}>
                      Notification preferences saved.
                    </div>
                  )}
                </div>
              )}

              {/* *** THIS TAB RENDERED A HEADING AND NOTHING ELSE. *** Eleven
                  lines: "App Preferences / Customize your app experience." and
                  then it closed. A nav item that leads to an empty page is the
                  affordance-that-does-nothing shape, and the owner found it by
                  clicking on it.

                  *** THE THREE FIELDS BELOW MOVED HERE FROM THE ACCOUNT TAB,
                  WHERE THEY NEVER BELONGED. *** Currency, timezone and number
                  format are how the app BEHAVES for you; name, email and emoji
                  are who you are. One tab was carrying both and the other was
                  carrying nothing.

                  *** THEY SHARE THE ACCOUNT TAB'S STATE AND SAVE, AND THAT IS
                  WHY THEY ARE INLINE RATHER THAN IN `PreferencesTab`. ***
                  `profileData` and `handleProfileSave` live in this component
                  and submit one payload; splitting the fields into a child
                  would mean either lifting state for no gain or a second
                  endpoint for one form. */}
              {activeTab === 'preferences' && (
                <div>
                  <h2 style={sectionTitleStyle}>Preferences</h2>
                  <p className="fp-hint" style={{ marginBottom: 28 }}>
                    How finPal behaves for you. These change what you see, never
                    what is stored.
                  </p>

                  {/* Here rather than on the Modules tab: that tab is absent for a plan with no
                      modules, and this switch is for everyone. */}
                  <div style={{ marginBottom: '24px' }}>
                    <LearningSwitch />
                  </div>

                  <div style={{ marginBottom: '24px' }}>
                    {/* *** A <label> THAT NAMES NOTHING IS DECORATIVE TEXT. ***
                        These three read correctly on screen and were invisible to
                        the accessibility tree: no `htmlFor`, no `id`, and the
                        control not nested inside the label, so axe reported
                        `select-name` and a screen reader announced an unnamed
                        combo box. Associating them costs one attribute each and
                        changes nothing visually. */}
                    <label style={fieldLabelStyle} htmlFor="settings-currency">
                      Default Currency
                    </label>
                    <select
                      id="settings-currency"
                      value={profileData.currency}
                      onChange={(e) => setProfileData({...profileData, currency: e.target.value as Currency})}
                      className="fp-input"
                      style={{ cursor: 'pointer' }}
                    >
                      {currencies.map((curr) => (
                        <option key={curr} value={curr} style={{ background: 'var(--bg-secondary)' }}>{curr}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ marginBottom: '32px' }}>
                    <label style={fieldLabelStyle} htmlFor="settings-timezone">
                      Timezone
                    </label>
                    <select
                      id="settings-timezone"
                      value={profileData.timezone}
                      onChange={(e) => setProfileData({...profileData, timezone: e.target.value})}
                      className="fp-input"
                      style={{ cursor: 'pointer' }}
                    >
                      {timezones.map((tz) => (
                        <option key={tz} value={tz} style={{ background: 'var(--bg-secondary)' }}>{tz}</option>
                      ))}
                    </select>
                  </div>

                  {/* Number format — #132. Reachable from settings and not only from
                      onboarding, because the person who asked for it is already
                      onboarded and would otherwise have no way to use it. */}
                  <div style={{ marginBottom: '32px' }}>
                    <label style={fieldLabelStyle} htmlFor="settings-number-format">
                      Number format
                    </label>
                    <select
                      id="settings-number-format"
                      value={profileData.numberLocale ?? ''}
                      onChange={(e) => setProfileData({
                        ...profileData,
                        numberLocale: e.target.value === '' ? null : e.target.value,
                      })}
                      className="fp-input"
                      style={{ cursor: 'pointer' }}
                    >
                      {NUMBER_FORMATS.map((format) => (
                        <option
                          key={format.value ?? 'default'}
                          value={format.value ?? ''}
                          style={{ background: 'var(--bg-secondary)' }}
                        >
                          {format.label} — {format.hint}
                        </option>
                      ))}
                    </select>
                    <p className="fp-hint">
                      How amounts are shown throughout finPal. Typing an amount accepts
                      either a comma or a dot whichever you choose.
                    </p>
                  </div>

                  <button
                    onClick={handleProfileSave}
                    disabled={isSaving}
                    style={{
                      padding: '12px 24px',
                      background: isSaving ? 'var(--brand-dark-green)' : 'var(--brand-main-green)',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '14px',
                      fontWeight: '600',
                      cursor: isSaving ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <Save size={16} />
                    {isSaving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              )}

              {activeTab === 'categories-rules' && (
                <div data-testid="settings-categories-rules">
                  <h2 style={sectionTitleStyle}>Categories and rules</h2>
                  <p className="fp-hint" style={{ marginTop: 0 }}>The names your money is sorted by, and the rules that sort new transactions for you.</p>
                  <div className="fp-settings-cards">
                    <RouterLink to="/categories" className="fp-settings-card">
                      <b>Categories</b>
                      <span>Add, rename or group categories, and choose each one's kind: fixed, flexible or non-monthly.</span>
                    </RouterLink>
                    <RouterLink to="/rules" className="fp-settings-card">
                      <b>Rules</b>
                      <span>Sort new transactions automatically, by description, amount or account.</span>
                    </RouterLink>
                  </div>
                </div>
              )}

              {activeTab === 'data' && (
                <div>
                  <h2 style={sectionTitleStyle}>Data & Privacy</h2>

                  {/* *** THE STATEMENT GOES FIRST, ABOVE EXPORT AND DELETE. ***
                      Owner requirement 2026-09-14: users must know what they
                      tell finPal about their money never leaves their server
                      and is only used for their own account. This tab already
                      held the two ACTIONS (export, delete) and never said the
                      thing the actions imply. Renders nothing if the copy
                      cannot be fetched — see DataStatement. */}
                  <DataStatement showOperatorNote />

                  {/* *** THE TWO DEDICATED PAGES, WHICH THIS TAB HAD NO ROUTE TO
                      AT ALL *** (owner, 2026-09-14: "dont we already have a page
                      dedicated to it"). There is one, it is live, and the only
                      link to it in this client was on the REGISTER page — so a
                      signed-in user could not reach it from the tab named Data &
                      Privacy. Mobile groups the statement with these same two
                      rows; this is the same grouping, and the URLs come from
                      `constants/links.ts` so the host is spelled once (D-201,
                      D-216).

                      The statement stays in the app rather than becoming a link:
                      those pages are palStack's, about the hosted product, and
                      this statement is about THIS instance.

                      *** THE LINK COLOUR IS THE THEME TOKEN, AND MEASURING IS
                      WHAT CAUGHT THAT. *** The first draft copied Register's
                      literal `#15803d`, which is right there because an auth
                      card is always light. This tab follows the theme:
                      `#15803d` on dark's `--kt-card` (#16241A) measures
                      **3.22:1**, an AA failure. `var(--kt-green)` is
                      theme-aware — **4.87:1** light (#15803d on #FBFCF9) and
                      **8.21:1** dark (#5FCE8B on #16241A). */}
                  <p style={{
                    fontSize: '0.8125rem',
                    color: 'var(--text-secondary)',
                    margin: '-8px 0 24px',
                  }}>
                    <a
                      href={FINPAL_PRIVACY}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--kt-green)', textDecoration: 'none' }}
                    >
                      Privacy Policy
                    </a>
                    {' · '}
                    <a
                      href={FINPAL_TERMS}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--kt-green)', textDecoration: 'none' }}
                    >
                      Terms of Service
                    </a>
                  </p>

                  {/* Error Message */}
                  {saveError && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '16px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      borderRadius: '8px',
                      marginBottom: '20px'
                    }}>
                      <AlertCircle size={20} style={{ color: 'var(--accent-red)' }} />
                      <p style={redTextStyle}>{saveError}</p>
                    </div>
                  )}

                  <div style={{ marginBottom: '24px', padding: '16px', background: 'var(--surface-hover)', border: '1px solid var(--border-light)', borderRadius: '8px' }}>
                    <h3 style={{ color: 'var(--text-primary)', fontSize: '16px', fontWeight: '600', marginBottom: '8px' }}>Export Your Data</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '12px' }}>Download all your financial data in JSON format</p>
                    <button
                      onClick={handleExportData}
                      disabled={isExporting}
                      style={{
                        padding: '10px 20px',
                        background: 'var(--btn-secondary-bg)',
                        border: '1px solid var(--btn-secondary-border)',
                        borderRadius: '8px',
                        color: 'var(--btn-secondary-text)',
                        fontSize: '14px',
                        cursor: isExporting ? 'not-allowed' : 'pointer',
                        transition: 'all 0.3s',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        opacity: isExporting ? 0.7 : 1
                      }}
                    >
                      <Download size={16} />
                      {isExporting ? 'Exporting...' : 'Export Data'}
                    </button>
                  </div>

                  <div style={{ padding: '16px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px' }}>
                    <h3 style={{ color: 'var(--accent-red)', fontSize: '16px', fontWeight: '600', marginBottom: '8px' }}>Delete Account</h3>
                    <p style={{ color: 'var(--re-ink)', fontSize: '14px', marginBottom: '12px' }}>Permanently delete your account and all associated data</p>
                    <button
                      onClick={() => setShowDeleteModal(true)}
                      style={{
                        padding: '10px 20px',
                        background: 'rgba(239, 68, 68, 0.2)',
                        border: '1px solid rgba(239, 68, 68, 0.5)',
                        borderRadius: '8px',
                        color: 'var(--accent-red)',
                        fontSize: '14px',
                        cursor: 'pointer',
                        fontWeight: '600',
                        transition: 'all 0.3s',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}
                    >
                      <Trash2 size={16} />
                      Delete Account
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'about' && (
                <div>
                  <h2 style={sectionTitleStyle}>About finPal</h2>

                  {/* *** ONBOARDING RUNS ONCE AND NOTHING LINKED BACK TO IT ***
                      (owner, 2026-09-14: "the onboaridng happens once and user
                      can enable it in settings agai right"). Everything the flow
                      SETS was already re-reachable from these tabs — currency,
                      timezone, number format, the module chooser, the data
                      statement — but the screens that EXPLAIN mountains, coins,
                      gear and badges were reachable only by typing the URL.

                      `/onboarding` is declared `requireOnboarding={false}`, so
                      it renders for a user who has finished it; completing it
                      again re-asserts the same flag with the same answers. A
                      link, therefore, and not a flag reset: nothing has to be
                      un-done to read something again. Mobile has the same row.
                      */}
                  <button
                    onClick={() => navigate('/onboarding')}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      marginBottom: '24px',
                      padding: '16px 20px',
                      background: 'var(--surface-hover)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                      Show the introduction again
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
                      Mountains, coins, gear and badges
                    </div>
                  </button>

                  <div style={{ marginBottom: '24px', padding: '24px', background: 'var(--surface-hover)', border: '1px solid var(--border-light)', borderRadius: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px' }}>
                      <img
                        src="/finPal.png?v=2611"
                        alt="finPal"
                        style={{ height: '64px', width: 'auto' }}
                      />
                      <div>
                        <h3 style={{ color: 'var(--text-primary)', fontSize: '20px', fontWeight: '600', marginBottom: '4px' }}>finPal</h3>
                        <p style={bodyTextStyle}>Version 1.0.0</p>
                      </div>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
                      A modern, privacy-first personal finance management application. Track expenses, manage budgets,
                      split shared costs with your household, and gain insights into your spending habits.
                    </p>
                  </div>

                  <div style={{ marginBottom: '24px', padding: '20px', background: 'var(--surface-hover)', border: '1px solid var(--border-light)', borderRadius: '12px' }}>
                    <h3 style={{ color: 'var(--text-primary)', fontSize: '16px', fontWeight: '600', marginBottom: '16px' }}>Features</h3>
                    <ul style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '2', paddingLeft: '20px', margin: 0 }}>
                      <li>Multi-currency expense tracking</li>
                      <li>Smart auto-categorization with custom rules</li>
                      <li>Budget management with rollover support</li>
                      <li>Bill splitting with group expense tracking</li>
                      <li>Bank integration via SimpleFin</li>
                      <li>Investment portfolio tracking</li>
                      <li>Recurring transaction detection</li>
                      <li>Detailed analytics and reports</li>
                    </ul>
                  </div>

                  <div style={{ padding: '20px', background: 'var(--surface-hover)', border: '1px solid var(--border-light)', borderRadius: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                      <img
                        src="/palStack.png?v=2611"
                        alt="palStack"
                        style={{ height: '32px', width: 'auto' }}
                      />
                      <h3 style={{ color: 'var(--text-primary)', fontSize: '16px', fontWeight: '600' }}>Part of {branding.parentBrand}</h3>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', marginBottom: '12px' }}>
                      finPal is part of the {branding.parentBrand} ecosystem - a suite of privacy-focused
                      productivity tools designed to help you manage your digital life.
                    </p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '13px', fontStyle: 'italic' }}>
                      "That's what pals do – they show up and help with the everyday stuff."
                    </p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '16px' }}>
                      {/* "finPal Core", not "finPal": the project is dual licensed —
                          this repository is the AGPL Core, and Premium is
                          proprietary. Claiming the whole product is free software
                          would be wrong in the other direction. */}
                      © {new Date().getFullYear()} {branding.parentBrand} · finPal Core is
                      free software under the{' '}
                      <a
                        href="https://www.gnu.org/licenses/agpl-3.0.html"
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}
                      >
                        AGPL-3.0
                      </a>
                      {'. '}
                      {/* AGPL-3.0 section 13: a program users interact with over a
                          network must offer them its source. finPal is served over
                          HTTP, so this link is a licence obligation, not a courtesy. */}
                      <a
                        href="https://github.com/palStack-io/finpal-core"
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}
                      >
                        Get the source code
                      </a>
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '32px', borderTop: '1px solid var(--border-light)', marginTop: '40px' }}>
              <img src="/palStack.png?v=2611" alt="palStack" style={{ height: '24px', width: 'auto', opacity: 0.7 }} />
              <p className="fp-meta">Part of the {branding.parentBrand} ecosystem</p>
            </div>
          </div>
        </div>

      {showDeleteModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'var(--overlay-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            background: 'var(--bg-secondary)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '16px',
            padding: '32px',
            maxWidth: '450px',
            width: '90%'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h3 style={{ color: 'var(--accent-red)', fontSize: '20px', fontWeight: '600', margin: 0 }}>Delete Account</h3>
              <button
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeletePassword('');
                  setSaveError(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={24} />
              </button>
            </div>

            <div style={{
              padding: '16px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: '8px',
              marginBottom: '24px'
            }}>
              <p style={{ color: 'var(--re-ink)', fontSize: '14px', margin: 0, lineHeight: '1.6' }}>
                <strong>Warning:</strong> This action is permanent and cannot be undone. All your data including
                transactions, accounts, budgets, and settings will be permanently deleted.
              </p>
            </div>

            {saveError && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '8px',
                marginBottom: '16px'
              }}>
                <AlertCircle size={18} style={{ color: 'var(--accent-red)' }} />
                <p style={{ color: 'var(--accent-red)', fontSize: '13px', margin: 0 }}>{saveError}</p>
              </div>
            )}

            <div style={{ marginBottom: '24px' }}>
              <label style={fieldLabelStyle}>
                Enter your password to confirm
              </label>
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Your password"
                className="fp-input"
              />
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeletePassword('');
                  setSaveError(null);
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: 'var(--btn-secondary-bg)',
                  border: '1px solid var(--btn-secondary-border)',
                  borderRadius: '8px',
                  color: 'var(--btn-secondary-text)',
                  fontSize: '14px',
                  cursor: 'pointer',
                  fontWeight: '500'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={isDeleting || !deletePassword}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: isDeleting ? '#7f1d1d' : '#dc2626',
                  border: 'none',
                  borderRadius: '8px',
                  color: 'white',
                  fontSize: '14px',
                  cursor: isDeleting || !deletePassword ? 'not-allowed' : 'pointer',
                  fontWeight: '600',
                  opacity: isDeleting || !deletePassword ? 0.7 : 1
                }}
              >
                {isDeleting ? 'Deleting...' : 'Delete My Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ── Preferences Tab ────────────────────────────────────────────────────────



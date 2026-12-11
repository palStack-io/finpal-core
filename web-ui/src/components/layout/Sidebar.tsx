import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Target,
  TrendingUp,
  Users,
  Flag,
  Sun,
  Moon,
  LogOut,
  ChevronRight,
  ChevronDown,
  GraduationCap,
} from 'lucide-react';
import { Data } from '../common/Data';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuthStore } from '../../store/authStore';
import { moduleRegistry } from '../../modules';
import { MODULE_SLUG as LEARN_SLUG } from '../../modules/learnpal/manifest';
import { useReviewStore } from '../../store/reviewStore';
import type { ModuleManifest } from '../../modules/registry';
import { useCoinBalance, useOpenSurfaces } from '../../contexts/CoinAwardContext';
import { Cairn } from '../Cairn';

/** The avatar is the person's own emoji when they picked one (their content, not our copy), else their initials. */
const initials = (name?: string | null) =>
  (name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '·';

/**
 * The rail's vocabulary, shared with the phone's Menu tab (`app/(tabs)/more.tsx`); `informationArchitecture.test.ts`
 * fails if the two diverge.
 */
export const NAV_GROUP_HEADINGS = ['Menu', 'Modules'] as const;

/*
 * *** NAVIGATION A (hosted finPal 2026-11-21; core 2026-12-11). *** One list, no group headings: the pages, with Learn
 * after Goals when learnPal is on. Review and Recurring are tabs on Transactions, Investments a tab on Accounts,
 * Categories and Rules sit in Settings ("Categories and rules"), and Basecamp, Kit and Settings are in the menu under
 * the person's name. Every old route still answers. Core has no Ask, so the list starts at the Dashboard, which is where
 * sign-in lands.
 */
const navGroups = [
  {
    heading: 'Menu',
    items: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Transactions', path: '/transactions', icon: ArrowLeftRight },
      { name: 'Budgets', path: '/budgets', icon: Target },
      { name: 'Analytics', path: '/analytics', icon: TrendingUp },
      { name: 'Accounts', path: '/accounts', icon: Wallet },
      { name: 'Goals', path: '/goals', icon: Flag },
      { name: 'Groups', path: '/groups', icon: Users },
    ],
  },
];

/** Learn goes after Goals, only when learnPal is on and not hidden (its range and lessons are linked from Learn). */
const LEARN_ITEM = { name: 'Learn', path: `/${LEARN_SLUG}`, icon: GraduationCap };

/**
 * The menu under the person's name: Basecamp, Kit (with the coins to spend), Settings and the theme. Hosted finPal
 * moved Basecamp and Kit onto Learn's "Your climb"; core keeps them here until its Learn has that card.
 * A disclosure, not an ARIA menu: real links in a list; Escape and an outside click close it, and focus returns.
 */
const ProfileMenu: React.FC<{
  name: React.ReactNode; initials: string; coins: number | null; theme: string; onToggleTheme: () => void;
}> = ({ name, initials: ini, coins, theme, onToggleTheme }) => {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const location = useLocation();
  React.useEffect(() => { setOpen(false); }, [location.pathname]);
  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div className="profile-menu" ref={box}>
      <button ref={button} type="button" className="profile-menu__button" data-rail-keep-open aria-expanded={open}
        aria-controls="profile-menu-panel" onClick={() => setOpen((o) => !o)}>
        <span className="user-avatar" aria-hidden="true">{ini}</span>
        <span className="profile-menu__name">{name}</span>
        <ChevronDown size={16} aria-hidden="true" className="profile-menu__chev" />
      </button>
      {open && (
        <div id="profile-menu-panel" className="profile-menu__panel">
          <NavLink to="/basecamp" className="profile-menu__item">Basecamp</NavLink>
          <NavLink to="/kit" className="profile-menu__item">
            Kit
            {/* The purse: ambient text, not an alert pill; absent when not asked yet (null) and at zero. */}
            {coins !== null && coins > 0 && (
              <span aria-label={`${coins} coins to spend`}
                style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: 'var(--status-warn)' }}>
                {coins.toLocaleString()}
              </span>
            )}
          </NavLink>
          <NavLink to="/settings" className="profile-menu__item">Settings</NavLink>
          <button type="button" className="profile-menu__item" data-rail-keep-open onClick={onToggleTheme}>
            {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            {theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          </button>
        </div>
      )}
    </div>
  );
};

/*
 * *** THE RAIL'S SECTION HEADINGS WERE 1.52:1 IN LIGHT AND 2.61:1 IN DARK —
 * BELOW AA IN BOTH THEMES, WHICH IS WORSE THAN THE MODULE LABELS BELOW. ***
 *
 * `rgba(148,163,184,0.5)` is slate-400 at HALF alpha: #c8d0d9 over the light
 * sidebar and #556469 over the dark one. "INSIGHT", "SHARED" and "MODULES" are
 * 10px uppercase text — too small for the large-text exemption — so 4.5:1 is
 * the floor and neither theme came near it.
 *
 * *** THE HIERARCHY IS CARRIED BY SIZE, WEIGHT, CASE AND TRACKING, NOT BY
 * FADING THE TEXT. *** That is the whole point: a heading reads as a heading
 * here because it is 10px, 700, uppercase and letterspaced beside 14px
 * sentence-case items. Turning the contrast down was doing a job four other
 * properties already do, and it did that job by making the text illegible.
 * `--text-secondary` is 5.77:1 light and 7.22:1 dark and the rail still reads
 * with exactly the same structure.
 */
const navGroupHeadingStyle: React.CSSProperties = {
  padding: '4px 12px 2px',
  fontSize: 10,
  fontWeight: 700,
  color: 'var(--text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  fontFamily: 'var(--font-sans)',
};

const NavGroupHeading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={navGroupHeadingStyle}>{children}</div>
);


// ---------------------------------------------------------------------------
// ModuleNavSection — renders one module's sidebar nav section
// ---------------------------------------------------------------------------

const ModuleNavSection: React.FC<{ manifest: ModuleManifest }> = ({ manifest }) => {
  const { user } = useAuthStore();
  const openKey = `module_nav_open_${manifest.slug}`;

  const [open, setOpen] = useState<boolean>(() => {
    try { return localStorage.getItem(openKey) === 'true'; } catch { return false; }
  });
  const [alertCount, setAlertCount] = useState(0);

  useEffect(() => {
    const hasAlertLinks = manifest.navLinks.some(l => l.hasAlert);
    if (!hasAlertLinks) return;
    if (manifest.slug === 'pointspal') {
      import('../../modules/pointspal/service').then(({ pointspalService }) => {
        pointspalService.getAlerts().then((alerts: any[]) => {
          setAlertCount(alerts.filter((a: any) => !a.dismissed).length);
        }).catch(() => {});
      });
    }
  }, [manifest.slug, manifest.navLinks]);

  const toggle = () => {
    setOpen(prev => {
      const next = !prev;
      try { localStorage.setItem(openKey, String(next)); } catch {}
      return next;
    });
  };

  return (
    <>
      <div
        onClick={toggle}
        /* *** THIS READ AS DISABLED, AND IT WAS 2.13:1. ***
           The colour was `rgba(148,163,184,0.85)` — slate-400 at 85% alpha,
           hardcoded, where every sibling nav item takes `--text-secondary` from
           the `.nav-item` role class. Composited over the light sidebar
           (`--bg-secondary` = #FBFCF9) that is **#a3b0c2 at 2.13:1**, so
           `pointsPal` and `learnPal` were the only two items in the rail a
           reader could not comfortably read, and the owner's report was that
           they "look like its disabled" — which is exactly what a greyed label
           beside sharp ones means to anyone.

           *** IT PASSED IN DARK AND FAILED IN LIGHT, WHICH IS WHY NOBODY SAW
           IT. *** The same value measures 4.94:1 over the dark card. This file
           has a whole comment about that failure mode under `--amount-income`:
           one value used against two very different backgrounds. The token is
           5.77:1 light and 7.22:1 dark.

           *** AND NO GATE COULD SEE IT: THE SIDEBAR IS NOT IN ANY WALK. *** The
           page captures render page components alone, without `AppLayout`, so
           the rail has never been measured by the contrast walk — the same
           class of gap as D-243, one component out. */
        style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 16px', cursor: 'pointer', borderRadius: 8,
          margin: '1px 8px', color: 'var(--text-secondary)',
          transition: 'background 0.15s',
        }}
        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.06)')}
        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
      >
        <span style={{ fontSize: 14, lineHeight: 1 }}>{manifest.icon}</span>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600, fontFamily: 'var(--font-sans)' }}>
          {manifest.label}
        </span>
        {/* `opacity: 0.6` put this at 2.53:1 in light against a 3:1 floor for a
            control's affordance — the chevron is the only thing saying this row
            expands. 0.85 measures 4.14:1 light / 5.61:1 dark and still reads as
            quieter than the label. */}
        <ChevronRight
          size={14}
          style={{ transition: 'transform 0.2s', transform: open ? 'rotate(90deg)' : 'rotate(0deg)', opacity: 0.85 }}
        />
      </div>

      {open && (
        <div style={{ paddingLeft: 8 }}>
          {manifest.navLinks.map(link => {
            const showAlert = link.hasAlert?.(user ?? null) && alertCount > 0;
            return (
              <NavLink
                key={link.path}
                to={link.path}
                end={link.path === `/${manifest.slug}`}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                style={({ isActive }) => ({
                  paddingLeft: 28, fontSize: 12, position: 'relative',
                  ...(isActive ? { color: 'var(--g400)' } : {}),
                })}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span style={{
                        position: 'absolute', left: 14, top: '50%',
                        transform: 'translateY(-50%)', width: 6, height: 6,
                        borderRadius: '50%', background: 'var(--g500)',
                      }} />
                    )}
                    <span>{link.label}</span>
                    {showAlert && (
                      <span style={{
                        marginLeft: 'auto', background: 'var(--re600)', color: '#fff',
                        borderRadius: 20, fontSize: 10, fontWeight: 700,
                        padding: '1px 6px', fontFamily: 'var(--font-sans)',
                      }}>
                        {alertCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------

/**
 * `isOpen` / `onClose` are back, and this time they are READ.
 *
 * AUDIT D-46 deleted them because #74 passed them to a component that ignored
 * them, leaving a hamburger that swapped its own icon and moved nothing. The
 * lesson recorded there is not "never add these props" — it is that a control
 * whose target does not consume it is worse than no control. Both are consumed
 * below: `isOpen` drives the `is-open` class the phone-width transform reads,
 * and `onClose` fires on navigation so the drawer does not stay open over the
 * page you just moved to.
 *
 * They are optional because above --bp-phone there is no drawer at all — the
 * sidebar is simply a sidebar, and the CSS that translates it away is inside a
 * `max-width: 767px` query.
 */
interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen = false, onClose }) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout, features } = useAuthStore();
  const navigate = useNavigate();
  // *** THE BADGE IS THE ONLY WAY ANYBODY FINDS THIS PAGE. *** A review list
  // nobody is told about is a page that never gets opened, and the count has to
  // come from the server or it is one more figure two views can disagree about
  // (D-101). Asked once per app load; every confirm hands back a fresh total.
  const reviewTotal = useReviewStore((s) => s.total);
  const refreshReview = useReviewStore((s) => s.refresh);

  // Re-render when a module's nav section is expanded/collapsed elsewhere.
  //
  // `module_hidden_` is NO LONGER LISTENED FOR and that is deliberate: hide/show
  // moved to the server on 2026-09-11, so Settings updates the auth store and
  // zustand re-renders this component without any storage event. Leaving the
  // old key in the predicate would have been harmless and misleading — a reader
  // would conclude localStorage still drove visibility.
  //
  // `module_nav_open_` stays in localStorage on purpose: which sections you have
  // expanded is genuinely per-browser and has no business on the server.
  const [, forceUpdate] = useState(0);
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key?.startsWith('module_nav_open_')) {
        forceUpdate(n => n + 1);
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  useEffect(() => {
    // Only for a signed-in household member. A demo visitor has a review list
    // too (their own sandbox rows), so this is keyed on being logged in rather
    // than on not being a demo.
    if (user) void refreshReview();
  }, [user, refreshReview]);

  const handleLogout = () => {
    // Or the next account signs in to the last one's badge.
    useReviewStore.getState().clear();
    logout();
    navigate('/login');
  };

  type NavItem = { name: string; path: string; icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }> };
  const learnInRail = !!user?.modules?.includes(LEARN_SLUG) && !(user?.hidden_modules ?? []).includes(LEARN_SLUG);

  const coinBalance = useCoinBalance();
  const openSurfaces = useOpenSurfaces();

  /**
   * Which surface each nav destination is.
   *
   * *** THE SERVER CANNOT OWN THIS ONE, AND THAT IS NOT A DRIFT RISK. *** It
   * maps THIS CLIENT'S ROUTES onto surface names; mobile's routes differ and
   * the server knows neither. The surface NAMES are the shared vocabulary and
   * `everySurfaceHasACaller.test.ts` pins that no unknown name is used here.
   */
  const SURFACE_BY_PATH: Record<string, string> = {
    '/transactions': 'transactions',
    '/accounts': 'accounts',
    '/categories': 'categories',
    '/budgets': 'budgets',
    '/recurring': 'recurring',
    '/rules': 'rules',
    '/goals': 'goals',
    '/review': 'review',
    '/investments': 'investments',
    '/groups': 'groups',
  };


  const renderNavItems = (items: readonly NavItem[]) =>
    items.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <Icon className="nav-icon" size={20} strokeWidth={2} />
          <span>{item.name}</span>
          {/* *** THE CAIRN, AND IT IS A MARKER NOT A SCORE. *** Present when
              an act on that page is still open to you, gone when there is
              nothing left to do there. No stones accumulate — a marker that
              grew with progress would be decision 5's denominator in a hat.
              It inherits `currentColor` from the row, so it cannot go
              invisible in one theme (D-60's class) and it needs no token of
              its own. */}
          {openSurfaces.has(SURFACE_BY_PATH[item.path] ?? '') && (
            <span
              style={{
                marginLeft: 'auto', display: 'inline-flex',
                alignItems: 'center', opacity: 0.55,
              }}
            >
              <Cairn size={11} title={`${item.name} has something to finish`} />
            </span>
          )}
          {/* *** A COUNT, NEVER A FRACTION, AND ABSENT AT ZERO. *** "3" is
              momentum; "3 of 47" is a report card, and a permanent "0" badge
              would nag about a job already done. `null` means "not asked yet"
              and must not render as 0 — claiming an all-clear the app has not
              earned. Needs review is a tab on Transactions now (Navigation A),
              so its count rides that item. */}
          {item.path === '/transactions' && reviewTotal !== null && reviewTotal > 0 && (
            <span
              aria-label={`${reviewTotal} to review`}
              style={{
                marginLeft: 'auto', minWidth: 20, padding: '1px 7px',
                borderRadius: 999, fontSize: 12, fontWeight: 700,
                textAlign: 'center',
                /* *** WHITE ON BLUE-500 IS 3.68:1 AND THIS IS THE ONLY
                   BADGE IN THE RAIL. *** `#3b82f6` is one of the four
                   semantic accents this project deliberately does not
                   variablize, and that convention is about SURFACES working in
                   both themes — it is not a claim that white text clears AA on
                   them, and here it does not, in either theme. Blue-700 keeps
                   the meaning (attention, not error, not success) and takes
                   white at 6.70:1. */
                background: '#1d4ed8', color: 'white',
              }}
            >
              {reviewTotal}
            </span>
          )}
        </NavLink>
      );
    });

  return (
    <aside
      id="app-sidebar"
      className={isOpen ? 'sidebar is-open' : 'sidebar'}
      /* Closing on any activation inside the rail covers NavLinks, the profile
         header and the module links in one place, rather than threading onClose
         through five call sites and missing one. */
      onClick={onClose ? (e) => {
          const el = e.target as HTMLElement;
          // The profile menu's own toggle opens a menu; it must not close the phone drawer.
          if (el.closest('[data-rail-keep-open]')) return;
          if (el.closest('a,button')) onClose();
        } : undefined}
    >
      {/* The person: one button with their initials (or their own emoji) and name, opening Basecamp, Kit, Settings and
          the theme (hosted finPal 2026-11-21: the badge discs and "View basecamp" line crowded the rail). */}
      <div className="sidebar-header sidebar-header--compact">
        <ProfileMenu
          name={user?.name ? <Data>{user.name}</Data> : 'User'}
          initials={user?.profile_emoji?.trim() || initials(user?.name)}
          coins={coinBalance}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">
        {navGroups.map((group) => {
          const at = group.items.findIndex((item) => item.path === '/goals');
          const items: NavItem[] = learnInRail
            ? [...group.items.slice(0, at + 1), LEARN_ITEM, ...group.items.slice(at + 1)]
            : [...group.items];
          return <React.Fragment key={group.heading}>{renderNavItems(items)}</React.Fragment>;
        })}

        {/* ── Modules section — driven by moduleRegistry + user.modules ── */}
        {(() => {
          const activeModules = moduleRegistry.filter(m => user?.modules?.includes(m.slug));
          // Server-side since 2026-09-11. This read `localStorage` — a
          // per-BROWSER hide that did not follow the user to another device and
          // that mobile could not see at all. `?? []` and not `|| []` is not the
          // point here; the point is that a payload from an older server has no
          // `hidden_modules` key, and undefined must mean NOTHING hidden.
          const hidden = new Set(user?.hidden_modules ?? []);
          // learnPal is the Learn item in the list above, so it is not listed here a second time.
          const visibleModules = activeModules.filter(m => !hidden.has(m.slug) && m.slug !== LEARN_SLUG);
          if (visibleModules.length === 0) return null;
          return (
            <>
              <NavGroupHeading>Modules</NavGroupHeading>
              {visibleModules.map(m => <ModuleNavSection key={m.slug} manifest={m} />)}
            </>
          );
        })()}

      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        {/* Logout */}
        {/* A <button>, not a clickable <div>: the div was unreachable by keyboard (WCAG 2.1.1). */}
        <button
          type="button"
          className="nav-item"
          onClick={handleLogout}
          /* `--re-ink` is the theme's red for TEXT: `--accent-red` was 3.38:1 on the rail's hover surface. */
          style={{ cursor: 'pointer', color: 'var(--re-ink)', marginBottom: '12px', background: 'none', border: 0, width: '100%', font: 'inherit', textAlign: 'left' }}
        >
          <LogOut size={18} aria-hidden="true" />
          <span style={{ fontSize: '14px', fontWeight: 600 }}>Logout</span>
        </button>

        {/* finPal Branding */}
        <div className="logo-footer">
          <img src="/finPal.png?v=2611" alt="finPal" style={{ height: '28px', width: 'auto' }} />
          <div className="logo-text">finPal</div>
        </div>
      </div>
    </aside>
  );
};

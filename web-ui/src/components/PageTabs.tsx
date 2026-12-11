import React from 'react';
import { NavLink } from 'react-router-dom';
import { useReviewStore } from '../store/reviewStore';
import { useAuthStore } from '../store/authStore';

/**
 * Tabs that join pages which now share one menu item (Navigation A, Harun 2026-11-21): Transactions holds All, Needs
 * review and Recurring; Accounts holds Accounts and Investments. Each tab is a real link to its route (the routes are
 * unchanged, so bookmarks and the phone's deep links keep working); the current one is marked with aria-current.
 */
export interface PageTab { to: string; label: string; count?: number | null; countLabel?: string }

export const PageTabs: React.FC<{ label: string; tabs: PageTab[] }> = ({ label, tabs }) => (
  <nav className="fp-page-tabs" aria-label={label} data-testid="page-tabs">
    {tabs.map((tab) => (
      <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => (isActive ? 'fp-page-tabs__tab is-active' : 'fp-page-tabs__tab')}>
        {tab.label}
        {tab.count != null && tab.count > 0 && (
          <span className="fp-page-tabs__count" aria-label={tab.countLabel}>{tab.count}</span>
        )}
      </NavLink>
    ))}
  </nav>
);

/** Transactions' three views: All, Needs review (with its count), Recurring. */
export const TransactionsTabs: React.FC = () => {
  const reviewTotal = useReviewStore((st) => st.total);
  return (
    <PageTabs label={'Transactions views'} tabs={[
      { to: '/transactions', label: 'All' },
      { to: '/review', label: 'Needs review', count: reviewTotal,
        countLabel: reviewTotal ? `${reviewTotal} to review` : undefined },
      { to: '/recurring', label: 'Recurring' },
    ]} />
  );
};

/** Accounts and Investments, one menu item. Investments only when the feature is on (as the old menu item was). */
export const AccountsTabs: React.FC = () => {
  const investmentsOn = useAuthStore((st) => st.features?.investments !== false);
  if (!investmentsOn) return null;
  return (
    <PageTabs label={'Accounts views'} tabs={[
      { to: '/accounts', label: 'Accounts' },
      { to: '/investments', label: 'Investments' },
    ]} />
  );
};

export default PageTabs;

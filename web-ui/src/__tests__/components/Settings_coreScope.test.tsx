import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { act } from 'react';
import { Settings } from '../../pages/Settings';
import { useAuthStore } from '../../store/authStore';

/**
 * Settings in core is hosted finPal's look (premium f42f57a, core catch-up Task 14) WITHOUT hosted finPal's
 * features: no plans, no two-step sign-in, no per-kind notifications panel, no language picker, no AI or location
 * switches, no report-a-problem, no bank connectors. Core keeps its own one email switch (`notification_email`, read
 * by the CSV import review and the weekly and monthly reports), which is why a "Notifications" tab may exist while
 * the hosted panel (`/users/notification-preferences`, weekly report day and time) may not.
 */

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));
vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

function signIn(extra: Record<string, unknown> = {}) {
  act(() => {
    useAuthStore.getState().login(
      {
        id: 'u@test.com', email: 'u@test.com', name: '',
        default_currency_code: 'USD', hasCompletedOnboarding: true, modules: [], profile_emoji: '',
        ...extra,
      } as any,
      'token', 'refresh',
    );
  });
}

const tabLabels = () =>
  Array.from(document.querySelectorAll('.fp-settings-nav .nav-item')).map((n) => (n.textContent || '').trim());

function openTab(label: string) {
  const tab = Array.from(document.querySelectorAll('.fp-settings-nav .nav-item'))
    .find((n) => (n.textContent || '').trim().startsWith(label));
  expect(tab, `no tab "${label}"`).toBeTruthy();
  fireEvent.click(tab!);
}

const HOSTED_ONLY = [
  /your plan/i, /buy/i, /manage billing/i,
  /two-step|two-factor|authenticator/i,
  /weekly report/i, /report a problem/i,
  /language/i, /use ai features|\bAI\b/, /location/i,
  /plaid|teller|connected banks/i,
];

afterEach(() => {
  act(() => { useAuthStore.getState().logout(); });
});

describe('Settings in core', () => {
  it('Settings has no Plans, Two-factor, Notifications, Language or AI section', async () => {
    signIn({ is_admin: true, name: 'Pat Doe' });
    render(<MemoryRouter><Settings /></MemoryRouter>);

    expect(tabLabels().some((l) => /plan/i.test(l))).toBe(false);

    // Walk every tab: none of them shows a hosted-only section.
    for (const label of tabLabels()) {
      openTab(label);
      const content = document.querySelector('.fp-settings-content')! as HTMLElement;
      for (const re of HOSTED_ONLY) {
        expect(within(content).queryAllByText(re), `${label} tab shows ${re}`).toHaveLength(0);
      }
    }

    // The Notifications tab is core's one email switch, not hosted finPal's per-kind panel.
    openTab('Notifications');
    expect(screen.getByText('Email notifications')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy());
  });

  it('a brand-new account with no name, no emoji and no modules reads cleanly', async () => {
    signIn();
    const { container } = render(<MemoryRouter><Settings /></MemoryRouter>);

    // The hero holds the page's one h1 and no pill when there is no name.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByTestId('page-hero-pill')).toBeNull();

    // No emoji chosen: the picker offers initials and nothing is selected as an emoji.
    const picker = screen.getByTestId('avatar-picker');
    expect(within(picker).getByRole('radio', { name: 'Use my initials' })).toHaveAttribute('aria-checked', 'true');

    // No Modules or Household tab for a non-admin with no modules.
    expect(tabLabels().some((l) => l.startsWith('Modules'))).toBe(false);
    expect(tabLabels().some((l) => l.startsWith('Household'))).toBe(false);

    for (const label of tabLabels()) {
      openTab(label);
      await waitFor(() => expect(container.textContent).not.toMatch(/undefined|NaN|Infinity/));
    }
  });
});

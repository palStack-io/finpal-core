/**
 * Navigation A in core (2026-12-11). Review, Recurring and Investments, Categories and Rules left the rail, so each must
 * still be one click from where a person looks for it: the page tabs on Transactions and Accounts, and "Categories and
 * rules" in Settings. Without these the pages were reachable only by typing the address.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { act } from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Settings } from '../../pages/Settings';
import { useAuthStore } from '../../store/authStore';

vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }) }));
vi.mock('../../contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue({ data: {} }), post: vi.fn().mockResolvedValue({ data: {} }),
    put: vi.fn().mockResolvedValue({ data: {} }), delete: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

describe('Settings > Categories and rules', () => {
  afterEach(() => { act(() => { useAuthStore.getState().logout(); }); });

  it('links to Categories and Rules, and opens from ?tab=categories-rules', () => {
    act(() => {
      useAuthStore.getState().login(
        { id: 't@t.com', email: 't@t.com', name: 'T', default_currency_code: 'USD', hasCompletedOnboarding: true } as any,
        'token', 'refresh');
    });
    render(<MemoryRouter initialEntries={['/settings?tab=categories-rules']}><Settings /></MemoryRouter>);
    const section = screen.getByTestId('settings-categories-rules');
    const hrefs = Array.from(section.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/categories', '/rules']);
    expect(screen.getAllByRole('button', { name: /Categories and rules/ }).length).toBeGreaterThan(0);
  });
});

describe('the folded pages draw their tabs', () => {
  const page = (name: string) => readFileSync(join(__dirname, '..', '..', name.includes('/') ? '' : 'pages', `${name}.tsx`), 'utf8');
  it.each(['Transactions', 'Review', 'components/RecurringTransactions'])('%s draws the Transactions tabs', (name) => {
    expect(page(name)).toMatch(/<TransactionsTabs\s*\/>/);
  });
  it.each(['Accounts', 'Investments'])('%s draws the Accounts tabs', (name) => {
    expect(page(name)).toMatch(/<AccountsTabs\s*\/>/);
  });
});

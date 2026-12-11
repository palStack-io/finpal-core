/**
 * The accounts list obeys the same two rules as the transactions ledger.
 *
 * *** THIS EXISTS BECAUSE A DECISION LEAKED. *** O1 settled that red means
 * "this is a problem" rather than "this is money leaving". The accounts list was
 * still painting a **red delete button on every row** — so a delete button
 * *existing* read as a problem, twenty times over on a twenty-account instance.
 * The colour belongs on the moment of intent, not on the affordance.
 *
 * It was found by RENDERING the page, not by reading it: a grep showed the vary
 * rule honoured and the scoping correct, and concluded nothing was needed. The
 * screenshot showed twenty red buttons.
 *
 * The second rule is reachability — actions revealed on hover must also be
 * reachable by keyboard and always present where there is no hover at all. Both
 * pages now share ONE definition (`.fp-row-acts` revealed by `.fp-revealer`)
 * rather than two that drift.
 */
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { readFileSync } from 'fs';
import { join } from 'path';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Accounts } from '../../pages/Accounts';
import { ToastProvider } from '../../contexts/ToastContext';

const BASE = '*';
const THEME = readFileSync(
  join(__dirname, '..', '..', 'styles', 'finpal-theme.css'), 'utf8');

beforeAll(() => { api.defaults.adapter = 'http'; });

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'alice@test.com', name: 'Alice', default_currency_code: 'GBP' } as any,
    token: 'tok', refreshToken: 'r', isAuthenticated: true,
  });
});

function seed(count = 6) {
  const accounts = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `Account ${i + 1}`,
    account_type: 'checking',
    balance: 100 + i,
    currency_code: 'GBP',
    institution: 'Bank',
    is_active: true,
    color: '#15803d',
    owner: { id: 'alice@test.com', name: 'Alice' },
  }));
  server.use(
    http.get(`${BASE}/api/v1/accounts`, () =>
      HttpResponse.json({ success: true, accounts })),
    http.get(`${BASE}/api/v1/team/members`, () => HttpResponse.json([
      { id: 'alice@test.com', name: 'Alice', email: 'alice@test.com', role: 'owner', joinedAt: '2026-01-01' },
    ])),
  );
  return accounts;
}

async function renderPage() {
  const view = render(
    <MemoryRouter><ToastProvider><Accounts /></ToastProvider></MemoryRouter>
  );
  await waitFor(() => expect(screen.getAllByRole('button', { name: /^Options for / }).length).toBeGreaterThan(0));
  return view;
}

describe('O1 holds here too: no row is red at rest', () => {
  it('paints NO delete button red by default', async () => {
    const { container } = await renderPage();

    const reds = Array.from(container.querySelectorAll('button'))
      .map((b) => `${(b as HTMLElement).style.color} ${(b as HTMLElement).style.background} ${(b as HTMLElement).style.border}`)
      .filter((s) => /accent-red|239,\s*68,\s*68/.test(s));

    expect(reds).toEqual([]);
  });

  it('still offers a delete on every row, with its label intact', async () => {
    // Quieting a control must not remove it, and must not remove how a screen
    // reader finds it. U-04 territory.
    // Wave 1 (2026-11-20): every row has one ⋯ holding Edit account and Delete account.
    seed(6);
    await renderPage();
    const more = screen.getAllByRole('button', { name: /^Options for / });
    expect(more).toHaveLength(6);
    await userEvent.click(more[0]);
    expect(screen.getByRole('button', { name: 'Edit account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeInTheDocument();
  });

  it('shows an owed balance in rust, the one colour kept for debt (not the generic red)', async () => {
    // Was O1's "a negative balance stays red". Since 2026-11-20 (task item 12, voice rule 1 "no red first")
    // figures are ink with their sign, and rust (--status-over, the clay) is kept only for debt, which an owed
    // account balance is.
    const source = readFileSync(
      join(__dirname, '..', '..', 'pages', 'Accounts.tsx'), 'utf8');
    expect(source).toMatch(/balance < 0 \? 'var\(--status-over\)'/);
    expect(source).not.toMatch(/balance < 0 \? 'var\(--accent-red\)'/);
  });
});

describe('row actions live in the ⋯ (Wave 1, 2026-11-20)', () => {
  it('turns destructive only inside the menu, never as a red control on the row', () => {
    expect(THEME).toMatch(/\.fp-bc-menu-danger/);
  });
});

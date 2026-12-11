/**
 * Groups (core catch-up 2026-12-11, from hosted Wave 3 2026-11-20): the hero is the SERVER's settlement (`/groups/settlement`, never summed here), one row
 * per group opens it, one filled primary (Create a group), and no figure tiles above an empty list.
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Groups } from '../../pages/Groups';

beforeAll(() => { api.defaults.adapter = 'http'; });

const GROUP = { id: 4, name: 'Flat 4B', description: '', created_by: 'a@test.com', default_split_method: 'equal',
  auto_include_all: true, members: [{ id: 'a@test.com' }, { id: 'sam' }, { id: 'jo' }], expense_count: 3 };
const mount = () => render(<MemoryRouter initialEntries={['/groups']}><Routes>
  <Route path="/groups" element={<Groups />} />
  <Route path="/groups/:id" element={<p>group page</p>} />
</Routes></MemoryRouter>);

beforeEach(() => {
  cleanup();
  useAuthStore.setState({ user: { id: 'a@test.com', name: 'A', default_currency_code: 'USD' } as never, token: 't', refreshToken: 'r', isAuthenticated: true });
});

describe('Groups, Wave 3', () => {
  it("answers in the hero from the server's settlement", async () => {
    server.use(
      http.get('*/api/v1/groups', () => HttpResponse.json({ groups: [GROUP] })),
      http.get('*/api/v1/groups/settlement', () => HttpResponse.json({ you_owe: 0, you_are_owed: 128.4,
        owed_by: [{ name: 'Sam', user_id: 'sam', amount: 128.4, group_id: 4, group_name: 'Flat 4B' }], you_owe_to: [], unreadable: [] })),
    );
    mount();
    const hero = await screen.findByTestId('groups-hero');
    expect(await within(hero).findByText('$128.40')).toBeInTheDocument();
    expect(hero).toHaveTextContent(/owed to you/i);
    expect(within(hero).getAllByRole('button')).toHaveLength(1);
  });

  it('opens a group from its row', async () => {
    server.use(
      http.get('*/api/v1/groups', () => HttpResponse.json({ groups: [GROUP] })),
      http.get('*/api/v1/groups/settlement', () => HttpResponse.json({ you_owe: 0, you_are_owed: 0, owed_by: [], you_owe_to: [], unreadable: [] })),
    );
    mount();
    await userEvent.click(await screen.findByRole('button', { name: /Open Flat 4B/ }));
    expect(await screen.findByText('group page')).toBeInTheDocument();
  });

  it('shows no figures above an empty list, and one create button', async () => {
    server.use(
      http.get('*/api/v1/groups', () => HttpResponse.json({ groups: [] })),
      http.get('*/api/v1/groups/settlement', () => HttpResponse.json({ you_owe: 0, you_are_owed: 0, owed_by: [], you_owe_to: [], unreadable: [] })),
    );
    mount();
    expect(await screen.findByText(/No groups yet/)).toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Create a group/ })).toHaveLength(1);
  });
});

describe('Groups on a brand-new self-host', () => {
  it('shows its empty state with every handler empty: no NaN, undefined or Infinity', async () => {
    // The default handlers: no groups, a zero settlement.
    const { container } = mount();
    expect(await screen.findByText(/No groups yet/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
    expect(screen.getByTestId('groups-hero')).toHaveTextContent(/Shared household costs/);
  });

  it('still lists the groups when the settlement cannot be read, and says so', async () => {
    server.use(
      http.get('*/api/v1/groups', () => HttpResponse.json({ groups: [GROUP] })),
      http.get('*/api/v1/groups/settlement', () => HttpResponse.json({ error: 'x' }, { status: 500 })),
    );
    const { container } = mount();
    expect(await screen.findByTestId('group-row-4')).toBeInTheDocument();
    expect(screen.getByTestId('groups-hero')).toHaveTextContent(/couldn't work out who owes whom/);
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity|\$0\.00/);
  });
});

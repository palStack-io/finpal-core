/**
 * Sign-in in both themes (core catch-up Task 13).
 *
 * The pre-auth pages follow the theme through the `--auth-*` tokens, which resolve only under `.fp-auth`. jsdom
 * loads no stylesheet, so the colours themselves are measured elsewhere (authPagesUseBrandColours.test.ts computes
 * every text pair from revamp-w34.css in both themes, and the contrast walk measures the rendered page). What this
 * file pins is the structure those depend on: the page sits inside `.fp-auth` in either theme, with its one h1, and
 * a password sign-in still lands on /dashboard.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { ToastProvider } from '../../contexts/ToastContext';
import { Login } from '../../pages/Login';

const navigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigate };
});

beforeAll(() => {
  // MSW in Node intercepts http/https, not the XHR adapter jsdom uses.
  api.defaults.adapter = 'http';
});

beforeEach(() => {
  navigate.mockReset();
  useAuthStore.setState({ user: null, token: null, refreshToken: null, isAuthenticated: false });
});

afterEach(() => document.documentElement.removeAttribute('data-theme'));

const renderLogin = () => render(
  <MemoryRouter initialEntries={['/login']}>
    <ToastProvider><Login /></ToastProvider>
  </MemoryRouter>,
);

describe('Login renders in both themes', () => {
  it.each(['light', 'dark'])('%s: the page sits inside the .fp-auth scope with one h1 and the sign-in form', async (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    const { container } = renderLogin();
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(h1.closest('.fp-auth')).not.toBeNull();
    expect(await screen.findByPlaceholderText('you@example.com')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined/);
  });

  it('a password sign-in lands on /dashboard', async () => {
    renderLogin();
    await userEvent.type(await screen.findByPlaceholderText('you@example.com'), 'test@test.com');
    await userEvent.type(screen.getByPlaceholderText('********'), 'Passw0rd!');
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'));
  });
});

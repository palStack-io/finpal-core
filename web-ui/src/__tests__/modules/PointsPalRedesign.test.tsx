/**
 * pointsPal redesign (2026-11-22): the home, a card page and All cards draw the server's figures, in the reader's
 * currency; the old tab addresses land on the home; nothing renders an emoji.
 */
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { MotionProvider } from '../../motion';
import Home from '../../modules/pointspal/pages/Home';
import CardPage from '../../modules/pointspal/pages/CardPage';
import AllCards from '../../modules/pointspal/pages/AllCards';
import ToHome from '../../modules/pointspal/pages/ToHome';

const EMOJI = /\p{Extended_Pictographic}/u;
const CARD = { id: 7, card_name: 'Gold', issuer: 'Amex', program: 'Membership Rewards', issuer_color: 'amex', last_four: '',
  points: 103880, est_value_usd: 2077.6, est_value: 1662.08, cash_value: 498.62, value_currency: 'GBP', annual_fee: 325,
  avg_rate_ytd: 4, verified_at: null, stale_status: 'ok', expiry_alert: null, earn_caps: [], submitted_to_community: false,
  community_pr_url: null };
const HOME = {
  has_cards: true, value_currency: 'GBP',
  hero: { value: 1234.5, partner_value: 2400, points: 424640, earned_month: 38120, missed_month: 540, caps_near_full: 0, expiring: null },
  use_now: [{ category: 'dining', card_id: 7, card_name: 'Gold', multiplier: 4, cap_near_full: false },
    { category: 'other', card_id: 8, card_name: 'Venture X', multiplier: 2, cap_near_full: false }],
  missed: { points: 540, value: 4.32, category: 'dining', card_name: 'Reserve', better_card_name: 'Gold', better_multiplier: 4, cap_reached: false },
  use_points: { cash: 1234.5, best: 2400, best_move: { card_id: 8, card_name: 'Venture X', points: 318600, kind: 'partner', gain: 900 } },
  caps_near_full: [],
  interest: null,
  cards: [CARD],
};
const PAGE = {
  card: CARD, name: 'Gold', value_currency: 'GBP', points: 103880, cash_value: 498.62, best_value: 1828.29, rates_known: true,
  best_for: ['dining', 'groceries'], use_other: { card_id: 8, card_name: 'Venture X', multiplier: 2 },
  earn: [{ category: 'dining', multiplier: 4, cap: { category: 'dining', multiplier: 4, fallback: 1, cap_amount: 25000,
    cap_period: 'annual', spent: 1950, pct: 7.8, status: 'ok', room_left: 23050, resets: '2027-01-01' } },
  { category: 'other', multiplier: 1, cap: null }],
  ways: [{ kind: 'partner', name: 'Air Partner', cpp: 2.2, value: 1828.29 }, { kind: 'cash', name: null, cpp: 0.6, value: 498.62 }],
  fee: { annual_fee_usd: 325, annual_fee: 260, earned_12m: 320, earned_12m_best: 1170 },
  recent: null, linked: false, rates_status: 'checked', checked_at: null,
};

beforeAll(() => { api.defaults.adapter = 'http'; });
beforeEach(() => {
  useAuthStore.setState({ user: { id: 'a@test.com', name: 'A', default_currency_code: 'GBP' } as never, token: 't',
    refreshToken: 'r', isAuthenticated: true });
  server.use(
    http.get('*/api/v1/pointspal/home', () => HttpResponse.json(HOME)),
    http.get('*/api/v1/pointspal/cards/7/page', () => HttpResponse.json(PAGE)),
    http.get('*/api/v1/pointspal/cards', () => HttpResponse.json([CARD])),
    http.get('*/api/v1/pointspal/recommend', ({ request }) => {
      const category = new URL(request.url).searchParams.get('category');
      return HttpResponse.json({ category, amount: 100, all_cards: [],
        winner: { card_name: category === 'travel' ? 'Reserve' : 'Gold', pts_earned: 400, value_usd: 4, effective_rate: category === 'travel' ? 3 : 4, cap_note: null } });
    }),
  );
});

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><MotionProvider><Routes>
    <Route path="/pointspal" element={<Home />} />
    <Route path="/pointspal/cards" element={<AllCards />} />
    <Route path="/pointspal/cards/:id" element={<CardPage />} />
    <Route path="/pointspal/caps" element={<ToHome />} />
  </Routes></MotionProvider></MemoryRouter>,
);

describe('pointsPal home', () => {
  it('leads with the cash value in the reader\'s currency, the partner value and what was missed', async () => {
    at('/pointspal');
    const hero = await screen.findByTestId('pp-hero');
    expect(hero).toHaveTextContent('£1,234.50');
    expect(hero).toHaveTextContent('Worth up to £2,400.00');
    expect(hero).toHaveTextContent('You missed 540 points this month');
  });

  it('orders the work by the goal: use now, what you missed, use your points', async () => {
    at('/pointspal');
    expect(await screen.findByTestId('pp-use-now')).toHaveTextContent('Dining');
    expect(screen.getByTestId('pp-use-now')).toHaveTextContent('Everything else');
    expect(screen.getByTestId('pp-missed')).toHaveTextContent('Dining went on Reserve. Gold pays 4x there.');
    expect(screen.getByTestId('pp-use-points')).toHaveTextContent('£900.00 more than cash');
    expect(screen.getByTestId('pp-tile-7').getAttribute('href')).toBe('/pointspal/cards/7');
    expect(document.body.textContent).not.toMatch(EMOJI);
  });

  it('answers "Which card for…" in place, for the chosen category', async () => {
    at('/pointspal');
    await waitFor(() => expect(screen.getByTestId('pp-quick-answer')).toHaveTextContent('Gold, 4x'));
    await userEvent.click(screen.getByRole('button', { name: 'Travel' }));
    await waitFor(() => expect(screen.getByTestId('pp-quick-answer')).toHaveTextContent('Reserve, 3x'));
  });

  it('says plainly when a card carries interest', async () => {
    server.use(http.get('*/api/v1/pointspal/home', () => HttpResponse.json({ ...HOME,
      interest: { account: 'Visa', apr: 24, balance: 2000, monthly_interest: 40, currency: 'GBP' } })));
    at('/pointspal');
    expect(await screen.findByTestId('pp-interest')).toHaveTextContent('Visa is charging about £40.00 a month at 24%');
  });

  it('opens All cards when there are no cards yet', async () => {
    server.use(http.get('*/api/v1/pointspal/home', () => HttpResponse.json({ has_cards: false, value_currency: 'GBP' })),
      http.get('*/api/v1/pointspal/cards', () => HttpResponse.json([])));
    at('/pointspal');
    expect(await screen.findByRole('button', { name: /Add a card/ })).toBeTruthy();
    expect(screen.getByText(/Add your first card/)).toBeTruthy();
  });

  it('the old Caps address lands on the home', async () => {
    at('/pointspal/caps');
    expect(await screen.findByTestId('pp-hero')).toBeTruthy();
  });
});

describe('a card page', () => {
  it('shows what the card is for, a cap over its own period, and ways ranked by value', async () => {
    at('/pointspal/cards/7');
    expect(await screen.findByTestId('pp-card-hero')).toHaveTextContent('Use it for Dining, Groceries (up to 4x).');
    expect(screen.getByTestId('pp-card-hero')).toHaveTextContent('For everything else, Venture X earns 2x.');
    expect(screen.getByTestId('pp-earn')).toHaveTextContent('£1,950.00 of £25,000.00 this year');
    const ways = within(screen.getByTestId('pp-ways')).getAllByRole('listitem');
    expect(ways[0]).toHaveTextContent('Air Partner');
    expect(screen.getByTestId('pp-fee')).toHaveTextContent('The fee is $325.00 a year');
    expect(screen.getByTestId('pp-recent')).toHaveTextContent('Link this card');
    expect(screen.getByRole('button', { name: 'Remove card' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(EMOJI);
  });

  it('lists the linked card\'s purchases with estimated points, and says it is an estimate (Harun 2026-11-26)', async () => {
    server.use(http.get('*/api/v1/pointspal/cards/7/page', () => HttpResponse.json({ ...PAGE, linked: true, recent_points_est: 249,
      recent: [
        { id: 1, date: '2026-11-20', description: 'Dishoom', amount: 50, category: 'dining', multiplier: 4, better: null, est_points: 200 },
        { id: 2, date: '2026-11-19', description: 'Corner shop', amount: 49, category: 'other', multiplier: 1, better: null, est_points: 49 },
      ] })));
    at('/pointspal/cards/7');
    const recent = await screen.findByTestId('pp-recent');
    const rows = within(recent).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Dishoom');
    expect(rows[0]).toHaveTextContent('about 200 points');
    expect(rows[1]).toHaveTextContent('about 49 points');
    expect(within(recent).getByTestId('pp-recent-total')).toHaveTextContent('About 249 points from these purchases');
    expect(within(recent).getByTestId('pp-recent-estimate')).toHaveTextContent(/estimate.*rates you entered/i);
  });
});

describe('All cards', () => {
  it('lists each card with its cash value and links to its page', async () => {
    at('/pointspal/cards');
    const list = await screen.findByTestId('pp-all-cards');
    expect(list).toHaveTextContent('Gold');
    expect(list).toHaveTextContent('£498.62');
    expect(within(list).getByRole('link').getAttribute('href')).toBe('/pointspal/cards/7');
  });
});

/* finpal-core (2026-12 catch-up): a brand-new self-host. Every handler answers its empty shape; nothing prints NaN,
   undefined or Infinity, and each page says what to do next. */
const BAD = /NaN|undefined|Infinity/;

describe('pointsPal with nothing in it yet', () => {
  it('home with no cards opens All cards with the first step and one button', async () => {
    server.use(http.get('*/api/v1/pointspal/home', () => HttpResponse.json({ has_cards: false, value_currency: 'USD' })),
      http.get('*/api/v1/pointspal/cards', () => HttpResponse.json([])));
    at('/pointspal');
    expect(await screen.findByText(/Add your first card/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Add a card/ })).toHaveLength(1);
    expect(screen.queryByTestId('pp-all-cards')).toBeNull();
    expect(document.body.textContent).not.toMatch(BAD);
  });

  it('home with a card and no spend yet reads zero everywhere', async () => {
    const zero = { ...CARD, points: 0, est_value_usd: 0, est_value: 0, cash_value: 0, value_currency: 'USD' };
    server.use(
      http.get('*/api/v1/pointspal/home', () => HttpResponse.json({ has_cards: true, value_currency: 'USD',
        hero: { value: 0, partner_value: 0, points: 0, earned_month: 0, missed_month: 0, caps_near_full: 0, expiring: null },
        use_now: [], missed: null, use_points: { cash: 0, best: 0, best_move: null }, caps_near_full: [], interest: null,
        cards: [zero] })),
      http.get('*/api/v1/pointspal/recommend', () => HttpResponse.json({ message: 'No cards cover dining yet.' }, { status: 404 })),
    );
    at('/pointspal');
    const hero = await screen.findByTestId('pp-hero');
    expect(hero).toHaveTextContent('$0.00');
    expect(hero).toHaveTextContent('as cash, across 1 card');
    expect(hero).not.toHaveTextContent('Worth up to');
    expect(screen.getByTestId('pp-missed')).toHaveTextContent('Nothing missed this month');
    expect(screen.getByTestId('pp-use-points')).toHaveTextContent('worth the same however you use them');
    await waitFor(() => expect(screen.getByTestId('pp-quick-answer')).toHaveTextContent('None of your cards pays extra on Dining'));
    expect(document.body.textContent).not.toMatch(BAD);
  });

  it('a just-added card page reads zero and says to link its account', async () => {
    server.use(http.get('*/api/v1/pointspal/cards/7/page', () => HttpResponse.json({ ...PAGE, value_currency: 'USD',
      points: 0, cash_value: 0, best_value: 0, rates_known: false, best_for: [], use_other: null, earn: [],
      ways: [{ kind: 'cash', name: null, cpp: 1, value: 0 }], fee: null, recent: null, recent_points_est: null })));
    at('/pointspal/cards/7');
    const hero = await screen.findByTestId('pp-card-hero');
    expect(hero).toHaveTextContent('0 pts');
    expect(screen.getByTestId('pp-recent')).toHaveTextContent('Link this card');
    expect(screen.queryByTestId('pp-fee')).toBeNull();
    expect(document.body.textContent).not.toMatch(BAD);
  });

  it('a card that is not yours says so and links back to All cards', async () => {
    server.use(http.get('*/api/v1/pointspal/cards/9/page', () => HttpResponse.json({ message: 'Card not found' }, { status: 404 })));
    at('/pointspal/cards/9');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All cards' }).getAttribute('href')).toBe('/pointspal/cards');
  });
});

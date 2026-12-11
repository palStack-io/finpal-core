/**
 * Basecamp (the old profile page): what you own, and what you have kept up.
 *
 * *** UNTIL 2026-09-20 "View profile" IN THE RAIL WENT TO /settings. ***
 * There was no profile page at all — the link had been pointing at the
 * preferences screen since the rail was built.
 *
 * *** KIT IS THE SHOP; THIS IS THE MANTELPIECE. *** Kit keeps the 21-piece
 * grid, the prices and the acts that pay for them. This shows what you OWN
 * and what you have KEPT UP. The division matters because a page that did
 * both would just be Kit again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../contexts/CoinAwardContext', () => ({
  useCoinAwards: vi.fn(),
  useBadges: vi.fn(),
  useEverest: vi.fn(),
}));
vi.mock('../../store/authStore', () => ({ useAuthStore: vi.fn() }));

import { useCoinAwards, useBadges, useEverest } from '../../contexts/CoinAwardContext';
import { useAuthStore } from '../../store/authStore';
import { routePoint } from '../../components/BasecampScene';
import { Profile } from '../../pages/Profile';

const OWNED = [
  { slug: 'map', price: 400, owned: true },
  { slug: 'boots', price: 500, owned: true },
  { slug: 'tent', price: 1700, owned: true },
];

const setup = (opts: {
  gear?: typeof OWNED;
  badges?: { slug: string; title: string; earned_at: string | null }[];
  everest?: { altitude_m: number; summit_m: number; at_summit: boolean } | null;
} = {}) => {
  vi.mocked(useAuthStore).mockReturnValue({ user: { name: 'Alex Demo' } } as never);
  vi.mocked(useCoinAwards).mockReturnValue({ ownedGear: opts.gear ?? OWNED } as never);
  vi.mocked(useBadges).mockReturnValue(opts.badges ?? []);
  vi.mocked(useEverest).mockReturnValue(
    (opts.everest === undefined ? { altitude_m: 7020, summit_m: 8849, at_summit: false } : opts.everest) as never);
  return render(<MemoryRouter><Profile /></MemoryRouter>);
};

beforeEach(() => vi.clearAllMocks());

describe('the basecamp', () => {
  /* *** THE SHELF BECAME BASECAMP (owner, 2026-09-24). *** Camp objects
     at camp, wearable pieces on a rack, badges as pennants. The rule
     the shelf carried still holds: NO UNOWNED GEAR, never a locked grid. */
  it('Basecamp draws no Nova: the scene is the mountain, the route and one marker', () => {
    /* Nova stays in hosted finPal (core catch-up exclude table). The scene must still draw, so this would not pass
       vacuously on a page that lost the scene: the scene and its marker are asserted first. */
    const { container } = setup();
    expect(screen.getByTestId('basecamp-scene')).toBeInTheDocument();
    expect(screen.getByTestId('everest-peak-marker')).toBeInTheDocument();
    expect(container.querySelector('[data-nova]')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByTestId('nova-reaction')).toBeNull();
    expect(screen.queryByAltText(/nova/i)).toBeNull();
    expect(container.innerHTML).not.toMatch(/nova/i);
  });

  it('the camp and the rack are named GROUPS — aria-label on a bare div is prohibited', () => {
    /* axe `aria-prohibited-attr` on /profile, both themes, found by the demo
       pass of 2026-09-26: a label needs a role to belong to. */
    setup();
    expect(screen.getByRole('group', { name: 'At camp' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Gear rack' })).toBeInTheDocument();
  });

  it('camp objects at camp, worn pieces on the rack — only what is owned', () => {
    setup();   // OWNED = map, boots (worn), tent (camp)
    expect(screen.getByTestId('camp-tent')).toBeInTheDocument();
    expect(screen.getByTestId('rack-map')).toBeInTheDocument();
    expect(screen.getByTestId('rack-boots')).toBeInTheDocument();
    expect(screen.queryByTestId('camp-map')).not.toBeInTheDocument();
    expect(screen.queryByTestId('rack-tent')).not.toBeInTheDocument();
    expect(screen.queryByTestId('rack-oxygen')).not.toBeInTheDocument();
    expect(screen.getByText('3 of 21')).toBeInTheDocument();
  });

  it('an empty camp says where to go rather than drawing nothing', () => {
    setup({ gear: [] });
    expect(screen.getByText(/Nothing at camp yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /go and look/i })).toHaveAttribute('href', '/kit');
  });

  it('names the standing in METRES, not an invented tier', () => {
    /* The tier ladder is a separate, undecided thing. A rung name here would
       put a label under somebody's name that nothing else agrees with. */
    setup();
    expect(screen.getByTestId('basecamp-altitude')).toHaveTextContent('7,020 m');
    expect(screen.getByTestId('basecamp-altitude')).toHaveTextContent('of 8,849 m');
  });

  it('*** RENDERS THE ALTITUDE EXACTLY ONCE ***', () => {
    /* The risk created by moving it: leaving the old subtitle in place would
       put one number on one page through two code paths, free to drift apart.
       That is the failure `simplefin_connector.py` documents, where Settings
       offered SimpleFIN directly above a panel saying SimpleFIN was
       unavailable — both halves honest, the page as a whole not.

       Made to fail by restoring the old PageHead subtitle: two matches. */
    setup();
    expect(screen.getAllByText(/7,020/)).toHaveLength(1);
  });
});

describe('pennants: what you have kept up', () => {
  it('hang each earned badge with its title and date', () => {
    setup({ badges: [
      { slug: 'goal-reached', title: 'Goal reached', earned_at: '2026-09-17T00:00:00' },
    ] });
    expect(screen.getByTestId('pennant-goal-reached')).toHaveTextContent('Goal reached');
    expect(screen.getByTestId('pennant-goal-reached').textContent)
      .toContain(new Date('2026-09-17T00:00:00').toLocaleDateString());
  });

  it('are ABSENT when none are held, never a locked grid', () => {
    /* An unearned badge is absent, not present-and-false. A grid of greyed
       discs reads as "you have not paid your debt" — the report card
       decision 5 forbids. */
    setup({ badges: [] });
    expect(screen.queryByTestId('basecamp-pennants')).not.toBeInTheDocument();
  });

  it('survive a badge with no earned_at rather than printing Invalid Date', () => {
    setup({ badges: [{ slug: 'debt-free', title: 'Debt clear', earned_at: null }] });
    expect(screen.getByTestId('pennant-debt-free').textContent)
      .not.toMatch(/Invalid Date/);
  });
});

/**
 * The rail's two discs.
 *
 * *** THE LINK WENT TO /settings AND THE DISCS DID NOT EXIST. *** Both are
 * asserted on the SOURCE rather than by rendering the whole sidebar, which
 * pulls in the router, the module registry, the review store and the theme —
 * a render test here would be testing five other things.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

describe('the rail', () => {
  const rail = () => readFileSync(
    join(process.cwd(), 'src/components/layout/Sidebar.tsx'), 'utf8');

  it('the profile menu under the name holds Basecamp, Kit and Settings (Navigation A, core 2026-12-11)', () => {
    const src = rail();
    expect(src).toContain('<NavLink to="/basecamp" className="profile-menu__item">');
    expect(src).toContain('<NavLink to="/kit" className="profile-menu__item">');
    expect(src).toContain('<NavLink to="/settings" className="profile-menu__item">');
  });

  it('shows no badge discs in the rail any more: they live on Basecamp (hosted finPal 2026-11-21)', () => {
    expect(rail()).not.toMatch(/<BadgeIcon/);
  });
});

describe('Basecamp, not Profile — and it links to where you edit yourself', () => {
  it('the head links to Settings > Account for name and emoji', () => {
    setup();
    expect(screen.getByTestId('edit-name-emoji')).toHaveAttribute('href', '/settings?tab=profile');
  });

  it('Everest is the backdrop, with a marker on the route, and prints no figure of its own', () => {
    setup();
    const peak = screen.getByTestId('everest-peak');
    expect(peak).toHaveAttribute('aria-hidden', 'true');
    expect(peak.textContent).toBe('');
    // 7020 of 8849 (79%) is part-way up the route: well above base camp (y 272), below the summit (y 52).
    const y = parseFloat(screen.getByTestId('everest-peak-marker').getAttribute('cy')!);
    expect(y).toBeGreaterThan(130);
    expect(y).toBeLessThan(200);
  });

  it('the route point rises with altitude and is clamped to the route', () => {
    expect(routePoint(0).y).toBeGreaterThan(routePoint(0.5).y);
    expect(routePoint(0.5).y).toBeGreaterThan(routePoint(1).y);
    expect(routePoint(-3)).toEqual(routePoint(0));
    expect(routePoint(9)).toEqual(routePoint(1));
    // moves toward the summit on the right
    expect(routePoint(1).x).toBeGreaterThan(routePoint(0).x);
  });

  it('a brand-new account: no wallet yet, nothing owned, no badges, and no NaN or undefined anywhere', () => {
    const { container } = setup({ gear: [], badges: [], everest: null });
    expect(screen.getByRole('heading', { level: 1, name: 'Basecamp' })).toBeInTheDocument();
    expect(screen.queryByTestId('basecamp-scene')).toBeNull();
    expect(screen.queryByTestId('basecamp-altitude')).toBeNull();
    expect(screen.getByText(/Nothing at camp yet/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('/profile redirects to /basecamp so old links still land', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(app).toMatch(/path="\/basecamp"/);
    expect(app).toMatch(/<Route path="\/profile" element=\{<Navigate to="\/basecamp" replace \/>\} \/>/);
  });
});

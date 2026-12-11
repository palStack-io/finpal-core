/**
 * Learn C (redesign W3, 2026-11-26): the Learn home (Today + topic tiles) and a topic's own page.
 *
 * *** THE ABSENCES ARE ASSERTED, NOT ASSUMED. *** Core's Learn lists only its own topic, Money basics: no module
 * tracks, no Your next dollar, no locked previews of paid modules, and no points figure (learnPal has none, owner
 * decision 2026-09-11). A brand-new self-host with nothing read must show its empty state with no NaN, undefined,
 * Infinity or "null". On the topic page, a lesson with no goal behind it never prints "None", and a lock the server
 * cannot explain says so.
 *
 * The hardest-mountain card and the two tallies left Learn with Learn C (the climb belongs to Basecamp).
 */
import React from 'react';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import Home from '../../modules/learnpal/pages/Home';
import TopicPage from '../../modules/learnpal/pages/TopicPage';
import { ThemeProvider } from '../../contexts/ThemeContext';
import type { LearnStats } from '../../types/learnpal';

const BASE = '*';

beforeAll(() => { api.defaults.adapter = 'http'; });
beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'alice@test.com', name: 'Alice' } as never,
    token: 'tok', refreshToken: 'r', isAuthenticated: true,
  });
});

const EMPTY: LearnStats = {
  lessons: { read: 0, without_body: 0 },
  gear: { earned: 0 },
  highest: null,
  recent: [],
  next: [],
};

const serve = (stats: LearnStats) =>
  server.use(http.get(`${BASE}/api/v1/learnpal/stats`, () =>
    HttpResponse.json({ success: true, stats })));

const off = { understood: false, used: false, remembered: false };
const SKILLS = [
  { id: 'read-your-month', title: 'Read your month', marks: { ...off, understood: true }, short: null,
    lessons: ['where-your-money-goes', 'income-vs-what-lands'] },
  { id: 'fixed-costs', title: 'Know your fixed costs', marks: off, short: null, lessons: ['fixed-vs-flexible'] },
  { id: 'non-monthly', title: 'Plan for non-monthly costs', marks: off, short: null, lessons: ['sinking-funds'] },
  { id: 'buffer', title: 'Build a buffer', marks: { ...off, understood: true }, short: null,
    lessons: ['a-starter-buffer', 'why-a-buffer-comes-first', 'how-much-is-enough'] },
  { id: 'interest', title: 'Understand interest', marks: off, short: null,
    lessons: ['what-your-apr-costs', 'why-minimums-barely-move-it'] },
  { id: 'pay-down', title: 'Pay down debt', marks: off, short: null, lessons: ['avalanche-vs-snowball'] },
];
const serveSkills = (body: unknown) =>
  server.use(http.get(`${BASE}/api/v1/learnpal/skills-progress`, () => HttpResponse.json(body as never)));

const drawHome = () => render(
  <MemoryRouter><ThemeProvider><Home /></ThemeProvider></MemoryRouter>
);
const draw = (id = 'core') => render(
  <MemoryRouter initialEntries={[`/learnpal/topic/${id}`]}><ThemeProvider>
    <Routes><Route path="/learnpal/topic/:id" element={<TopicPage />} /></Routes>
  </ThemeProvider></MemoryRouter>
);

const noBadFigures = (text: string | null | undefined) => {
  expect(text).not.toMatch(/NaN|undefined|Infinity|null/);
};

describe('Learn home C', () => {
  it('Learn shows only core topics', async () => {
    // A server that (wrongly, for core) also sent module tracks and previews: the page still lists Money basics only.
    serveSkills({
      enabled: true, skills: SKILLS,
      tracks: [{ id: 'retirement', title: 'Retirement', module: 'retirementpal', skills: SKILLS }],
      previews: [{ module: 'taxpal', title: 'Taxes', line: 'Locked' }],
    });
    drawHome();
    const core = await screen.findByTestId('topic-core');
    await waitFor(() => expect(within(core).getByText('2 understood so far')).toBeInTheDocument());
    const tiles = within(screen.getByTestId('learn-topics')).getAllByTestId(/^topic-/);
    expect(tiles.map((t) => t.getAttribute('data-testid'))).toEqual(['topic-core']);
    expect(within(core).getByText('Money basics')).toBeInTheDocument();
    expect(core.closest('a')).toHaveAttribute('href', '/learnpal/topic/core');
    expect(screen.queryByTestId('topic-next-dollar')).toBeNull();
    expect(screen.queryByText('Retirement')).toBeNull();
    expect(screen.queryByText('Taxes')).toBeNull();
    expect(document.querySelector('.fp-topic.is-locked')).toBeNull();
    expect(screen.getByRole('link', { name: 'Search all lessons' })).toHaveAttribute('href', '/learnpal/lessons');
  });

  it('has a Learn hero on the learn area, a Today row and the topics', async () => {
    drawHome();
    expect(await screen.findByRole('heading', { name: 'Learn', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('One minute at a time, from your own numbers.')).toBeInTheDocument();
    expect(screen.getByTestId('learn-today')).toBeInTheDocument();
    expect(screen.getByTestId('topic-core')).toBeInTheDocument();
  });

  it('empty state: every handler empty, the tile shows no count, no bar width and no bad figure', async () => {
    serveSkills({ enabled: true, skills: [] });
    serve(EMPTY);
    const { container } = drawHome();
    const core = await screen.findByTestId('topic-core');
    await new Promise((r) => setTimeout(r, 30));
    expect(within(core).queryByText(/understood/)).toBeNull();
    expect((core.querySelector('.fp-topic__bar i') as HTMLElement).style.width).toBe('0%');
    noBadFigures(container.textContent);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(container.textContent?.toLowerCase()).not.toContain('point');
  });

  it('shows the recall question in Today when one is due, and nothing beside This week otherwise', async () => {
    server.use(http.get(`${BASE}/api/v1/learnpal/recall`, () => HttpResponse.json({
      enabled: true,
      recall: { id: 7, skill: 'buffer', prompt: 'What is a buffer for?',
        options: ['Bills', 'The next thing that breaks', 'Holidays'], not_sure_label: 'Not sure yet' },
    })));
    drawHome();
    expect(await screen.findByText('What is a buffer for?')).toBeInTheDocument();
  });

  it('RENDERS NOTHING BUT A NOTE when the module is not installed', async () => {
    server.use(http.get(`${BASE}/api/v1/learnpal/stats`, () =>
      HttpResponse.json({ success: false }, { status: 404 })));
    drawHome();
    await screen.findByText(/Learn is not turned on here/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByTestId('learn-topics')).toBeNull();
  });
});

describe('a Learn topic: Money basics', () => {
  it('shows the skills trail and the longer reads grouped by the skill each teaches', async () => {
    serveSkills({ enabled: true, skills: SKILLS });
    server.use(http.get(`${BASE}/api/v1/learnpal/lessons`, () => HttpResponse.json({
      success: true, read: 1, total: 3,
      lessons: [
        { slug: 'a-starter-buffer', title: 'A starter buffer', earned: true, has_body: true },
        { slug: 'what-your-apr-costs', title: 'What your APR costs', earned: true, has_body: true },
        { slug: 'avalanche-vs-snowball', title: 'Avalanche or snowball', earned: false, has_body: true },
      ],
    })));
    draw();
    expect(await screen.findByRole('heading', { name: 'Money basics', level: 1 })).toBeInTheDocument();
    expect(await screen.findByTestId('skills-card')).toBeInTheDocument();
    const reads = within(await screen.findByTestId('learnpal-reads'));
    expect(await reads.findByRole('heading', { name: 'Build a buffer' })).toBeInTheDocument();
    expect(reads.getByRole('heading', { name: 'Understand interest' })).toBeInTheDocument();
    // Only opened lessons are listed.
    expect(reads.queryByText('Avalanche or snowball')).toBeNull();
    expect(reads.getByText('2 opened by your numbers')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Learn' })).toHaveAttribute('href', '/learnpal');
  });

  it('empty state: nothing read, nothing next, no lessons, no skills', async () => {
    const { container } = draw();
    const recent = within(await screen.findByTestId('learnpal-recent'));
    expect(recent.getByText('Nothing yet. A lesson opens when your own figures reach it.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('0 opened by your numbers')).toBeInTheDocument());
    expect(screen.getByText('You have everything there is. More lessons are being written.')).toBeInTheDocument();
    expect(screen.queryByTestId('skills-card')).toBeNull();
    noBadFigures(container.textContent);
  });

  it('any other topic id says it was not found', async () => {
    draw('retirement');
    expect(await screen.findByTestId('topic-not-found')).toHaveTextContent('That topic was not found.');
    expect(screen.queryByTestId('learnpal-reads')).toBeNull();
  });

  it('NEVER PRINTS "None" for a lesson with no goal behind it', async () => {
    /*
     * *** `goal_name` IS NULL TWICE OVER AND BOTH ARE ORDINARY. *** A
     * predicate-gated lesson has no goal, and `unlocked_by_goal_id` is
     * `ondelete='SET NULL'`, so a lesson unlocked by a goal the user has since
     * deleted keeps the unlock and loses the attribution.
     */
    serve({
      ...EMPTY,
      recent: [
        { slug: 'where-your-money-goes', title: 'Where your money goes',
          gear_slug: 'boots', has_body: true, verified_by: 'read',
          unlocked_at: '2026-09-02T08:14:00', goal_id: null, goal_name: null },
      ],
    });
    const { container } = draw();
    await screen.findByText('Where your money goes');
    /*
     * *** THE FIRST VERSION OF THIS ASSERTION WAS THE WRONG STRING AND A
     * SABOTAGE PROVED IT. *** It checked for "None", which is what the DEFECT
     * is called and not what it would print. Rendering `{row.goal_name}`
     * unconditionally emits nothing for null, so the real failure is a dangling
     * preposition — "Unlocked by " with no name — and `String(null)` gives
     * "null". Both are asserted now, and the dangling "by" is the one that
     * would actually ship.
     */
    expect(container.textContent).not.toContain('Unlocked by');
    expect(container.textContent).not.toContain('None');
    expect(container.textContent).not.toContain('null');
    expect(container.textContent).not.toContain('undefined');
    // The label and the date share one element, so this matches the rendered
    // run rather than an element whose whole text is "Unlocked".
    expect(container.textContent).toMatch(/Unlocked\s*·/);
  });

  it('names the goal that unlocked a lesson when there is one', async () => {
    serve({
      ...EMPTY,
      recent: [
        { slug: 'what-your-apr-costs', title: 'What your APR actually costs',
          gear_slug: 'headlamp', has_body: true, verified_by: 'read',
          unlocked_at: '2026-09-02T08:14:00',
          goal_id: 1, goal_name: 'Pay off the Visa' },
      ],
    });
    draw();
    await screen.findByText('What your APR actually costs');
    expect(screen.getByText('Pay off the Visa')).toBeTruthy();
  });

  it('SAYS SO when an unlocked lesson has no write-up yet', async () => {
    // Eleven approved drafts are unseeded and four are deliberately unwritten,
    // so this is expected rather than broken — and offering a reader that
    // opens onto blank space is what looks broken.
    serve({
      ...EMPTY,
      recent: [
        { slug: 'what-your-apr-costs', title: 'What your APR actually costs',
          gear_slug: 'headlamp', has_body: false, verified_by: 'read',
          unlocked_at: '2026-09-02T08:14:00', goal_id: 1, goal_name: 'Visa' },
      ],
    });
    draw();
    await screen.findByText('What your APR actually costs');
    expect(screen.getByText('no write-up yet')).toBeTruthy();
  });

  it('prints the SERVER\'s reason for a lock and never derives its own',
    async () => {
      serve({
        ...EMPTY,
        next: [
          { slug: 'avalanche-vs-snowball', title: 'Avalanche or snowball',
            gear_slug: 'compass', surface: 'mountain', has_body: false,
            unlock_at_progress: 0.25, applies_to_direction: 'paydown',
            gate: 'altitude', reason: 'Reach 25% on Pay off the Visa',
            goal_id: 1, goal_name: 'Pay off the Visa', goal_progress: 0.1812 },
        ],
      });
      draw();
      await screen.findByText('Avalanche or snowball');
      expect(screen.getByText('Reach 25% on Pay off the Visa')).toBeTruthy();
      // Rounded, not truncated: 18.12% is 18%, and `toFixed` on a ratio is how
      // a percentage ends up reading 0%.
      expect(screen.getByText('18% now')).toBeTruthy();
    });

  it('SAYS IT CANNOT EXPLAIN a lock the server would not explain', async () => {
    /*
     * *** `reason: null` IS FAIL-CLOSED, NOT A BUG TO PAPER OVER. ***
     * `checks.check_reason` returns null for a `check_type` this build does not
     * implement, exactly as `run_check` refuses to unlock one. Rendering a
     * plausible sentence about a condition nothing tests would be worse than
     * saying nothing — and rendering literally nothing looks like a bug.
     */
    serve({
      ...EMPTY,
      next: [
        { slug: 'mystery', title: 'A lesson gated on something new',
          gear_slug: null, surface: 'mountain', has_body: false,
          unlock_at_progress: null, applies_to_direction: null,
          gate: null, reason: null,
          goal_id: null, goal_name: null, goal_progress: null },
      ],
    });
    const { container } = draw();
    await screen.findByText('A lesson gated on something new');
    expect(screen.getByText(/we cannot say what moves it yet/)).toBeTruthy();
    expect(container.textContent).not.toContain('null');
  });

  it('RENDERS NOTHING BUT A NOTE when the module is not installed', async () => {
    server.use(http.get(`${BASE}/api/v1/learnpal/stats`, () =>
      HttpResponse.json({ success: false }, { status: 404 })));
    draw();
    await screen.findByText(/Learn is not turned on here/);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('a recently finished lesson opens, which it could not until 2026-09-16', () => {
  /**
   * *** THE OWNER'S REPORT, AS AN ASSERTION. *** *"on learnpal, i cant seem to
   * click on my recently finished lessons. we should be able to do that"*.
   *
   * They were plain `<li>`s with a gear icon and two lines of text — the one
   * list in the app that names lessons you have EARNED, with no way to read any
   * of them, while `Lessons` had a working reader one file away. Nothing failed:
   * a list that is not clickable renders perfectly, passes axe, and overflows
   * nowhere. The only way to find it is to try to use the page.
   */
  const READABLE = {
    slug: 'apr-costs-you', title: 'What your APR actually costs you',
    gear_slug: null, has_body: true, verified_by: 'seed',
    unlocked_at: '2026-09-02T00:00:00', goal_name: 'Clear the card',
  } as never;
  const UNWRITTEN = {
    slug: 'no-text-yet', title: 'Where your money actually goes',
    gear_slug: null, has_body: false, verified_by: 'seed',
    unlocked_at: '2026-08-28T00:00:00', goal_name: null,
  } as never;

  it('is a real button, so a keyboard reaches it', async () => {
    serve({ ...EMPTY, recent: [READABLE] });
    draw();
    // By its accessible name, not by clicking a div: a `<div onClick>` looks
    // identical on screen and is unreachable without a mouse.
    expect(await screen.findByRole('button', { name: /Read: What your APR/ }))
      .toBeInTheDocument();
  });

  it('opens the reader with the lesson body when clicked', async () => {
    serve({ ...EMPTY, recent: [READABLE] });
    server.use(http.get(`${BASE}/api/v1/learnpal/lessons/apr-costs-you`, () =>
      HttpResponse.json({
        success: true,
        lesson: {
          slug: 'apr-costs-you', title: 'What your APR actually costs you',
          body_md: '## The short version\n\nInterest is charged daily.',
          earned: true, has_body: true,
        },
      })));

    draw();
    const row = await screen.findByRole('button', { name: /Read: What your APR/ });
    row.click();

    // The panel is keyed on the FETCHED detail, not on the click, so this is
    // the assertion that the request actually landed and rendered.
    await waitFor(() => expect(screen.getByText(/Interest is charged daily/))
      .toBeInTheDocument());
  });

  it('does NOT offer a reader for an earned lesson with no write-up', async () => {
    /* *** NOT AN OVERSIGHT — ELEVEN APPROVED DRAFTS ARE UNSEEDED AND FOUR
       LESSONS ARE DELIBERATELY UNWRITTEN. *** So an earned lesson with nothing
       to read is an expected state. A button onto blank space looks broken,
       which is the same call `Lessons` already made through `has_body`, and
       `reader.canOpen` is now that one rule. The row still SAYS so. */
    serve({ ...EMPTY, recent: [UNWRITTEN] });
    draw();
    await screen.findByText(/Where your money actually goes/);
    expect(screen.queryByRole('button', { name: /Read: Where your money/ })).toBeNull();
    /* Scoped to the section: the longer reads list can say "no write-up yet"
       too, and an unscoped match would pass on the wrong one the day the row
       stopped saying it. */
    const recent = within(screen.getByTestId('learnpal-recent'));
    expect(recent.getByText(/no write-up yet/)).toBeInTheDocument();
  });

  it('shows both kinds in one list without making the unwritten one clickable', async () => {
    // The mixed case, because that is what a real user has and it is where a
    // condition applied to the list rather than the row would show up.
    serve({ ...EMPTY, recent: [READABLE, UNWRITTEN] });
    draw();
    await screen.findByText(/Where your money actually goes/);
    expect(screen.getAllByRole('button', { name: /^Read: / })).toHaveLength(1);
  });
});

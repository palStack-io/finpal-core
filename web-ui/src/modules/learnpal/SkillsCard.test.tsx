import React from 'react';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../../__tests__/mocks/server';
import { api } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { SkillsCard, useSkillsProgress } from './SkillsCard';
import { SHORT_FOR_SKILL } from './shortForSkill';

beforeAll(() => { api.defaults.adapter = 'http'; });
beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'a@test.com', name: 'A' } as never, token: 't', refreshToken: 'r', isAuthenticated: true,
  });
});

// demo1's marks on 2026-11-20: independent (buffer and interest are used but not yet understood).
const off = { understood: false, used: false, remembered: false };
const skills = [
  { id: 'read-your-month', title: 'Read your month', marks: off },
  { id: 'fixed-costs', title: 'Know your fixed costs', marks: { ...off, understood: true } },
  { id: 'non-monthly', title: 'Plan for non-monthly costs', marks: off },
  { id: 'buffer', title: 'Build a buffer', marks: { ...off, used: true } },
  { id: 'interest', title: 'Understand interest', marks: { ...off, used: true, remembered: true } },
  { id: 'pay-down', title: 'Pay down debt', marks: off },
];

const Host: React.FC<{ week?: string | null }> = ({ week = null }) => {
  const { skills: s, loading } = useSkillsProgress();
  return (
    <MemoryRouter>
      <div data-testid="host" data-loading={String(loading)}>{s && <SkillsCard skills={s} thisWeekSkill={week} learnLink />}</div>
    </MemoryRouter>
  );
};
const serve = (body: unknown, status = 200) =>
  server.use(http.get('*/api/v1/learnpal/skills-progress', () => HttpResponse.json(body as never, { status })));
const stop = (id: string) => screen.getAllByTestId('skill-waypoint').find((li) => li.getAttribute('data-skill') === id)!;
const marks = (id: string) => Object.fromEntries(
  [...stop(id).querySelectorAll('[data-mark]')].map((m) => [m.getAttribute('data-mark'), m.getAttribute('data-filled') === 'true']),
);

describe('SkillsCard: the skills trail', () => {
  it('draws six waypoints, one card per skill, in the server order under "Your skills"', async () => {
    serve({ enabled: true, skills });
    render(<Host />);
    expect(await screen.findByText('Your skills')).toBeInTheDocument();
    const stops = screen.getAllByTestId('skill-waypoint');
    expect(stops.map((s) => s.getAttribute('data-skill'))).toEqual(skills.map((s) => s.id));
    expect(within(stops[0]).getByRole('heading', { name: 'Read your month' })).toBeInTheDocument();
  });

  it('every card lists the three marks as words, filled or outline from skills-progress, each on its own', async () => {
    serve({ enabled: true, skills });
    render(<Host />);
    await screen.findByText('Your skills');
    for (const s of skills) {
      expect(within(stop(s.id)).getByText('Understood', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();
      expect(within(stop(s.id)).getByText('Used on your money', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();
      expect(within(stop(s.id)).getByText('Still remembered', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();
      expect(marks(s.id)).toEqual(s.marks);
    }
    // Independent: used and remembered without understood.
    expect(marks('interest')).toEqual({ understood: false, used: true, remembered: true });
  });

  it('says each mark\'s state to a screen reader ("Not yet understood")', async () => {
    serve({ enabled: true, skills });
    render(<Host />);
    await screen.findByText('Your skills');
    const buffer = stop('buffer');
    expect(within(buffer).getByText('Not yet understood')).toHaveClass('sr-only');
    expect(within(buffer).getByText('Used on your money', { selector: '.sr-only' })).toBeInTheDocument();
    expect(within(buffer).getByText('Not yet remembered')).toHaveClass('sr-only');
  });

  it('a waypoint is filled once its skill has any mark', async () => {
    serve({ enabled: true, skills });
    render(<Host />);
    await screen.findByText('Your skills');
    const on = (id: string) => stop(id).querySelector('.fp-skills-trail__dot')!.getAttribute('data-on');
    expect(on('read-your-month')).toBe('false');
    expect(on('fixed-costs')).toBe('true');
    expect(on('buffer')).toBe('true');
  });

  it('highlights the skill held in This week, and only that one', async () => {
    serve({ enabled: true, skills });
    render(<Host week="fixed-costs" />);
    await screen.findByText('Your skills');
    expect(screen.getAllByTestId('skill-this-week')).toHaveLength(1);
    expect(stop('fixed-costs')).toHaveAttribute('data-this-week', 'true');
    expect(within(stop('fixed-costs')).getByText('This week')).toBeInTheDocument();
    expect(stop('buffer')).not.toHaveAttribute('data-this-week');
  });

  it('no highlight when nothing is held this week', async () => {
    serve({ enabled: true, skills });
    render(<Host week={null} />);
    await screen.findByText('Your skills');
    expect(screen.queryByTestId('skill-this-week')).toBeNull();
  });

  it('each card opens its own short lesson (older server: no `short` field, the written-out map): "Start, 1 min" before understood, "Read why, 1 min" after, named per skill', async () => {
    serve({ enabled: true, skills });
    render(<Host />);
    await screen.findByText('Your skills');
    expect(within(stop('read-your-month')).getByRole('button', { name: 'Start, 1 min: Read your month' }))
      .toHaveAttribute('data-short', 'month');
    expect(within(stop('fixed-costs')).getByRole('button', { name: 'Read why, 1 min: Know your fixed costs' }))
      .toHaveAttribute('data-short', 'fixed-share');
    // Used but not understood still starts.
    expect(within(stop('buffer')).getByRole('button', { name: 'Start, 1 min: Build a buffer' })).toBeInTheDocument();
    expect(within(stop('pay-down')).getByRole('button')).toHaveAttribute('data-short', 'debt-order');
  });

  it('the link opens the short lesson panel for that lesson', async () => {
    serve({ enabled: true, skills });
    let asked = '';
    server.use(http.get('*/api/v1/learnpal/short/:id', ({ params }) => {
      asked = String(params.id);
      return HttpResponse.json({ success: false }, { status: 404 });
    }));
    render(<Host />);
    await screen.findByText('Your skills');
    await userEvent.click(within(stop('non-monthly')).getByRole('button'));
    expect(await screen.findByText("This one doesn't apply to your numbers right now.")).toBeInTheDocument();
    expect(asked).toBe('non-monthly');
  });

  it('links only to a lesson the server says applies now (`short`), and none when it is null', async () => {
    serve({ enabled: true, skills: skills.map((x) => ({ ...x, short: x.id === 'interest' ? 'interest' : null })) });
    render(<Host />);
    await screen.findByText('Your skills');
    expect(screen.getAllByTestId('skill-open')).toHaveLength(1);
    expect(within(stop('interest')).getByRole('button', { name: 'Start, 1 min: Understand interest' }))
      .toHaveAttribute('data-short', 'interest');
    expect(within(stop('buffer')).queryByRole('button')).toBeNull();
  });

  it('maps every skill the server lists to a short lesson', () => {
    expect(Object.keys(SHORT_FOR_SKILL).sort()).toEqual(skills.map((s) => s.id).sort());
  });

  it('links to the Learn page when asked (the Dashboard)', async () => {
    serve({ enabled: true, skills });
    render(<Host />);
    expect(await screen.findByRole('link', { name: 'Open Learn' })).toHaveAttribute('href', '/learnpal');
  });

  it('is hidden when learning is off or the fetch fails', async () => {
    for (const [body, status] of [[{ enabled: false, skills: [] }, 200], [{}, 500]] as const) {
      serve(body, status);
      const { unmount } = render(<Host />);
      await new Promise((r) => setTimeout(r, 50));
      await waitFor(() => expect(screen.queryByTestId('skills-card')).toBeNull());
      unmount();
    }
  });

  it('reports loading until the fetch settles, then not loading with or without skills', async () => {
    serve({ enabled: true, skills });
    const { unmount } = render(<Host />);
    expect(screen.getByTestId('host')).toHaveAttribute('data-loading', 'true');
    await waitFor(() => expect(screen.getByTestId('host')).toHaveAttribute('data-loading', 'false'));
    unmount();
    serve({ enabled: false, skills: [] });
    render(<Host />);
    await waitFor(() => expect(screen.getByTestId('host')).toHaveAttribute('data-loading', 'false'));
    expect(screen.queryByTestId('skills-card')).toBeNull();
  });
});

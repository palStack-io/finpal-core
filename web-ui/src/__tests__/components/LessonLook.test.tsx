/**
 * Redesign W1 (Harun 2026-11-26): "I want all learn lessons to have a similar theme so it's easier to tell them apart",
 * and "make the learnPal lessons a centred pop-up instead of a slide".
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LessonLink } from '../../components/learn/LessonLink';
import { LessonStrip } from '../../components/learn/LessonStrip';


describe('LessonLink', () => {
  it('is a lesson at a glance: book icon, the Learn look, its minutes', () => {
    const onOpen = vi.fn();
    render(<LessonLink lessonId="budget-over-mid-month" minutes={2} onOpen={onOpen}>Why this matters</LessonLink>);
    const link = screen.getByRole('button', { name: /Why this matters \(2 min\)/ });
    expect(link).toHaveAttribute('data-kind', 'lesson');
    expect(link.classList.contains('fp-lesson-link')).toBe(true);
    expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith('budget-over-mid-month');
  });
});

describe('LessonStrip', () => {
  it('shows at most three lessons, the count done, and a way into Learn', () => {
    render(<MemoryRouter><LessonStrip title="Learn about retirement" doneCount={3} total={8} lessons={[
      { id: 'a', title: 'The match is part of your pay', minutes: 2, next: true },
      { id: 'b', title: 'Tax now or tax later', minutes: 3 },
      { id: 'c', title: 'How much is enough?', minutes: 4 },
      { id: 'd', title: 'Do not cash out', minutes: 2 },
    ]} /></MemoryRouter>);
    const strip = screen.getByTestId('lesson-strip');
    expect(strip.classList.contains('fp-lesson-strip')).toBe(true);
    expect(strip.querySelectorAll('[data-kind="lesson"]')).toHaveLength(3);
    expect(strip).toHaveTextContent('3 of 8 done');
    expect(strip).toHaveTextContent('Next · 2 min');
    expect(screen.getByRole('link', { name: 'All in Learn' })).toHaveAttribute('href', '/learnpal');
  });
});

// The centred lesson panels, the Learn look at every lesson entry point and the highlighted Learn slots arrive with
// the pages that draw them in the 2026-12 core catch-up (Learn, Budgets), each with its part of this file.

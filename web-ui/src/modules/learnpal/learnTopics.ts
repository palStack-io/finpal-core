/**
 * Learn C's topic tiles (redesign W3, approved 2026-11-26): what to learn, grouped, each with the server's own progress.
 * Pure: no fetching, no money maths.
 *
 * Core edition: one topic, Money basics (the six core skills). Core's learnPal serves no module tracks and no
 * Your next dollar, so there is nothing else to list and nothing locked to preview.
 */
import type { SkillProgress } from '../../types/learnpal';

export interface LearnTopic {
  id: string;
  title: string;
  line: string;
  done: number | null;
  total: number | null;
  href: string | null;
  locked: boolean;
}

const understood = (s: SkillProgress[]) => s.filter((x) => x.marks.understood).length;

export function learnTopics(input: { skills: SkillProgress[] | null }): LearnTopic[] {
  const { skills } = input;
  return [{
    id: 'core', title: 'Money basics', line: 'Your month, fixed costs, a buffer, interest, debt',
    done: skills ? understood(skills) : null, total: skills ? skills.length : null, href: '/learnpal/topic/core', locked: false,
  }];
}

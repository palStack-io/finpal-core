/**
 * Each skill's short lesson (server `short_lessons.py`, `SHORT_LESSONS[*].skill`). Written out, not derived, so a
 * renamed lesson fails a test rather than opening a 404.
 */
export const SHORT_FOR_SKILL: Record<string, string> = {
  'read-your-month': 'month',
  'fixed-costs': 'fixed-share',
  'non-monthly': 'non-monthly',
  buffer: 'buffer',
  interest: 'interest',
  'pay-down': 'debt-order',
};

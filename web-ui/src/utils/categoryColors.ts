/**
 * The one palette for telling categories, budgets, holdings and sectors apart (Harun 2026-11-21: "all categories and
 * budgets all have different colors but always have green for income and red for loss"). Eight hues, none green or
 * red; a list colours by position, so no two rows in one view share a colour until the ninth. `CATEGORY_REST` is the
 * neutral for "everything else" and "not sorted yet", which are not categories.
 */
export const CATEGORY_COLORS = [
  'var(--cat-1)', 'var(--cat-2)', 'var(--cat-3)', 'var(--cat-4)',
  'var(--cat-5)', 'var(--cat-6)', 'var(--cat-7)', 'var(--cat-8)',
] as const;

export const CATEGORY_REST = 'var(--cat-rest)';

export const categoryColor = (index: number): string => CATEGORY_COLORS[index % CATEGORY_COLORS.length];

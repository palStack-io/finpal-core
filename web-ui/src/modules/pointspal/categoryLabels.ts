/** pointsPal category slugs in words (hosted finPal's `pointspal.category.*`, in English: core has no i18n). */
const CATEGORY: Record<string, string> = {
  travel_portal: 'Travel booked with the issuer',
  flights_direct: 'Flights',
  hotels_direct: 'Hotels',
  dining: 'Dining',
  groceries: 'Groceries',
  gas: 'Gas',
  streaming: 'Streaming',
  transit: 'Transit',
  online_shopping: 'Online shopping',
  advertising: 'Advertising',
  drugstores: 'Drugstores',
  home_improvement: 'Home improvement',
  office_supplies: 'Office supplies',
  phone_internet: 'Phone and internet',
  fitness: 'Fitness',
  entertainment: 'Entertainment',
  rotating: 'Rotating categories',
  mobile_wallet: 'Mobile wallet',
  rent_mortgage: 'Rent',
  other: 'Everything else',
  travel: 'Travel',
};

/** A pointsPal category slug in words ("dining" -> "Dining", "other" -> "Everything else"); never the raw slug. */
export const categoryLabel = (slug: string | null | undefined): string => {
  if (!slug) return '';
  if (CATEGORY[slug]) return CATEGORY[slug];
  // A slug outside the list (older data, e.g. "hotels") reads as words, never as the raw slug.
  const words = slug.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A multiplier as people say it: 4 -> "4x", 1.5 -> "1.5x". */
export const multiplierLabel = (m: number | null | undefined): string =>
  m == null ? '' : `${Number.isInteger(m) ? m : Number(m.toFixed(2))}x`;

/** A points figure: "1 pt", "38,120 pts". */
export const pointsLabel = (n: number | null | undefined): string => {
  const value = Number.isFinite(n) ? (n as number) : 0;
  return value === 1 ? '1 pt' : `${value.toLocaleString()} pts`;
};

/** The home's "best move" line, by how the best value is reached. */
export const BEST_MOVE: Record<'partner' | 'valuation' | 'cash', (card: string, points: string, money: string) => string> = {
  partner: (card, points, money) =>
    `Best move: move ${card}'s ${points} points to a travel partner when you book. That is about ${money} more than cash.`,
  valuation: (card, points, money) =>
    `Best move: use ${card}'s ${points} points for travel rather than cash. That is about ${money} more.`,
  cash: () => 'Your points are worth the same however you use them.',
};

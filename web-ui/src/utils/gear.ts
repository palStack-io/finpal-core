/**
 * The 21 pieces of kit, split the way Basecamp shows them: what you wear on the climb and what stays at camp.
 * Slugs are the server's (`src/services/literacy/gear.py`); the two lists together are every piece.
 */
export const WORN_SLUGS = [
  'map', 'boots', 'rope', 'gloves', 'compass', 'headlamp', 'water-bottle',
  'trekking-poles', 'ice-axe', 'carabiner', 'helmet', 'oxygen',
] as const;

/** The nine that are objects rather than clothing. */
export const CARRIED_SLUGS = [
  'guidebook', 'signpost', 'slope-gauge', 'pack-scale', 'thermometer',
  'alpine-start', 'bivvy', 'cache', 'tent',
] as const;

/** A piece's name in words: `ice-axe` -> `ice axe`. */
export const gearLabel = (slug: string): string => slug.replace(/[-_]/g, ' ');

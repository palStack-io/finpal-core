/**
 * Dates in words, in English (core has no language layer; hosted finPal's `i18n/format.ts` `date` is the same call in
 * the reader's language). Default: "Dec 11, 2026".
 */
export const formatDate = (
  d: Date | string | number,
  opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' },
): string => new Intl.DateTimeFormat('en-US', opts).format(d instanceof Date ? d : new Date(d));

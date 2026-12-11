/**
 * One word for spending that has no category yet, in every client and spelling.
 *
 * "Uncategorised" (and, on the same Dashboard, "Uncategorized") read as a deficit and an instruction. "Not
 * sorted yet" says where things stand and that sorting is still ahead (voice rules 3 and 6). The API can send
 * the literal 'Uncategorized' for a missing category, so both spellings are folded here, once.
 */
const UNSORTED = new Set(['', 'uncategorized', 'uncategorised']);

export const categoryLabel = (name?: string | null): string =>
  UNSORTED.has((name ?? '').trim().toLowerCase()) ? 'Not sorted yet' : (name as string);

/**
 * The calendar day on the person's own clock, as YYYY-MM-DD.
 *
 * `new Date().toISOString().split('T')[0]` is the UTC day: at 8 pm on Nov 30 in Los Angeles it says Dec 1, so a
 * new transaction defaulted into next month's budget (transactions review 2026-11-18, T-06), and a local month start
 * like `new Date(2026, 10, 1)` became Oct 31 east of UTC. finPal mobile fixed the same pattern in `localDate.ts`.
 */
export function localISODate(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

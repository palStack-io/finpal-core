import { afterEach, describe, expect, it } from 'vitest';
import { currentMonthRange } from '../../services/api/spendingSummary';

/* The range is the reader's own calendar month. It used to pass local midnight through
   toISOString(), which is UTC, so east of UTC both ends moved back a day (Feb 28 to Mar 30). */
describe('currentMonthRange', () => {
  const tz = process.env.TZ;
  afterEach(() => { process.env.TZ = tz; });

  for (const zone of ['Asia/Tokyo', 'Europe/Berlin', 'UTC', 'America/Los_Angeles']) {
    it(`is the whole local month in ${zone}`, () => {
      process.env.TZ = zone;
      expect(currentMonthRange(new Date(2026, 2, 15, 12))).toEqual({ start_date: '2026-03-01', end_date: '2026-03-31' });
      expect(currentMonthRange(new Date(2028, 1, 1, 0, 30))).toEqual({ start_date: '2028-02-01', end_date: '2028-02-29' });
    });
  }
});

/** The goal card's mini mountain: sized by the goal, the marker as far up as the server's progress. */
import { describe, expect, it } from 'vitest';
import { miniPeak, MIN_SCALE } from '../../utils/miniPeak';

describe('miniPeak', () => {
  it('a bigger goal draws a taller mountain, never smaller than the floor', () => {
    expect(miniPeak(2, 0.9, 0).scale).toBeGreaterThan(miniPeak(2, 0.5, 0).scale);
    expect(miniPeak(2, 0.05, 0).scale).toBe(MIN_SCALE);
  });

  it('puts the marker at the foot at 0, on the summit at 1, and halfway up at 0.5', () => {
    const g0 = miniPeak(3, 1, 0);
    const g1 = miniPeak(3, 1, 1);
    const half = miniPeak(3, 1, 0.5);
    expect(g0.marker[1]).toBe(100);
    expect(g1.marker).toEqual(g1.summit);
    expect(half.marker[1]).toBeCloseTo((100 + g1.summit[1]) / 2, 5);
  });

  it('clamps an overshoot to the summit and reads an unmeasured goal as the flat ridge', () => {
    expect(miniPeak(1, 1, 1.4).marker).toEqual(miniPeak(1, 1, 1).marker);
    expect(miniPeak(null, 1, 0.3, true).snow).toBeUndefined();
  });
});

/**
 * A goal card's mini mountain (Goals, Wave 1, 2026-11-20). Harun's height rule, binding: the mountain is SIZED BY THE
 * GOAL (the server's `peak.size`, read through `goalPeakHeight`) and HOW FAR UP is the server's `progress`. Pure, so
 * the marker's place is tested without a DOM.
 *
 * The drawing box is `0 0 100 100`, ground at y=100. The peak is the band's real silhouette, scaled to its height
 * (never below `MIN_SCALE`, so a small goal is still a mountain and not a speck). The marker sits on the left flank at
 * the progress height: on the straight line from the left foot to the summit, which follows the real flank closely at
 * this size.
 */
import { RANGE_SILHOUETTES, RANGE_UNMEASURED, shapeSummit } from './rangeSilhouettes';

export const MIN_SCALE = 0.45;

export interface MiniPeakGeometry {
  body: string;
  shade?: string;
  snow?: string;
  /** Uniform scale of the 0..100 shape, anchored bottom-centre. */
  scale: number;
  summit: [number, number];
  marker: [number, number];
}

const place = ([x, y]: [number, number], scale: number): [number, number] =>
  [50 + (x - 50) * scale, 100 - (100 - y) * scale];

export function miniPeak(band: number | null, height: number, progress: number, unmeasured = false): MiniPeakGeometry {
  const shape = unmeasured || band === null ? RANGE_UNMEASURED : (RANGE_SILHOUETTES[band] ?? RANGE_UNMEASURED);
  const scale = Math.max(MIN_SCALE, Math.min(1, height));
  const top = shapeSummit(shape.body);
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  // Left foot of the flank: where the outline meets the ground left of the summit (x=0 on these shapes).
  const foot: [number, number] = [0, 100];
  const onShape: [number, number] = [foot[0] + (top[0] - foot[0]) * p, foot[1] + (top[1] - foot[1]) * p];
  return {
    body: shape.body, shade: shape.shade, snow: shape.snow, scale,
    summit: place(top, scale),
    marker: place(onShape, scale),
  };
}

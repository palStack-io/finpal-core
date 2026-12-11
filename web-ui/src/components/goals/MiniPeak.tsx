import React from 'react';
import { miniPeak } from '../../utils/miniPeak';
import { goalPeakHeight, goalProgress } from '../../utils/goalPeak';
import type { Goal } from '../../types/goal';

/**
 * The goal card's mini mountain (Goals, Wave 1, 2026-11-20): the real silhouette, SIZED BY THE GOAL (server
 * `peak.size`), with a marker AS FAR UP as the server's `progress`; a finished goal flies a small flag on its summit.
 * Decorative (`aria-hidden`): every figure it stands for is written beside it.
 */
export const MiniPeak: React.FC<{ goal: Goal; width?: number; height?: number }> = ({ goal, width = 64, height = 44 }) => {
  const peak = goal.peak;
  if (!peak) return null;
  const g = miniPeak(peak.band, goalPeakHeight(peak), goalProgress(goal), peak.unmeasured);
  const fill = peak.unmeasured ? 'var(--peak-unmeasured, #7d9086)' : peak.scale === 'cost' ? 'var(--peak-cost)' : 'var(--peak-build)';
  const finished = goal.status === 'achieved' || goalProgress(goal) >= 1;
  const transform = `translate(${50 - 50 * g.scale} ${100 - 100 * g.scale}) scale(${g.scale})`;
  return (
    <span className="fp-mini-peak" data-testid={`goal-peak-${goal.id}`} aria-hidden="true">
    <svg viewBox="-4 -14 108 116" width={width} height={height}
      aria-hidden="true" focusable="false">
      <g transform={transform}>
        <path d={g.body} fill={fill} />
        {g.shade && <path d={g.shade} fill="#000000" opacity={0.16} />}
        {g.snow && <path d={g.snow} fill="#ffffff" opacity={0.85} />}
      </g>
      {finished ? (
        <g className="fp-mini-peak__flag">
          <path d={`M${g.summit[0]} ${g.summit[1]} V${g.summit[1] - 12}`} stroke="var(--text-primary)" strokeWidth={2} />
          <path d={`M${g.summit[0]} ${g.summit[1] - 12} l9 3 l-9 3 z`} fill="#fde68a" stroke="var(--text-primary)" strokeWidth={1} />
        </g>
      ) : !peak.unmeasured && (
        <circle className="fp-mini-peak__marker" cx={g.marker[0]} cy={g.marker[1]} r={6} fill="#fde68a"
          stroke="var(--text-primary)" strokeWidth={2} />
      )}
    </svg>
    </span>
  );
};

export default MiniPeak;

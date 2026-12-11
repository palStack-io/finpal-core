/**
 * A lesson's "Your number" chart in one small bar, for the Why line under a page hero (Budgets C, 2026-11-20).
 *
 * Drawn from the lesson's own `try` figures, so it can never say a different number from the lesson it opens. Only the
 * fixed-share and non-monthly lessons have a compact form; any other kind, or a missing or odd figure, draws nothing and
 * the sentence stands alone. The bar grows once with the kit's FillBar (at rest under reduced motion); the label says
 * the figure in words. Core edition: English literals, and the two kinds' checks live here (hosted finPal reads them
 * from its `lessonChartModel.ts`, which core does not have).
 */
import React from 'react';
import { FillBar } from '../../motion';
import { formatMoney } from '../../styles/money';
import type { ShortTry } from '../../types/learnpal';

const num = (v: unknown): number | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type CompactModel = { kind: 'fixed_share'; percent: number } | { kind: 'sinking'; monthly: number; yearly: number };

export function compactModel(t: ShortTry | null | undefined): CompactModel | null {
  if (!t || typeof t !== 'object') return null;
  if (t.kind === 'fixed_share') {
    const percent = num(t.share_percent);
    if (percent === null || percent < 0 || percent > 100) return null;
    return { kind: 'fixed_share', percent: Math.round(percent) };
  }
  if (t.kind === 'sinking') {
    const yearly = num(t.yearly); const monthly = num(t.monthly);
    if (yearly === null || monthly === null || yearly <= 0 || monthly <= 0 || !t.item) return null;
    return { kind: 'sinking', monthly, yearly };
  }
  return null;
}

export const CompactLessonChart: React.FC<{ figures: ShortTry | null; currency: string }> = ({ figures, currency }) => {
  const model = compactModel(figures);
  if (!model) return null;
  const money = (v: number) => formatMoney(v, { currency });
  let share: number; let name: string; let label: string;
  if (model.kind === 'fixed_share') {
    share = model.percent / 100;
    name = `${model.percent}% of what came in is fixed; ${100 - model.percent}% is still yours to choose`;
    label = `Fixed ${model.percent}%`;
  } else {
    share = model.monthly / model.yearly;
    name = `Twelve months of ${money(model.monthly)} adding up to ${money(model.yearly)}`;
    label = `${money(model.monthly)} a month`;
  }
  return (
    <span className="fp-why-line__chart" role="img" aria-label={name}>
      <span className="fp-why-line__bar" aria-hidden="true">
        <FillBar value={share} style={{ background: 'var(--kt-seg-1)', borderRadius: 5 }} />
      </span>
      <span className="fp-why-line__figure" aria-hidden="true">{label}</span>
    </span>
  );
};

export default CompactLessonChart;

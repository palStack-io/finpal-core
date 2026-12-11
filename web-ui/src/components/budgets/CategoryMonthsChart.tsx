import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { formatDate } from '../../utils/formatDate';

/**
 * The last six months of one budget's category, as bars, inside the opened row (Harun 2026-11-21: the this-month-vs-last
 * card "takes a lot of real estate"; show it when a budget is opened, and "we need a way to see the last few months, so
 * maybe a bar chart"). Bars and the average line are the server's (`GET /budgets/compare?category_id=&months=6`, each
 * subcategory under its top category). The live month is drawn lighter and says "so far"; the plan is a dashed line.
 */
interface Point { month: string; total: number; partial: boolean }

export const CategoryMonthsChart: React.FC<{ categoryId: number; plan: number; format: (n: number) => string }> = ({ categoryId, plan, format }) => {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [average, setAverage] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    api.get<{ series?: { months: Point[]; average: number | null } }>('/api/v1/budgets/compare', { params: { category_id: categoryId, months: 6 } })
      .then((r) => { if (live) { setPoints(r.data.series?.months ?? []); setAverage(r.data.series?.average ?? null); } })
      .catch(() => { if (live) setPoints([]); });
    return () => { live = false; };
  }, [categoryId]);

  if (!points || points.length === 0) return null;
  const max = Math.max(plan, ...points.map((p) => p.total), 1);
  const label = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return formatDate(new Date(y, m - 1, 1), { month: 'short' });
  };
  return (
    <figure className="fp-cat-months" data-testid="category-months-chart">
      <figcaption className="fp-cat-months__cap">
        {'Last six months'}
        {average !== null && <span>{`Usual: ${format(average)} a month`}</span>}
      </figcaption>
      <div className="fp-cat-months__plot" role="img" aria-label={points.map((p) => `${label(p.month)} ${format(p.total)}`).join(', ')}>
        {plan > 0 && <span className="fp-cat-months__plan" style={{ bottom: `${(plan / max) * 100}%` }} aria-hidden="true" />}
        {points.map((p) => (
          <div key={p.month} className="fp-cat-months__col" aria-hidden="true">
            <span className="fp-cat-months__val">{format(p.total)}</span>
            <i className={p.partial ? 'fp-cat-months__bar is-partial' : 'fp-cat-months__bar'} style={{ height: `${(p.total / max) * 100}%` }} />
            <span className="fp-cat-months__month">{p.partial ? `${label(p.month)} so far` : label(p.month)}</span>
          </div>
        ))}
      </div>
      {plan > 0 && <p className="fp-cat-months__legend">{`Dashed line: your plan, ${format(plan)}`}</p>}
    </figure>
  );
};

export default CategoryMonthsChart;

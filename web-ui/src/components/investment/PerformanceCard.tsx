import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { formatDate } from '../../utils/formatDate';

/**
 * The portfolio over time, at the top of Investments (Harun 2026-11-21: "more emphasis on the investment page, add
 * things users usually look for"). The server's `GET /investments/performance?period=` (`summary.performance`): what
 * the holdings you own now were worth each day, in your currency. Labelled as exactly that, since buys and sells along
 * the way are not in it. A holding the feed has no history for is named under the chart, not silently dropped.
 */
const PERIODS = ['1mo', '6mo', '1y'] as const;
type Period = typeof PERIODS[number];
const PERIOD_LABEL: Record<Period, string> = { '1mo': '1 month', '6mo': '6 months', '1y': '1 year' };
interface Perf { points: Array<{ date: string; worth: number }>; missing: string[] }

const W = 800;
const H = 220;

export const PerformanceCard: React.FC<{ format: (n: number, signed?: boolean) => string }> = ({ format }) => {
  const [period, setPeriod] = useState<Period>('6mo');
  const [perf, setPerf] = useState<Perf | null>(null);

  useEffect(() => {
    let live = true;
    setPerf(null);
    api.get<Perf & { success: boolean }>('/api/v1/investments/performance', { params: { period } })
      .then((r) => { if (live) setPerf({ points: r.data.points ?? [], missing: r.data.missing ?? [] }); })
      .catch(() => { if (live) setPerf({ points: [], missing: [] }); });
    return () => { live = false; };
  }, [period]);

  const pts = perf?.points ?? [];
  let body: React.ReactNode = <p className="fp-report-muted">{'Loading prices…'}</p>;
  if (perf && pts.length < 2) body = <p className="fp-report-muted">{'No price history to draw yet.'}</p>;
  if (perf && pts.length >= 2) {
    const vals = pts.map((p) => p.worth);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = hi - lo || 1;
    const x = (i: number) => (i / (pts.length - 1)) * W;
    const y = (v: number) => H - 10 - ((v - lo) / span) * (H - 20);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.worth).toFixed(1)}`).join(' ');
    const first = pts[0];
    const last = pts[pts.length - 1];
    const change = last.worth - first.worth;
    const pct = first.worth > 0 ? (change / first.worth) * 100 : null;
    const up = change >= 0;
    const day = (d: string) => formatDate(new Date(`${d}T12:00:00`), { month: 'short', day: 'numeric', year: 'numeric' });
    body = (
      <>
        <p className="fp-perf__head">
          <b className={up ? 'fp-inv-gain is-up' : 'fp-inv-gain is-down'}>{format(change, true)}{pct !== null ? ` (${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%)` : ''}</b>
          <span>{`since ${day(first.date)}`}</span>
        </p>
        <svg className="fp-perf__chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
          aria-label={`Worth went from ${format(first.worth)} on ${day(first.date)} to ${format(last.worth)} on ${day(last.date)}`}>
          <path d={`${line} L${W},${H} L0,${H} Z`} className={up ? 'fp-price-chart__area' : 'fp-price-chart__area is-down'} />
          <path d={line} className={up ? 'fp-price-chart__line' : 'fp-price-chart__line is-down'} vectorEffect="non-scaling-stroke" />
        </svg>
        <p className="fp-price-chart__foot">
          <span>{day(first.date)}: <b>{format(first.worth)}</b></span>
          <span>{day(last.date)}: <b>{format(last.worth)}</b></span>
        </p>
      </>
    );
  }
  return (
    <section className="fp-surface fp-perf" aria-labelledby="perf-title" data-testid="investments-performance">
      <div className="fp-price-card__head">
        <div>
          <h2 id="perf-title" className="fp-perf__title">{'Your investments over time'}</h2>
          <p className="fp-perf__sub">{'What the holdings you own today were worth each day.'}</p>
        </div>
        <div className="fp-seg" role="group" aria-label={'Your investments over time'}>
          {PERIODS.map((p) => (
            <button key={p} type="button" className="fp-seg__item mk-press" aria-pressed={p === period}
              onClick={() => setPeriod(p)}>{PERIOD_LABEL[p]}</button>
          ))}
        </div>
      </div>
      {body}
      {perf && perf.missing.length > 0 && (
        <p className="fp-perf__sub">{`Not in the chart (no price history): ${perf.missing.join(', ')}.`}</p>
      )}
    </section>
  );
};

export default PerformanceCard;

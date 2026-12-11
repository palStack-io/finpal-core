import React, { useEffect, useState } from 'react';
import { investmentService } from '../../services/api/investments';
import { formatDate } from '../../utils/formatDate';

/**
 * One holding's price over time (Harun 2026-11-21, "more visuals for investments"), from the server's history
 * endpoint (`GET /investments/history/<symbol>?period=`; daily closes from the price feed, cached). A dashed line marks
 * the price paid, so "above or below what I paid" is a glance. The feed can have no history for a ticker: then the
 * card says so instead of drawing an empty frame.
 */
const PERIODS = ['1mo', '6mo', '1y'] as const;
type Period = typeof PERIODS[number];
const PERIOD_LABEL: Record<Period, string> = { '1mo': '1 month', '6mo': '6 months', '1y': '1 year' };
interface Point { date: string; close: number }

const W = 600;
const H = 160;

export const PriceHistoryCard: React.FC<{ symbol: string; paid: number; format: (n: number) => string }> = ({ symbol, paid, format }) => {
  const [period, setPeriod] = useState<Period>('6mo');
  const [points, setPoints] = useState<Point[] | null>(null);

  useEffect(() => {
    let live = true;
    setPoints(null);
    investmentService.getHistory(symbol, undefined, period)
      .then((r: { history?: Array<{ date: string; close: number }> }) => {
        if (live) setPoints((r.history ?? []).filter((p) => Number.isFinite(Number(p.close)) && Number(p.close) > 0)
          .map((p) => ({ date: p.date, close: Number(p.close) })));
      })
      .catch(() => { if (live) setPoints([]); });
    return () => { live = false; };
  }, [symbol, period]);

  const label = (p: Period) => PERIOD_LABEL[p];
  let chart: React.ReactNode = <p className="fp-report-muted">{'Loading prices…'}</p>;
  if (points && points.length < 2) chart = <p className="fp-report-muted">{'No price history for this one yet.'}</p>;
  if (points && points.length >= 2) {
    const closes = points.map((p) => p.close);
    const lo = Math.min(...closes, paid > 0 ? paid : Infinity);
    const hi = Math.max(...closes, paid);
    const span = hi - lo || 1;
    const x = (i: number) => (i / (points.length - 1)) * W;
    const y = (v: number) => H - 8 - ((v - lo) / span) * (H - 16);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.close).toFixed(1)}`).join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    const up = last.close >= first.close;
    chart = (
      <>
        <svg className="fp-price-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
          aria-label={`${symbol} price, from ${format(first.close)} to ${format(last.close)}`}>
          <path d={`${line} L${W},${H} L0,${H} Z`} className={up ? 'fp-price-chart__area' : 'fp-price-chart__area is-down'} />
          <path d={line} className={up ? 'fp-price-chart__line' : 'fp-price-chart__line is-down'} vectorEffect="non-scaling-stroke" />
          {paid > 0 && <line x1="0" x2={W} y1={y(paid)} y2={y(paid)} className="fp-price-chart__paid" vectorEffect="non-scaling-stroke" />}
        </svg>
        <p className="fp-price-chart__foot">
          <span>{formatDate(new Date(`${first.date}T12:00:00`), { month: 'short', day: 'numeric', year: 'numeric' })}: <b>{format(first.close)}</b></span>
          <span>{formatDate(new Date(`${last.date}T12:00:00`), { month: 'short', day: 'numeric', year: 'numeric' })}: <b>{format(last.close)}</b></span>
        </p>
        {paid > 0 && <p className="fp-price-chart__key"><i aria-hidden="true" /> {`What you paid: ${format(paid)} a share`}</p>}
      </>
    );
  }
  return (
    <section className="fp-price-card" aria-labelledby="price-history-title" data-testid="price-history">
      <div className="fp-price-card__head">
        <h3 id="price-history-title" className="fp-price-card__title">{'Price over time'}</h3>
        <div className="fp-seg" role="group" aria-label={'Price over time'}>
          {PERIODS.map((p) => (
            <button key={p} type="button" className="fp-seg__item mk-press" aria-pressed={p === period}
              onClick={() => setPeriod(p)}>{label(p)}</button>
          ))}
        </div>
      </div>
      {chart}
    </section>
  );
};

export default PriceHistoryCard;

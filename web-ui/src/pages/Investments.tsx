import { valueSplit, lastPriceUpdate } from '../utils/holdingTotals';
import { CATEGORY_COLORS } from '../utils/categoryColors';
import { wholePercent, signedWholePercent } from '../utils/percent';
import { formatDate } from '../utils/formatDate';
import { Data } from '../components/common/Data';
import React, { useState, useEffect } from 'react';
import { LineChart, Plus, RefreshCw } from 'lucide-react';
import { investmentService } from '../services/api/investments';
import { useToast } from '../contexts/ToastContext';
import { useAuthStore } from '../store/authStore';
import { FirstVisitCard } from '../components/onboarding/FirstVisitCard';
import { useGuideStore, isGuideOpen } from '../store/guideStore';
import { AddHoldingModal } from '../components/investment/AddHoldingModal';
import { StockDetailModal } from '../components/investment/StockDetailModal';
import { useSurfaceCoins } from '../contexts/CoinAwardContext';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Surface } from '../components/common/Surface';
import { ListRow } from '../components/list/ListRow';
import { PageSkeleton } from '../components/PageSkeleton';
import { formatMoney } from '../styles/money';
import { Count, Swap } from '../motion';
import { AccountsTabs } from '../components/PageTabs';
import { InvestmentDoneCard, InvestmentNotes, InvestmentSectorCard, InvestmentVsCard, type Breakdown } from '../components/investment/InvestmentVisuals';
import { PerformanceCard } from '../components/investment/PerformanceCard';

/**
 * Investments, revamp Wave 3 (2026-11-20, mockup W3-Investments).
 *
 * Hero: what the holdings are worth now and how far that is from what was put in, from the SERVER's `totals` on
 * `GET /investments/holdings` (`src/services/investment/summary.py`; the page sums nothing). The pill says how old the
 * prices are: `current_value` is as old as the last price refresh, never a live quote. Then the lesson slot (Understand
 * interest: one grows for you, one against you), then one row per holding (stacked at every width, so nothing scrolls
 * sideways at 390), then where the value sits. Add a holding is the one primary; Refresh prices is a quiet tool. A row
 * opens the holding (edit, sell, delete live in its panel, unchanged). Under them (2026-11-21) the pictures: put in
 * and worth now, how each one has done, and by sector (`InvestmentVisuals`, from the server's `breakdown`).
 *
 * Ported from finpal-premium f42f57a: web-ui/src/pages/Investments.tsx (English; no investmentPal, no small-win line).
 */
interface Portfolio {
  id: number;
  name: string;
  description: string;
  account_id?: number;
  created_at: string;
  updated_at: string;
}

interface Holding {
  id: number;
  portfolio_id: number;
  symbol: string;
  name: string;
  shares: number;
  purchase_price: number;
  current_price: number;
  cost_basis: number;
  current_value: number;
  gain_loss: number;
  gain_loss_percentage: number;
  purchase_date: string;
  notes: string;
  sector: string;
  industry: string;
  last_update: string;
  /** The price feed's currency for this holding (2026-11-21); null = not known yet, read as the reader's. */
  currency_code?: string | null;
}

interface HoldingTotalsPayload {
  worth_now: number;
  put_in: number;
  gain: number;
  gain_percent: number | null;
  count: number;
}

// Palette tokens only, and never the rust one (rust means debt or over plan, brief rule 3).
const SEGMENT_TOKENS = CATEGORY_COLORS; // one hue per holding, none green or red (Harun 2026-11-21)

export const Investments: React.FC = () => {
  // The older data-boundary card never stacks with the guide: it waits until the guide is dismissed.
  const guideOpen = useGuideStore((s) => isGuideOpen(s, 'investments'));
  // The page names its own surface; the server owns which acts an `investments` mutation can move.
  useSurfaceCoins('investments');
  const { showToast } = useToast();
  const currency = useAuthStore((s) => s.user?.default_currency_code) || 'USD';
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [totals, setTotals] = useState<HoldingTotalsPayload | null>(null);
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedHolding, setSelectedHolding] = useState<Holding | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setIsLoading(true);
      const [portfoliosResponse, holdingsResponse] = await Promise.all([
        investmentService.getPortfolios(),
        investmentService.getHoldings(),
      ]);
      setPortfolios(portfoliosResponse.portfolios || []);
      setHoldings(holdingsResponse.holdings || []);
      setTotals(holdingsResponse.totals ?? null);
      setBreakdown(holdingsResponse.breakdown ?? null);
    } catch (error: any) {
      console.error('Failed to load investment data:', error);
      showToast('We couldn\'t load investment data. Try again in a moment.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // A holding needs a portfolio; the first add creates the default one, as before.
  const ensurePortfolioExists = async () => {
    if (portfolios.length === 0) {
      try {
        const createResponse = await investmentService.createPortfolio({
          name: 'My Portfolio',
          description: 'Default investment portfolio',
        });
        if (createResponse.success) {
          setPortfolios([createResponse.portfolio]);
          return true;
        }
      } catch (err) {
        console.error('Failed to create default portfolio:', err);
        showToast('We couldn\'t create that portfolio. Try again in a moment.', 'error');
        return false;
      }
    }
    return true;
  };

  const handleOpenAddModal = async () => {
    if (await ensurePortfolioExists()) setShowAddModal(true);
  };

  const refreshPrices = async () => {
    try {
      setIsRefreshing(true);
      const response = await investmentService.getHoldings();
      setHoldings(response.holdings || []);
      setTotals(response.totals ?? null);
      setBreakdown(response.breakdown ?? null);
      showToast('Prices updated.', 'success');
    } catch (error: any) {
      console.error('Failed to refresh prices:', error);
      showToast('We couldn\'t refresh prices. Try again in a moment.', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading investment data...'} />
      </div>
    );
  }

  const money = (n: number, signed = false) => formatMoney(n, { currency, signed });
  // A row is in the holding's own currency (a US stock in dollars); the hero, the pictures and net worth are the
  // server's totals restated in the reader's currency (2026-11-21).
  const todayOf = (id: number) => breakdown?.by_holding.find((r) => r.id === id)?.today_change ?? null;
  const own = (h: Holding, n: number, signed = false) => formatMoney(n, { currency: h.currency_code || currency, signed });
  const split = valueSplit(holdings);
  const pricesUpdatedAt = lastPriceUpdate(holdings);
  const unreadable = holdings
    .filter((h) => ![h.current_value, h.cost_basis, h.gain_loss].every((v) => typeof v === 'number' && Number.isFinite(v)))
    .map((h) => h.symbol);

  const heroLine = (() => {
    if (!totals || totals.count === 0) return 'Add a holding to see what it is worth.';
    if (totals.gain_percent === null) return 'No cost recorded to measure against.';
    const amount = money(Math.abs(totals.gain));
    const percent = signedWholePercent(totals.gain_percent);
    return totals.gain >= 0 ? `Up ${amount} (${percent}) on what you paid.` : `Down ${amount} (${percent}) on what you paid.`;
  })();

  return (
    <>
      <div className="fp-page">
        <div className="page-container">
          <PageHero
            data-testid="investments-hero"
            ridge="investments"
            title={'Investments'}
            pill={pricesUpdatedAt
              ? `Prices from ${formatDate(pricesUpdatedAt, { day: 'numeric', month: 'short' })}`
              : undefined}
            answer={<Swap key={totals ? `${totals.worth_now}-${totals.gain}` : 'none'}>
              <div className="fp-hero-big">
                <span className="fp-hero-big__figure">{totals ? money(totals.worth_now) : '—'}</span>
                <span className="fp-hero-big__label">
                  {((totals?.count ?? holdings.length) === 1 ? `in ${totals?.count ?? holdings.length} holding` : `in ${totals?.count ?? holdings.length} holdings`)}
                </span>
              </div>
              <p className="fp-hero-line">{heroLine} {'Prices move every day; what matters is the years.'}</p>
            </Swap>}
            foot={totals && totals.count > 0 ? (
              <dl className="fp-goals-totals" data-testid="investments-totals">
                <div><dt>{'Put in'}</dt><dd><Count value={totals.put_in} format={(n: number) => money(n)} /></dd></div>
                <div><dt>{'Gain since added'}</dt><dd>{money(totals.gain, true)}</dd></div>
                {breakdown?.today && (
                  <div data-testid="investments-today"><dt>{'Last market day'}</dt>
                    <dd>{money(breakdown.today.change, true)}{breakdown.today.percent !== null ? <small className="fp-hero-small"> {breakdown.today.percent >= 0 ? '+' : '−'}{Math.abs(breakdown.today.percent).toFixed(2)}%</small> : null}</dd></div>
                )}
                {breakdown?.a_year != null && (
                  <div><dt>{'A year, on average'}</dt><dd>{breakdown.a_year >= 0 ? '+' : '−'}{Math.abs(breakdown.a_year).toFixed(1)}%</dd></div>
                )}
              </dl>
            ) : undefined}
            action={<button type="button" className="fp-hero-btn mk-press" onClick={handleOpenAddModal}>
              <Plus size={18} aria-hidden="true" /> {'Add a holding'}
            </button>}
          />
          <AccountsTabs />
          <PageToolbar guide="investments" scope={<span>{'What you put in, what it is worth now, and the gap between them.'}</span>}>
            <button type="button" className="fp-tool-btn mk-press" onClick={refreshPrices} disabled={isRefreshing}
              aria-busy={isRefreshing || undefined}>
              <RefreshCw size={16} aria-hidden="true" />
              {isRefreshing ? 'Refreshing...' : 'Refresh prices'}
            </button>
          </PageToolbar>
          {!guideOpen && <FirstVisitCard page="investments" />}
          {/* No lesson slot yet: core's learn screens gain `investments` with Learn C (catch-up Task 9). */}

          {/* Over time beside what is worth knowing, then the holdings beside where the value sits; the wide
              put-in-vs-now bars close the page. No card stands alone on a row it does not fill (Harun 2026-11-21). */}
          {holdings.length > 0 && (
            <div className={breakdown ? 'fp-inv-top' : undefined}>
              <PerformanceCard format={money} />
              {breakdown && <InvestmentNotes breakdown={breakdown} />}
            </div>
          )}

          {holdings.length > 0 ? (
            <div className="fp-invest-grid">
              <Surface title={'Holdings'} titleId="holdings-title"
                meta={'value now, and since you added it'} data-testid="holdings-list">
                <ul className="fp-list">
                  {holdings.map((h, i) => (
                    <ListRow
                      key={h.id}
                      index={i}
                      icon={<LineChart size={18} />}
                      title={<Data>{h.name || h.symbol}</Data>}
                      subtitle={<><span translate="no">{h.symbol}</span>{' · '}
                        {`${Number(h.shares).toLocaleString(undefined, { maximumFractionDigits: 4 })} shares at ${own(h, h.current_price)}`}</>}
                      meta={<>
                        <span className={h.gain_loss >= 0 ? 'fp-gain is-up' : 'fp-gain'}>
                          {own(h, h.gain_loss, true)}
                        </span>
                        {todayOf(h.id) != null && (
                          <span className={(todayOf(h.id) as number) >= 0 ? 'fp-inv-today is-up' : 'fp-inv-today is-down'}>
                            {`${money(todayOf(h.id) as number, true)} last market day`}
                          </span>
                        )}
                      </>}
                      amount={own(h, h.current_value)}
                      onOpen={() => setSelectedHolding(h)}
                      openLabel={`Open ${h.name || h.symbol}`}
                      data-testid={`holding-${h.symbol}`}
                    />
                  ))}
                </ul>
                {pricesUpdatedAt && (
                  <p className="fp-surface__foot">
                    {`Prices last updated ${formatDate(pricesUpdatedAt, {
                      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                    })}. Not a live quote.`}
                  </p>
                )}
              </Surface>

              <div className="fp-inv-side">
                {split.length > 1 && (
                  <Surface title={'Where the value sits'} titleId="value-split-title" data-testid="value-split">
                    <div className="fp-split-bar" aria-hidden="true">
                      {split.map((seg, i) => (
                        <span key={seg.symbol} style={{ flexGrow: seg.share, background: SEGMENT_TOKENS[i % SEGMENT_TOKENS.length] }} />
                      ))}
                    </div>
                    <ul className="fp-split-legend">
                      {split.map((seg, i) => (
                        <li key={seg.symbol} translate="no">
                          <span className="fp-split-dot" style={{ background: SEGMENT_TOKENS[i % SEGMENT_TOKENS.length] }} aria-hidden="true" />
                          {seg.symbol} <b>{wholePercent(seg.share)}</b>
                        </li>
                      ))}
                    </ul>
                    {split.length === 2 && <p className="fp-surface__lead">{'Two holdings move together more than many would.'}</p>}
                  </Surface>
                )}
                {breakdown && <InvestmentSectorCard breakdown={breakdown} money={money} />}
                {breakdown && <InvestmentDoneCard breakdown={breakdown} />}
              </div>
            </div>
          ) : (
            <Surface>
              <div className="fp-empty">
                <LineChart size={28} aria-hidden="true" />
                <p>{'No holdings yet. Add one to start tracking your investments.'}</p>
                <button type="button" className="fp-text-btn" onClick={handleOpenAddModal}>{'Add a holding'}</button>
              </div>
            </Surface>
          )}
          {holdings.length > 0 && breakdown && <div className="fp-inv-wide"><InvestmentVsCard breakdown={breakdown} money={money} /></div>}
          {unreadable.length > 0 && (
            <p className="fp-height-rule">
              {(unreadable.length === 1 ? `Not counted above: ${unreadable.join(', ')} — the server did not send figures for it.` : `Not counted above: ${unreadable.join(', ')} — the server did not send figures for them.`)}
            </p>
          )}
        </div>
      </div>

      <AddHoldingModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={loadData}
        portfolios={portfolios}
      />

      {selectedHolding && (
        <StockDetailModal
          holding={selectedHolding}
          onClose={() => setSelectedHolding(null)}
          onUpdate={loadData}
        />
      )}
    </>
  );
};

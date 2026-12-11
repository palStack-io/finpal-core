import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHero } from '../../../components/PageHero';
import { ScopeTag } from '../../../components/ScopeTag';
import { Surface } from '../../../components/common/Surface';
import { formatMoney } from '../../../styles/money';
import { categoryColor } from '../../../utils/categoryColors';
import { pointspalService, type CardPageData } from '../service';
import { categoryLabel, multiplierLabel, pointsLabel } from '../categoryLabels';
import { CardEditModal } from './MyCards';

const PERIOD_WORD: Record<string, string> = { monthly: 'this month', quarterly: 'this quarter', annual: 'this year' };
const WAY: Record<string, string> = { valuation: 'Travel and partners', cash: 'Cash or statement credit' };
const WAY_HOW: Record<string, string> = {
  partner: 'Move the points to this partner, then book with them',
  valuation: 'The published value when used for travel',
  cash: 'Easiest, usually the lowest value',
};
const formatDate = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  (Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, opts));

/**
 * One card's page (2026-11-22 redesign): what it is for, its caps over their OWN period, ways to use its points
 * ranked by value, whether its fee pays for itself, and its recent purchases with the card that would have earned
 * more. The card's management (edit, check rates, share, remove) sits in one row at the end, never as a tab.
 * Every figure is the server's (`GET /pointspal/cards/<id>/page`), values in the reader's currency, the fee in dollars.
 */
const CardPage: React.FC = () => {
  const { id } = useParams();
  const cardId = Number(id);
  const navigate = useNavigate();
  const [data, setData] = useState<CardPageData | null>(null);
  const [error, setError] = useState<'missing' | 'failed' | null>(null);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    pointspalService.getCardPage(cardId).then(setData).catch((e) => {
      setError((e as { response?: { status?: number } })?.response?.status === 404 ? 'missing' : 'failed');
    });
  }, [cardId]);
  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <div className="fp-page"><div className="page-container">
        <p role="alert" className="fp-pp-note">{error === 'missing' ? 'That card is not in your list.' : 'pointsPal could not load just now. Try again in a moment.'}</p>
        <Link className="fp-pp-link" to="/pointspal/cards">{'All cards'}</Link>
      </div></div>
    );
  }
  if (!data) return <div className="fp-page"><div className="page-container"><p className="fp-pp-note">{'Loading…'}</p></div></div>;

  const money = (n: number) => formatMoney(n, { currency: data.value_currency });
  const usd = (n: number) => formatMoney(n, { currency: 'USD' });
  const bestFor = data.best_for.slice(0, 3).map(categoryLabel);
  const topRate = data.earn[0]?.multiplier;

  const remove = async () => {
    if (!window.confirm('Remove this card from your wallet?')) return;
    await pointspalService.deleteCard(cardId);
    navigate('/pointspal/cards');
  };
  const check = async () => {
    await pointspalService.verifyCard(cardId);
    setNote('Thanks: the rates are marked as checked.');
    load();
  };
  const share = async () => {
    try {
      const url = await pointspalService.generatePrUrl(cardId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setNote('We couldn\'t open the community contribution. Try again in a moment.');
    }
  };

  return (
    <div className="fp-page fp-pp">
      <div className="page-container">
        <PageHero area="points"
          title={data.name}
          titleId="pp-card-title"
          pill={data.rates_status === 'checked'
            ? (data.checked_at ? `Rates checked ${formatDate(new Date(data.checked_at), { month: 'short', year: 'numeric' })}` : 'Rates from the card data')
            : 'Check its rates: the issuer changed this card'}
          answer={(
            <div className="fp-pp-hero" data-testid="pp-card-hero">
              <span className="fp-pp-backrow"><Link to="/pointspal/cards" className="fp-pp-back">{'All cards'}</Link><ScopeTag scope="yours" /></span>
              <p className="fp-pp-hero__big">{pointsLabel(data.points)}
                <span> · {data.best_value > data.cash_value + 0.005
                  ? `${money(data.cash_value)} as cash, up to ${money(data.best_value)} at their best`
                  : `${money(data.cash_value)} as cash`}</span></p>
              <p className="fp-pp-hero__line">
                {bestFor.length > 0 ? `Use it for ${bestFor.join(', ')} (up to ${multiplierLabel(topRate)}).` : 'This card earns the same everywhere.'}
                {data.use_other && <> {`For everything else, ${data.use_other.card_name} earns ${multiplierLabel(data.use_other.multiplier)}.`}</>}
              </p>
            </div>
          )}
        />

        <div className="fp-pp-two">
          <Surface title={'What it earns, and its caps'} titleId="pp-earn" data-testid="pp-earn">
            {!data.rates_known && <p className="fp-pp-note">{'This card\'s rates are not in the data yet: edit it to add them.'}</p>}
            <ul className="fp-pp-earn">
              {data.earn.map((e, i) => (
                <li key={e.category}>
                  <div className="fp-pp-earn__row">
                    <span>{categoryLabel(e.category)} · {multiplierLabel(e.multiplier)}</span>
                    <b>{e.cap
                      ? `${money(e.cap.spent)} of ${money(e.cap.cap_amount)} ${PERIOD_WORD[e.cap.cap_period] ?? 'this year'}`
                      : 'No cap'}</b>
                  </div>
                  {e.cap && (
                    <span className="fp-pp-cap" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, e.cap.pct)}%`, background: e.cap.status === 'ok' ? categoryColor(i) : 'var(--amount-expense)' }} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Surface>

          <Surface title={'Ways to use these points'} titleId="pp-ways" data-testid="pp-ways">
            <ol className="fp-pp-ways">
              {data.ways.map((w, i) => (
                <li key={`${w.kind}-${w.name ?? i}`}>
                  <span><b>{w.kind === 'partner' ? w.name : WAY[w.kind]}</b>
                    <small>{WAY_HOW[w.kind]}</small></span>
                  <span className="fp-pp-ways__fig"><b>{money(w.value)}</b><small>{`${w.cpp.toFixed(2)}¢ a point`}</small></span>
                </li>
              ))}
            </ol>
          </Surface>
        </div>

        {data.fee && (
          <Surface title={'Is the fee worth it?'} titleId="pp-fee" data-testid="pp-fee">
            <p className="fp-pp-body">
              {data.fee.annual_fee_usd === 0
                ? `No annual fee. It earned about ${money(data.fee.earned_12m)} as cash in the last 12 months.`
                : `The fee is ${usd(data.fee.annual_fee_usd)} a year. In the last 12 months it earned about ${money(data.fee.earned_12m)} as cash, or up to ${money(data.fee.earned_12m_best)} at its best.`}
            </p>
          </Surface>
        )}

        <Surface title={'Recent purchases on this card'} titleId="pp-recent" data-testid="pp-recent">
          {!data.linked && <p className="fp-pp-body">{'Link this card\'s account and its purchases show here, with any that another card would have earned more on.'}</p>}
          {data.linked && data.recent && data.recent.length === 0 && <p className="fp-pp-body">{'No purchases on this card in the last 60 days.'}</p>}
          {data.recent && data.recent.length > 0 && (
            <ul className="fp-pp-list">
              {data.recent.map((r) => (
                <li key={r.id}>
                  <span>{r.description} <small>· {categoryLabel(r.category)} · {formatDate(new Date(r.date), { month: 'short', day: 'numeric' })}</small></span>
                  <span className="fp-pp-recent__right">
                    {r.better
                      ? <b className="is-out">{`${multiplierLabel(r.multiplier)} here · ${r.better.card_name} earns ${multiplierLabel(r.better.multiplier)}`}</b>
                      : <b className="is-in">{multiplierLabel(r.multiplier)}</b>}
                    {r.est_points != null && <small>{`about ${r.est_points.toLocaleString()} points`}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.recent && data.recent.length > 0 && data.recent_points_est != null && (
            <>
              <p className="fp-pp-body" data-testid="pp-recent-total"><b>{`About ${data.recent_points_est.toLocaleString()} points from these purchases.`}</b></p>
              <p className="fp-pp-note" data-testid="pp-recent-estimate">{'These points are an estimate: each purchase times this card\'s rate for its category, from the rates you entered for this card. Caps, bonuses and returns are not counted. Your card statement is the record.'}</p>
            </>
          )}
        </Surface>

        <section className="fp-pp-manage" aria-labelledby="pp-manage">
          <h2 id="pp-manage">{'This card'}</h2>
          {note && <p className="fp-pp-note" role="status">{note}</p>}
          <button type="button" className="fp-pp-btn" onClick={() => setEditing(true)}>{'Edit details'}</button>
          <button type="button" className="fp-pp-btn" onClick={check}>{'I checked its rates'}</button>
          <button type="button" className="fp-pp-btn" onClick={share}>{'Share rates with the community'}</button>
          <button type="button" className="fp-pp-btn is-danger" onClick={remove}>{'Remove card'}</button>
        </section>
      </div>
      {editing && <CardEditModal card={data.card} onSave={() => { setEditing(false); load(); }} onCancel={() => setEditing(false)} />}
    </div>
  );
};

export default CardPage;

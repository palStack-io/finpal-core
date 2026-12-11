import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHero } from '../../../components/PageHero';
import { PageToolbar } from '../../../components/PageToolbar';
import { Surface } from '../../../components/common/Surface';
import { formatMoney } from '../../../styles/money';
import { useSurfaceCoins } from '../../../contexts/CoinAwardContext';
import { pointspalService, type PointsHome, type RecommendationResult } from '../service';
import { BEST_MOVE, categoryLabel, multiplierLabel, pointsLabel } from '../categoryLabels';
import { AllCards } from './AllCards';

const QUICK = ['dining', 'groceries', 'travel', 'gas'];
const CARD_TINTS = ['#0f766e', '#334155', '#3730a3', '#9a3412', '#1e3a8a', '#6b21a8'];

/**
 * pointsPal home (2026-11-22 redesign, spec docs/superpowers/specs/2026-11-22-pointspal-redesign-design.md): the
 * module's goal in order. Hero: what the points are worth and what was missed, with "Which card for…" answered in
 * place. Then 1 Use now, 2 What you missed, 3 Use your points; the interest warning only when a card carries
 * interest; the cards. Every figure is the server's (`GET /pointspal/home`), in the reader's currency.
 */
const Home: React.FC = () => {
  useSurfaceCoins('pointspal');
  const [data, setData] = useState<PointsHome | null>(null);
  const [error, setError] = useState(false);
  const [category, setCategory] = useState('dining');
  const [answer, setAnswer] = useState<RecommendationResult | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    pointspalService.getHome().then((d) => { if (live) setData(d); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!data?.has_cards) return undefined;
    let live = true;
    setAnswer(undefined);
    pointspalService.getRecommendation(category, 100).then((r) => { if (live) setAnswer(r); }).catch(() => { if (live) setAnswer(null); });
    return () => { live = false; };
  }, [category, data?.has_cards]);

  if (error) return <div className="fp-page"><div className="page-container"><p role="alert" className="fp-pp-note">{'pointsPal could not load just now. Try again in a moment.'}</p></div></div>;
  if (!data) return <div className="fp-page"><div className="page-container"><p className="fp-pp-note">{'Loading…'}</p></div></div>;
  if (!data.has_cards) return <AllCards />;

  const money = (n: number) => formatMoney(n, { currency: data.value_currency });
  const hero = data.hero!;
  const month = new Date().toLocaleString(undefined, { month: 'long' });

  const quick = (
    <form className="fp-pp-quick" aria-label={'Which card should I use'} onSubmit={(e) => e.preventDefault()}>
      <span className="fp-pp-quick__label" id="pp-quick-label">{'Which card for…'}</span>
      <div className="fp-pp-quick__chips" role="group" aria-labelledby="pp-quick-label">
        {QUICK.map((c) => (
          <button key={c} type="button" className={c === category ? 'fp-pp-chip is-on' : 'fp-pp-chip'}
            aria-pressed={c === category} onClick={() => setCategory(c)}>{categoryLabel(c)}</button>
        ))}
      </div>
      <div className="fp-pp-quick__answer" aria-live="polite" data-testid="pp-quick-answer">
        {answer === undefined && <span>{'Loading…'}</span>}
        {answer === null && <span>{`None of your cards pays extra on ${categoryLabel(category)}. Use the one with the best everyday rate.`}</span>}
        {answer && (
          <>
            <b>{`${answer.winner.card_name}, ${multiplierLabel(answer.winner.effective_rate)}`}</b>
            {answer.winner.cap_note && <span>{answer.winner.cap_note}</span>}
          </>
        )}
      </div>
    </form>
  );

  return (
    <div className="fp-page fp-pp">
      <div className="page-container">
        <PageHero area="points"
          title={'pointsPal'}
          titleId="pp-home-title"
          pill={`${month} so far`}
          answer={(
            <div className="fp-pp-hero" data-testid="pp-hero">
              <p className="fp-pp-hero__big">{money(hero.value)} <span>{(data.cards?.length ?? 0) === 1 ? 'as cash, across 1 card' : `as cash, across ${data.cards?.length ?? 0} cards`}</span></p>
              <p className="fp-pp-hero__line">
                {/* "Worth up to" only when using them well is worth more than cash; equal figures say nothing. */}
                {hero.partner_value > hero.value + 0.005 && `Worth up to ${money(hero.partner_value)} used at their best.`}
                {hero.missed_month > 0 && <> {(hero.missed_month === 1 ? `You missed ${hero.missed_month} point this month on the wrong card.` : `You missed ${hero.missed_month} points this month on the wrong card.`)}</>}
              </p>
              <dl className="fp-pp-hero__figs">
                <div><dt>{'Earned this month'}</dt><dd>{pointsLabel(hero.earned_month)}</dd></div>
                <div><dt>{'Caps close to full'}</dt><dd>{hero.caps_near_full}</dd></div>
                <div><dt>{'Expiring soon'}</dt><dd>{'None known'}</dd></div>
              </dl>
            </div>
          )}
          action={quick}
        />
        <PageToolbar guide="pointspal" scope={<span>{'Your cards and points, this month'}</span>} />

        <div className="fp-pp-three">
          <Surface title={'1. Use now'} titleId="pp-use" data-testid="pp-use-now">
            <ul className="fp-pp-list">
              {(data.use_now ?? []).map((u) => (
                <li key={u.category}>
                  <span>{categoryLabel(u.category)}</span>
                  {u.card_id ? <Link to={`/pointspal/cards/${u.card_id}`}>{u.card_name} · {multiplierLabel(u.multiplier)}</Link>
                    : <b>{u.card_name} · {multiplierLabel(u.multiplier)}</b>}
                </li>
              ))}
            </ul>
            <p className="fp-pp-note">
              {(data.caps_near_full ?? []).length === 0 ? 'No cap is close to full.'
                : `${data.caps_near_full![0].card_name}'s ${categoryLabel(data.caps_near_full![0].category)} cap is close to full. Switch cards for ${categoryLabel(data.caps_near_full![0].category)} soon.`}
            </p>
          </Surface>

          <Surface title={'2. What you missed'} titleId="pp-missed" data-testid="pp-missed">
            {data.missed ? (
              <>
                <p className="fp-pp-big is-out">{pointsLabel(data.missed.points)}</p>
                <p className="fp-pp-body">
                  {data.missed.better_card_name
                    ? `${categoryLabel(data.missed.category)} went on ${data.missed.card_name}. ${data.missed.better_card_name} pays ${multiplierLabel(data.missed.better_multiplier)} there.`
                    : `${categoryLabel(data.missed.category)} on ${data.missed.card_name} passed its cap and earned the lower rate.`}
                </p>
                <p className="fp-pp-note">{`About ${money(data.missed.value)} as cash. Small, but it adds up over a year.`}</p>
              </>
            ) : <p className="fp-pp-body">{'Nothing missed this month: every purchase went on its best card.'}</p>}
          </Surface>

          <Surface title={'3. Use your points'} titleId="pp-points" data-testid="pp-use-points">
            <div className="fp-pp-bars">
              <div><span>{'As cash'}</span><b>{money(data.use_points!.cash)}</b>
                <i className="is-cash" style={{ width: `${data.use_points!.best > 0 ? (data.use_points!.cash / data.use_points!.best) * 100 : 0}%` }} aria-hidden="true" /></div>
              <div><span>{'At their best'}</span><b>{money(data.use_points!.best)}</b>
                <i className="is-best" style={{ width: '100%' }} aria-hidden="true" /></div>
            </div>
            {!data.use_points!.best_move && <p className="fp-pp-body">{'Your points are worth the same however you use them.'}</p>}
            {data.use_points!.best_move && (
              <p className="fp-pp-body">
                {BEST_MOVE[data.use_points!.best_move.kind](data.use_points!.best_move.card_name,
                  data.use_points!.best_move.points.toLocaleString(), money(data.use_points!.best_move.gain))}
              </p>
            )}
            {data.use_points!.best_move && (
              <Link className="fp-pp-link" to={`/pointspal/cards/${data.use_points!.best_move.card_id}`}>{'Ways to use them'}</Link>
            )}
          </Surface>
        </div>

        {data.interest && (
          <section className="fp-pp-warn" aria-labelledby="pp-interest" data-testid="pp-interest">
            <h2 id="pp-interest">{'A card is carrying interest: that costs more than points earn'}</h2>
            <p>{`${data.interest.account} is charging about ${formatMoney(data.interest.monthly_interest, { currency: data.interest.currency })} a month at ${data.interest.apr}%. Points rarely cover that. Paying it off first is the better win; the points will still be there.`}</p>
            <Link className="fp-pp-link" to="/goals">{'Plan it in Goals'}</Link>
          </section>
        )}

        <Surface title={'Your cards'} titleId="pp-cards"
          meta={<Link className="fp-pp-link" to="/pointspal/cards">{'All cards'}</Link>}>
          <div className="fp-pp-tiles">
            {(data.cards ?? []).map((c, i) => (
              <Link key={c.id} to={`/pointspal/cards/${c.id}`} className="fp-pp-tile" data-testid={`pp-tile-${c.id}`}
                style={{ background: CARD_TINTS[i % CARD_TINTS.length] }}>
                <b>{c.card_name}</b>
                <span>{pointsLabel(c.points)} · {money(c.cash_value ?? 0)}</span>
              </Link>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
};

export default Home;

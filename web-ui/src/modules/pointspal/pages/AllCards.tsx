import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { PageHero } from '../../../components/PageHero';
import { ScopeTag } from '../../../components/ScopeTag';
import { formatMoney } from '../../../styles/money';
import { pointspalService, type WalletCard } from '../service';
import { CardEditModal } from './MyCards';
import { pointsLabel } from '../categoryLabels';

const CARD_TINTS = ['#0f766e', '#334155', '#3730a3', '#9a3412', '#1e3a8a', '#6b21a8'];

/**
 * All cards (2026-11-22 redesign): the list, and the only place to add a card. The pointsPal home opens this page
 * until the first card exists, so the empty state says the first step in one sentence and one button.
 */
export const AllCards: React.FC = () => {
  const [cards, setCards] = useState<WalletCard[] | null>(null);
  const [error, setError] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    pointspalService.getCards().then(setCards).catch(() => setError(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const currency = cards?.[0]?.value_currency ?? 'USD';
  const money = (n: number) => formatMoney(n, { currency });
  const totalPoints = (cards ?? []).reduce((s, c) => s + (c.points || 0), 0);

  return (
    <div className="fp-page fp-pp">
      <div className="page-container">
        <PageHero area="points"
          title={'All cards'}
          titleId="pp-all-title"
          pill={<ScopeTag scope="yours" />}
          answer={cards && cards.length > 0
            ? <p className="fp-pp-hero__line">{(cards.length === 1 ? `${cards.length} card, ${totalPoints.toLocaleString()} points. Open a card to see what it is for and how to use its points.` : `${cards.length} cards, ${totalPoints.toLocaleString()} points. Open a card to see what it is for and how to use its points.`)}</p>
            : <p className="fp-pp-hero__line">{'Add your first card and pointsPal works out which card to use for what, and what your points are worth.'}</p>}
          action={(
            <button type="button" className="fp-hero-btn mk-press" onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden="true" /> {'Add a card'}
            </button>
          )}
        />
        {error && <p role="alert" className="fp-pp-note">{'pointsPal could not load just now. Try again in a moment.'}</p>}
        {cards === null && !error && <p className="fp-pp-note">{'Loading…'}</p>}
        {cards && cards.length > 0 && (
          <ul className="fp-pp-rows" data-testid="pp-all-cards">
            {cards.map((c, i) => (
              <li key={c.id}>
                <Link to={`/pointspal/cards/${c.id}`} className="fp-pp-row">
                  <span className="fp-pp-row__face" aria-hidden="true" style={{ background: CARD_TINTS[i % CARD_TINTS.length] }} />
                  <span className="fp-pp-row__text">
                    <b>{c.card_name}</b>
                    <span>
                      {c.program}
                      {' · '}
                      {c.stale_status === 'ok' ? 'rates checked' : <span className="fp-pp-warnword">{'Check its rates: the issuer changed this card'}</span>}
                    </span>
                  </span>
                  <span className="fp-pp-row__fig">
                    <b>{pointsLabel(c.points)}</b>
                    <span>{money(c.cash_value ?? c.est_value ?? c.est_value_usd)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {adding && <CardEditModal card={null} onSave={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />}
    </div>
  );
};

export default AllCards;

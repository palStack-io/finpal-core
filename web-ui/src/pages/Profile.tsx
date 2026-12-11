import React from 'react';
import { Data } from '../components/common/Data';
import { Link } from 'react-router-dom';
import { GearIcon } from '../components/GearIcon';
import { BadgeIcon } from '../components/BadgeIcon';
import { BasecampScene } from '../components/BasecampScene';
import { CARRIED_SLUGS, WORN_SLUGS, gearLabel } from '../utils/gear';
import { useAuthStore } from '../store/authStore';
import { useBadges, useCoinAwards, useEverest } from '../contexts/CoinAwardContext';
import { PageHero } from '../components/PageHero';
import { Surface } from '../components/common/Surface';

/**
 * Basecamp, revamp Wave 3 (2026-11-20, mockup W3-Basecamp). Kit is the SHOP; this is the MANTELPIECE: what you own and
 * what you have kept up, never a locked grid of what you do not.
 *
 * Hero: your altitude on Everest, the shared climb, which comes ONLY from what you have done (acts and lessons), never
 * from money (Harun 2026-11-20, one definition everywhere). It is printed exactly once, here (`basecamp-altitude`); the
 * scene below marks the same place on the South Col route without repeating the figure.
 */
const KIT_PIECES = 21;

export const Profile: React.FC = () => {
  const { user } = useAuthStore();
  const { ownedGear } = useCoinAwards();
  const badges = useBadges();
  const everest = useEverest();

  // Cheapest first: the first pieces bought sit nearest the tent.
  const owned = [...ownedGear].sort((a, b) => a.price - b.price);
  const camp = owned.filter((g) => (CARRIED_SLUGS as readonly string[]).includes(g.slug));
  const rack = owned.filter((g) => (WORN_SLUGS as readonly string[]).includes(g.slug));
  const left = KIT_PIECES - owned.length;

  return (
    <div className="fp-page">
      <div className="page-container">
        <PageHero
          data-testid="basecamp-hero"
          ridge="basecamp"
          title={'Basecamp'}
          pill={user?.name ? <Data>{user.name}</Data> : 'Everest'}
          answer={everest && everest.summit_m > 0 ? (
            <>
              <p className="fp-hero-big" data-testid="basecamp-altitude" style={{ margin: 0 }}>
                <span className="fp-hero-big__figure">{everest.altitude_m.toLocaleString()} m</span>
                <span className="fp-hero-big__label">
                  {`of ${everest.summit_m.toLocaleString()} m on Everest, climbed from what you have done`}
                </span>
              </p>
              <p className="fp-hero-line">{'Every honest step with your money carries you higher. Money itself never moves you; what you do does.'}</p>
            </>
          ) : (
            <p className="fp-hero-line">{'Every honest step with your money carries you higher. Money itself never moves you; what you do does.'}</p>
          )}
          action={<Link to="/settings?tab=profile" data-testid="edit-name-emoji" className="fp-hero-btn mk-press">
            {'Edit name and picture'}
          </Link>}
        />

        <section data-testid="basecamp" className="basecamp">
          {everest && (
            <Surface pad={false} className="fp-basecamp__scene">
              <BasecampScene altitude_m={everest.altitude_m} summit_m={everest.summit_m} at_summit={everest.at_summit} />
            </Surface>
          )}
          <div className="basecamp__cards fp-basecamp__grid">
            <Surface title={'Your kit'} titleId="basecamp-kit-title" meta={'quietly earned'}>
              {camp.length > 0 && (
                <div className="basecamp__camp" role="group" aria-label={'At camp'}>
                  {camp.map((g) => (
                    <div key={g.slug} data-testid={`camp-${g.slug}`} className="basecamp__object">
                      <GearIcon slug={g.slug} size={44} />
                      <span className="fp-hint">{gearLabel(g.slug)}</span>
                    </div>
                  ))}
                </div>
              )}
              {rack.length > 0 && (
                <div className="basecamp__rack" role="group" aria-label={'Gear rack'}>
                  {rack.map((g) => (
                    <div key={g.slug} data-testid={`rack-${g.slug}`} className="basecamp__object">
                      <GearIcon slug={g.slug} size={44} />
                      <span className="fp-hint">{gearLabel(g.slug)}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="fp-surface__foot">
                <span>{`${owned.length} of 21`}</span>{' · '}
                {owned.length === 0
                  ? 'Nothing at camp yet. Coins come from recording details about your own money, and kit is what you spend them on.'
                  : left === 0 ? 'Every piece is yours.' : `${left} more in the shop. `}{' '}
                <Link to="/kit" className="fp-inline-link">{'Go and look'}</Link>
              </p>
            </Surface>
            {badges.length > 0 && (
              <Surface title={'What you have kept up'} titleId="basecamp-badges-title" className="fp-basecamp__wide">
                <ul data-testid="basecamp-pennants" className="basecamp__pennants" aria-label={'What you have kept up'}>
                  {badges.map((b) => (
                    <li key={b.slug} data-testid={`pennant-${b.slug}`} className="basecamp__pennant">
                      <BadgeIcon slug={b.slug} size={34} title={b.title} />
                      <span>{b.title}</span>
                      {b.earned_at && (
                        <span className="fp-hint">{`Kept since ${new Date(b.earned_at).toLocaleDateString()}`}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Surface>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default Profile;

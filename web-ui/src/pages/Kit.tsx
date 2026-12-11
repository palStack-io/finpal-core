import { ServerCopy } from '../components/common/Data';
import React, { useEffect, useState } from 'react';

import { GearIcon } from '../components/GearIcon';
import { BadgeIcon } from '../components/BadgeIcon';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Surface } from '../components/common/Surface';
import { coinService, type CoinWallet } from '../services/coinService';
import { Pop } from '../motion';
import { gearLabel } from '../utils/gear';

/**
 * Your kit — where coins go.
 *
 * *** THE GEAR IS DRAWN AT 46px, AND THE APP HAS ALWAYS RENDERED IT AT 14. ***
 * All twenty-one pieces have existed as real line art since 2026-09-11
 * (`public/gear/*.svg`), and every surface showed them in a row of five at a
 * size where a boot and a compass are indistinguishable. Nothing needed drawing
 * for this page; the art needed room.
 *
 * *** THE SAVINGS BAR IS THE ONLY PROGRESS BAR finPal MAY DRAW. *** Design
 * decision 5 forbids a denominator unless the user chose the target — and a
 * gear price is a target they chose. Every other bar in the product came out
 * on 2026-09-14. Do not add a second one here for "coins earned".
 *
 * *** GEAR GATES NOTHING. *** Not a goal, not a figure, not a feature. Owner
 * decision: *"we dont gate the bigger goals and all."* If a future change makes
 * a piece of kit a precondition for anything, it has stopped being cosmetic and
 * has become a punishment mechanic in a friendly hat.
 */
/* One sentence, three branches. It was only on the main one before, so a user
   whose wallet failed to load got a heading with nothing under it saying what
   the page is. */
const KIT_SUBTITLE = () => 'Coins come from telling finPal the truth about your own money. Kit is what you spend them on — it looks good and it gates nothing.';

export const Kit: React.FC = () => {
  const [wallet, setWallet] = useState<CoinWallet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    try {
      setWallet(await coinService.getWallet());
    } catch {
      setError('We couldn\'t load your Kit. Try again in a moment.');
    }
  };

  useEffect(() => { load(); }, []);

  const [justBought, setJustBought] = useState<Set<string>>(() => new Set());

  const buy = async (slug: string) => {
    setBusy(slug);
    setError(null);
    try {
      await coinService.buy(slug);
      await load();
      // Phase 2f: the piece just bought pops into place (the kit's Pop); a fade under Reduce motion.
      setJustBought((b) => new Set(b).add(slug));
    } catch (err: unknown) {
      /* *** 402 AND 409 ARE DIFFERENT ANSWERS AND ARE NOT COLLAPSED HERE. ***
         "You cannot afford this yet" and "you already own this" ask the user for
         completely different things; the server distinguishes them deliberately
         and a single catch-all message would throw that away. `err.response`
         shape per axios; the server sends `{error}` rather than restx's
         `{message}` because that is what this app reads. */
      const res = (err as { response?: { status?: number; data?: { error?: string } } }).response;
      if (res?.status === 402) setError('Not enough coins yet — keep going.');
      else if (res?.status === 409) setError('You already own that.');
      else setError(res?.data?.error ?? 'That did not work. Try again.');
    } finally {
      setBusy(null);
    }
  };

  /* *** A FAILED FETCH MUST NOT COST THE PAGE ITS OWN HEADING. *** The first
     version returned the alert alone, so a user whose request failed saw a bare
     red sentence with no idea which page they were on — and `pageIsLoaded`
     could not find the h1, which is how the e2e run surfaced it. `fixtures.ts`
     describes the right shape from the Goals page: heading present, and an
     alert where the data should have been. */
  /* A failed fetch must not cost the page its own heading: the hero (and its h1) is always drawn. */
  const hero = (answer?: React.ReactNode, pill?: React.ReactNode) => (
    <PageHero data-testid="kit-hero" ridge="kit" title={'Your kit'} pill={pill}
      answer={<>{answer}<p className="fp-hero-line">{KIT_SUBTITLE()}</p></>} />
  );

  if (error && !wallet) {
    return (
      <div className="fp-page">
      <div className="page-container">
        {hero()}
        <div role="alert" className="fp-inline-error">{error}</div>
      </div></div>
    );
  }

  if (!wallet) {
    return (
      <div className="fp-page">
      <div className="page-container">
        {hero()}
        <div aria-label={'Loading your kit'} className="fp-empty-line">{'Loading…'}</div>
      </div></div>
    );
  }

  // The cheapest piece the balance does NOT cover yet: the one progress bar the product allows (a price the person
  // chose to save toward). A piece already in reach gets a Buy button instead.
  const nextUp = wallet.gear
    .filter((g) => !g.owned && wallet.balance < g.price)
    .sort((a, b) => a.price - b.price)[0];
  const earnedActs = wallet.acts.filter((a) => a.coins > 0);
  const openActs = wallet.acts.filter((a) => a.coins <= 0);
  const badges = wallet.badges ?? [];
  const yours = wallet.gear.filter((g) => g.owned);
  const shop = wallet.gear.filter((g) => !g.owned);

  /* Revamp Wave 3 (2026-11-20, mockup W3-Basecamp's kit half): coins stay QUIET (Harun: a one-line count, no points
     chase). The hero says what is next, the shop is one grid with 44 px Buy buttons, and what you own folds into one
     "Yours (N)" row. */
  return (
    <div className="fp-page">
      <div className="page-container">
        {hero(
          nextUp ? (
            <p className="fp-hero-big" style={{ margin: 0 }}>
              <span className="fp-hero-big__label">{'Next:'}</span>
              <span className="fp-hero-big__figure">{gearLabel(nextUp.slug)}</span>
              <span className="fp-hero-big__label">{`${nextUp.price.toLocaleString()} coins`}</span>
            </p>
          ) : shop.length === 0 && yours.length > 0 ? (
            <p className="fp-hero-big" style={{ margin: 0 }}><span className="fp-hero-big__figure">{'Every piece is yours.'}</span></p>
          ) : undefined,
          <span data-testid="kit-coins">{(wallet.balance === 1 ? `${wallet.balance.toLocaleString()} coin` : `${wallet.balance.toLocaleString()} coins`)}</span>,
        )}
        <PageToolbar guide="kit" scope={<a href="#kit-acts" className="fp-inline-link">{'What earns coins'}</a>} />
        {error && <div role="alert" className="fp-inline-error">{error}</div>}

        {yours.length > 0 && (
          <details className="fp-surface fp-surface--pad fp-kit-yours">
            <summary>{`Yours (${yours.length})`}</summary>
            <div className="fp-kit-grid">
              {yours.map((g) => (
                <div key={g.slug} data-testid={`gear-${g.slug}`} className="fp-kit-piece is-owned">
                  {justBought.has(g.slug)
                    ? <Pop key="bought" as="div"><GearIcon slug={g.slug} size={40} /></Pop>
                    : <GearIcon slug={g.slug} size={40} />}
                  <span className="fp-kit-piece__name">{gearLabel(g.slug)}</span>
                  <span className="fp-kit-piece__meta is-owned">{'owned'}</span>
                </div>
              ))}
            </div>
          </details>
        )}

        {shop.length > 0 && (
          <Surface title={'The shop'} titleId="kit-shop-title">
            <div data-testid="kit-grid" className="fp-kit-grid">
              {shop.map((g) => {
                const affordable = wallet.balance >= g.price;
                const saving = nextUp?.slug === g.slug;
                return (
                  <div key={g.slug} data-testid={`gear-${g.slug}`} className={affordable ? 'fp-kit-piece' : 'fp-kit-piece is-locked'}>
                    <GearIcon slug={g.slug} size={40} />
                    <span className="fp-kit-piece__name">{gearLabel(g.slug)}</span>
                    <span className="fp-kit-piece__meta">
                      {saving ? `${wallet.balance.toLocaleString()} / ${g.price.toLocaleString()}` : g.price.toLocaleString()}
                    </span>
                    {saving && (
                      <div data-testid="gear-saving-bar" aria-hidden="true" className="fp-kit-bar">
                        <div style={{ width: `${Math.min(100, (wallet.balance / g.price) * 100)}%` }} />
                      </div>
                    )}
                    {affordable && (
                      <button type="button" className="fp-tool-btn mk-press fp-kit-buy" onClick={() => buy(g.slug)}
                        disabled={busy === g.slug} aria-busy={busy === g.slug || undefined}>
                        {'Buy'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Surface>
        )}

        <div id="kit-acts" className="fp-kit-acts">
          {earnedActs.length > 0 && (
            <Surface title={'What your coins came from'} titleId="kit-earned-title">
              <p className="fp-surface__lead">{'Every one of these made a figure finPal shows you true.'}</p>
              {earnedActs.map((a) => (
                <div key={a.slug} data-testid={`act-${a.slug}`} className="fp-kit-act">
                  <div className="fp-kit-act__text">
                    <div className="fp-kit-act__title" lang="en">{a.title}</div>
                    {a.revealed && <p className="fp-kit-act__revealed"><ServerCopy>{a.revealed}</ServerCopy></p>}
                  </div>
                  <span className="fp-kit-act__coins">{`+${a.coins.toLocaleString()}`}</span>
                </div>
              ))}
            </Surface>
          )}
          {openActs.length > 0 && (
            <Surface title={'What else earns coins'} titleId="kit-open-title" data-testid="acts-open">
              <p className="fp-surface__lead">{'Nothing here is busywork — each one makes a figure finPal shows you true.'}</p>
              {openActs.map((a) => (
                <div key={a.slug} data-testid={`act-open-${a.slug}`} className="fp-kit-act is-open">
                  <ServerCopy>{a.title}</ServerCopy>
                </div>
              ))}
            </Surface>
          )}
        </div>

        {badges.length > 0 && (
          <Surface title={'What you have kept up'} titleId="kit-badges-title" data-testid="badges">
            <p className="fp-surface__lead">{'These are not bought and never taken back — a hard month cannot remove one you have already earned.'}</p>
            <div className="fp-kit-badges">
              {badges.map((b) => (
                <div key={b.slug} data-testid={`badge-${b.slug}`} className="fp-kit-badge">
                  <BadgeIcon slug={b.slug} size={32} title={b.title} />
                  <div>
                    <div className="fp-kit-act__title" lang="en">{b.title}</div>
                    {b.earned_at && <div className="fp-kit-piece__meta">{new Date(b.earned_at).toLocaleDateString()}</div>}
                  </div>
                </div>
              ))}
            </div>
          </Surface>
        )}
      </div>
    </div>
  );
};


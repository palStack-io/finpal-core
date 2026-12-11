import React from 'react';
import { CATEGORY_COLORS, CATEGORY_REST } from '../../utils/categoryColors';
import { Surface } from '../common/Surface';
import { wholePercent } from '../../utils/percent';
import { formatDate } from '../../utils/formatDate';

/**
 * The Investments pictures (Harun 2026-11-21: "can we add more visuals for investments too"). Every figure is the
 * server's (`breakdown` on `GET /investments/holdings`, `src/services/investment/summary.py: holding_breakdown`); the
 * page only draws them.
 *
 *   1. Put in and worth now: two bars a holding, so a gain or a fall is a length you can see, not a number to work out.
 *   2. How each one has done: the gain as a percent of what was put in, biggest first, up in green, down in orange.
 *   3. By sector: where the worth sits by the price feed's sector (a holding with none is "Not known").
 */
export interface BreakdownRow {
  id: number; symbol: string; name: string; sector: string | null;
  worth: number; put_in: number; gain: number; gain_percent: number | null; share: number | null; since: string | null;
  /** Today's move for the shares held, in the reader's currency; null when the feed has none. */
  today_change?: number | null;
  /** The yearly rate since added (held a year or more), percent; null otherwise. */
  a_year?: number | null;
}
export type InvestmentNote =
  | { kind: 'concentrated'; symbol: string; share: number }
  | { kind: 'best' | 'worst'; symbol: string; gain_percent: number };
export interface Breakdown {
  by_holding: BreakdownRow[];
  by_sector: Array<{ sector: string | null; worth: number; share: number | null }>;
  held_since: string | null;
  today?: { change: number; percent: number | null; counted: number; of: number } | null;
  a_year?: number | null;
  notes?: InvestmentNote[];
}

const SECTOR_TOKENS = CATEGORY_COLORS; // one hue per sector, none green or red (Harun 2026-11-21)

const NOTE_TONE = { up: 'fp-inv-note__title is-up', down: 'fp-inv-note__title is-down' } as const;

/** "Worth knowing": the server's notes (one holding carrying a big share, the best and the worst since added), and how
 *  long the money has been in. Each is one short line; nothing is decided here. */
export const InvestmentNotes: React.FC<{ breakdown: Breakdown }> = ({ breakdown }) => {
  const notes = breakdown.notes ?? [];
  const pct = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`;
  const items: Array<{ key: string; title: string; body: string; tone?: 'up' | 'down' }> = notes.map((n) => {
    if (n.kind === 'concentrated') return { key: n.kind, title: `${n.symbol} is ${wholePercent(n.share * 100)} of your investments`, body: 'When one holding carries this much, its ups and downs are most of yours.' };
    if (n.kind === 'best') return { key: n.kind, tone: 'up' as const, title: `${n.symbol} has done best: ${pct(n.gain_percent)}`, body: 'Since you added it.' };
    return { key: n.kind, tone: 'down' as const, title: `${n.symbol} is down: ${pct(n.gain_percent)}`, body: 'Since you added it. One holding\'s dip says little on its own.' };
  });
  if (breakdown.held_since) {
    items.push({ key: 'since', title: `Investing since ${formatDate(new Date(`${breakdown.held_since}T12:00:00`), { month: 'long', year: 'numeric' })}`,
      body: breakdown.a_year != null ? `About ${pct(breakdown.a_year)} a year on average since then.` : 'Under a year so far, too soon for a yearly figure.' });
  }
  if (items.length === 0) return null;
  return (
    <Surface title={'Worth knowing'} titleId="inv-notes-title" className="fp-inv-notes" data-testid="investment-notes">
      <ul className="fp-inv-notes__list">
        {items.map((it) => (
          <li key={it.key} className="fp-inv-note" data-testid={`inv-note-${it.key}`}>
            <b className={it.tone ? NOTE_TONE[it.tone] : 'fp-inv-note__title'}>{it.title}</b>
            <span className="fp-inv-note__body">{it.body}</span>
          </li>
        ))}
      </ul>
    </Surface>
  );
};

type VisualProps = { breakdown: Breakdown; money: (n: number, signed?: boolean) => string };
const signedPct = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`;

/** Put in vs worth now, a bar pair per holding. Wide, so the page gives it a full row. */
export const InvestmentVsCard: React.FC<VisualProps> = ({ breakdown, money }) => {
  const rows = breakdown.by_holding;
  if (rows.length === 0) return null;
  const maxBar = Math.max(1, ...rows.flatMap((r) => [r.worth, r.put_in]));
  return (
    <Surface title={'What you put in, and what it\'s worth now'} titleId="inv-vs-title"
      meta={breakdown.held_since ? `Holding since ${formatDate(new Date(`${breakdown.held_since}T12:00:00`), { month: 'short', year: 'numeric' })}` : undefined}
      data-testid="inv-vs">
      <ul className="fp-inv-vs">
        {rows.map((r) => (
          <li key={r.id} className="fp-inv-vs__row" data-testid={`inv-vs-${r.symbol}`}>
            <span className="fp-inv-vs__name" translate="no">{r.symbol}</span>
            <span className="fp-inv-vs__bars" aria-hidden="true">
              <i className="fp-inv-vs__in" style={{ width: `${(r.put_in / maxBar) * 100}%` }} />
              <i className={r.gain < 0 ? 'fp-inv-vs__now is-down' : 'fp-inv-vs__now'} style={{ width: `${(r.worth / maxBar) * 100}%` }} />
            </span>
            <span className="fp-inv-vs__figs">
              <b>{money(r.worth)}</b>
              <span className={r.gain < 0 ? 'fp-inv-gain is-down' : 'fp-inv-gain is-up'}>{money(r.gain, true)}</span>
            </span>
            <span className="sr-only">{`${r.symbol}: put in ${money(r.put_in)}, worth ${money(r.worth)} now`}</span>
          </li>
        ))}
      </ul>
      <p className="fp-inv-key">
        <span><i className="fp-inv-key__dot fp-inv-vs__in" aria-hidden="true" />{'Put in'}</span>
        <span><i className="fp-inv-key__dot fp-inv-vs__now" aria-hidden="true" />{'Worth now'}</span>
      </p>
    </Surface>
  );
};

/** How each has done since added, ranked; a fall is drawn left of the axis. Narrow: the side column. */
export const InvestmentDoneCard: React.FC<{ breakdown: Breakdown }> = ({ breakdown }) => {
  const withPercent = breakdown.by_holding.filter((r) => r.gain_percent !== null)
    .sort((a, b) => (b.gain_percent as number) - (a.gain_percent as number) || a.symbol.localeCompare(b.symbol));
  if (withPercent.length === 0) return null;
  const maxPct = Math.max(1, ...withPercent.map((r) => Math.abs(r.gain_percent as number)));
  return (
    <Surface title={'How each one has done'} titleId="inv-done-title" data-testid="inv-done">
      <ul className="fp-inv-done">
        {withPercent.map((r) => {
          const p = r.gain_percent as number;
          const w = `${(Math.abs(p) / maxPct) * 50}%`;
          return (
            <li key={r.id} className="fp-inv-done__row" data-testid={`inv-done-${r.symbol}`}>
              <span className="fp-inv-done__name" translate="no">{r.symbol}</span>
              <span className="fp-inv-done__axis" aria-hidden="true">
                <i className={p < 0 ? 'fp-inv-done__bar is-down' : 'fp-inv-done__bar'}
                  style={p < 0 ? { right: '50%', width: w } : { left: '50%', width: w }} />
              </span>
              <span className={p < 0 ? 'fp-inv-gain is-down' : 'fp-inv-gain is-up'}>{signedPct(p)}</span>
            </li>
          );
        })}
      </ul>
      <p className="fp-surface__foot">{'The change since you added it, as a share of what you put in.'}</p>
    </Surface>
  );
};

/** By sector: one bar and a legend with worth and share. Narrow: the side column. */
export const InvestmentSectorCard: React.FC<VisualProps> = ({ breakdown, money }) => {
  const sectors = breakdown.by_sector.filter((s) => s.worth > 0);
  if (sectors.length === 0) return null;
  // "Not known" is not a sector: the neutral, and the hues go to real sectors in order.
  let n = 0;
  const sectorPaint = sectors.map((s) => (s.sector ? SECTOR_TOKENS[n++ % SECTOR_TOKENS.length] : CATEGORY_REST));
  return (
    <Surface title={'By sector'} titleId="inv-sector-title" data-testid="inv-sector">
      <div className="fp-split-bar" aria-hidden="true">
        {sectors.map((s, i) => (
          <span key={s.sector ?? 'none'} style={{ flexGrow: s.share ?? 0, background: sectorPaint[i] }} />
        ))}
      </div>
      <ul className="fp-inv-sectors">
        {sectors.map((s, i) => (
          <li key={s.sector ?? 'none'}>
            <span className="fp-split-dot" style={{ background: sectorPaint[i] }} aria-hidden="true" />
            <span className="fp-inv-sectors__name">{s.sector ?? 'Not known'}</span>
            <b>{money(s.worth)}</b>
            <span className="fp-inv-sectors__pct">{s.share === null ? '' : wholePercent(s.share * 100)}</span>
          </li>
        ))}
      </ul>
    </Surface>
  );
};

/** All three pictures together (the tests and any page without its own arrangement). */
export const InvestmentVisuals: React.FC<VisualProps> = ({ breakdown, money }) => {
  if (breakdown.by_holding.length === 0) return null;
  return (
    <div className="fp-invest-visuals" data-testid="investment-visuals">
      <InvestmentVsCard breakdown={breakdown} money={money} />
      <InvestmentDoneCard breakdown={breakdown} />
      <InvestmentSectorCard breakdown={breakdown} money={money} />
    </div>
  );
};

export default InvestmentVisuals;

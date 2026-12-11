import { Count } from '../../motion';
import React from 'react';
import { tabular } from '../../styles/money';

/**
 * The page's headline figures, as one row of hairline-separated cells.
 *
 * *** FOUR SEPARATE CARDS UNDER A CARD IS WHY THE PAGE READ AS "OUT OF PLACE".
 * *** The dashboard opened with the range in its own panel and then four more
 * panels below it, each with its own border, shadow, icon chip and padding —
 * three competing headers before any content. The mockup
 * (`docs/mockups/dashboard-web.html`) puts the totals INSIDE the range's card,
 * divided by hairlines, so the top of the page is one object instead of five.
 *
 * *** THE ICON CHIPS ARE GONE, AND THAT IS THE POINT OF THE CHANGE. *** A
 * coloured square per figure is four more things competing with the numbers.
 * What a figure means is carried by its label and its own colour — a negative
 * savings rate in clay says more than a pink piggy bank ever did.
 *
 * Kept deliberately dumb: it takes cells and renders them. No formatting, no
 * colour decisions, no knowledge of what a savings rate is — those belong to
 * the caller that has the data. That is what makes it reusable for Analytics,
 * which has the same shape of header and four of its own figures.
 */

export interface TotalsCell {
  /** e.g. `"Net Worth"`. Short: this is a column head, not a sentence. */
  label: string;
  /** Already formatted. `"—"` is a legitimate value and means "not known". */
  value: string;
  /**
   * Phase 2b: the raw figure and the formatter that made `value`. Given both, the figure is shown as `format(amount)`;
   * since 2026-11-16 it no longer counts up (house design standard: money is shown, not animated).
   * Omit for a figure that is not a number (`"—"`, a masked balance).
   */
  amount?: number;
  format?: (n: number) => string;
  /** Omit for the default ink. A figure going the wrong way should say so. */
  valueColor?: string;
  /** One short line under the figure. */
  note?: React.ReactNode;
  /** In the hero the date line already says "November so far", so this note is read to a screen reader only. */
  quietNote?: boolean;
}

export interface TotalsRowProps {
  cells: TotalsCell[];
  /** `hero`: the Dashboard's frosted panel on the dark sky (Dashboard C); the colours come from the hero's tokens. */
  variant?: 'hero';
}

export const TotalsRow: React.FC<TotalsRowProps> = ({ cells, variant }) => (
  <div
    data-testid="page-totals"
    className={variant ? 'fp-totals fp-totals--hero' : 'fp-totals'}
    style={{
      display: 'grid',
      // `auto-fit` with a 150px floor: four across on a desktop, two on a
      // tablet, one on a phone — without a media query, and without the
      // orphaned-fifth-card problem that a fixed column count creates.
      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
      borderTop: variant === 'hero' ? undefined : '1px solid var(--border-light)',
    }}
  >
    {cells.map((cell, i) => (
      <div
        key={cell.label}
        className="fp-totals__cell"
        data-last={i === cells.length - 1 ? 'true' : undefined}
      >
        <div className="fp-totals__label" style={{
          fontSize: '14px', fontWeight: 500,
          color: 'var(--text-secondary)',
        }}>
          {cell.label}
        </div>
        {/* *** ONE UNBREAKABLE UNIT (UX audit 2026-11-20 P0-1). *** At 390px the "−" wrapped away from its amount
            ("−" over "$3,521.80"; "+$27,950.00−" on Transactions). nowrap keeps sign, symbol and digits together;
            under 480px the strip becomes full-width rows (finpal-theme.css) so a figure always has room.
            `data-amount` is the hook the e2e walk measures (one line box per figure). */}
        <div className="fp-totals__value" data-amount="" style={{
          ...tabular,
          fontSize: '26px', fontWeight: 600, marginTop: '5px',
          whiteSpace: 'nowrap',
          color: cell.valueColor ?? 'var(--text-primary)',
        }}>
          {cell.amount !== undefined && cell.format && Number.isFinite(cell.amount)
            /* Counts up on arrival (design standard, Harun 2026-11-21), the final text reserved underneath. */
            ? <Count value={cell.amount} format={cell.format} />
            : cell.value}
        </div>
        {cell.note && (
          <div className={variant && cell.quietNote ? 'sr-only' : 'fp-hint fp-totals__note'}
            style={variant && cell.quietNote ? undefined : { fontSize: '14px', marginTop: '4px' }}>
            {cell.note}
          </div>
        )}
      </div>
    ))}
  </div>
);

export default TotalsRow;

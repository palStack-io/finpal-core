/**
 * ONE list row for every list in finPal (critique C5, Wave 0 2026-11-20): a 40 px line icon, a title, a one-line
 * subtitle, an optional meta column (a category), the amount right-aligned in tabular figures, and an optional ⋯.
 * Two lines at most (brief, "No wasted real estate"); at phone width the meta column folds away and the amount keeps
 * the right column (it used to float mid-row beside a truncated merchant).
 *
 * `onOpen` makes the row the target: its title is a real button (keyboard, screen reader), and a click anywhere on
 * the row that is not on another control opens it too. Rows rise in a short stagger on first load only (`ListItem`).
 */
import React from 'react';
import { ListItem } from '../../motion';

export interface ListRowProps {
  icon: React.ReactNode;
  /** Rust tint for a debt's icon (brief rule 3: rust only for debt and over-plan). */
  iconTone?: 'default' | 'debt';
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  metaTone?: 'default' | 'warn';
  amount?: React.ReactNode;
  menu?: React.ReactNode;
  /** Opens the row (its detail or edit panel). `openLabel` is the button's accessible name. */
  onOpen?: () => void;
  openLabel?: string;
  /** Position in the list, for the first-load stagger. */
  index?: number;
  /** Extra content under the two lines (a note), still inside the row. */
  footer?: React.ReactNode;
  'data-testid'?: string;
  translateTitle?: boolean;
}

export const ListRow: React.FC<ListRowProps> = ({
  icon, iconTone = 'default', title, subtitle, meta, metaTone = 'default', amount, menu, onOpen, openLabel, index = 0,
  footer, translateTitle = false, ...rest
}) => {
  const classes = ['fp-list-row', meta !== undefined && 'has-meta', menu && 'has-menu', onOpen && 'is-action']
    .filter(Boolean).join(' ');
  const debt = iconTone === 'debt';
  const warn = metaTone === 'warn';
  const metaClass = warn ? 'fp-list-row__meta is-warn' : 'fp-list-row__meta';
  const inlineClass = warn ? 'fp-list-row__meta-inline is-warn' : 'fp-list-row__meta-inline';
  const iconClass = debt ? 'fp-list-row__icon is-debt' : 'fp-list-row__icon';
  /* At phone width the meta column folds into the second line (CSS shows exactly one of the two copies, so a screen
     reader meets it once). */
  const inlineMeta = meta !== undefined && (
    <span className={inlineClass}>{meta}{subtitle ? <span className="fp-list-row__sep" aria-hidden="true">{' · '}</span> : null}</span>
  );
  const text = (
    <>
      <span className="fp-list-row__title" translate={translateTitle ? undefined : 'no'}>{title}</span>
      {(subtitle || inlineMeta) && <span className="fp-list-row__sub">{inlineMeta}{subtitle}</span>}
    </>
  );
  return (
    <ListItem as="li" index={index} style={{ listStyle: 'none' }}>
      <div
        className={classes}
        data-testid={rest['data-testid']}
        onClick={onOpen ? (e: React.MouseEvent) => {
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
          onOpen();
        } : undefined}
      >
        <span className={iconClass} aria-hidden="true">{icon}</span>
        {onOpen ? (
          <button type="button" className="fp-list-row__open" onClick={onOpen} aria-label={openLabel}>{text}</button>
        ) : (
          <span className="fp-list-row__main">{text}</span>
        )}
        {meta !== undefined && (
          <span className={metaClass}>{meta}</span>
        )}
        <span className="fp-list-row__amount">{amount}</span>
        {menu}
      </div>
      {footer}
    </ListItem>
  );
};

/** A day (or any group) of rows: a sticky header with the group's label and its total from the server, then the rows. */
export const RowGroup: React.FC<{
  label: React.ReactNode;
  total?: React.ReactNode;
  totalLabel?: string;
  children: React.ReactNode;
  'data-testid'?: string;
}> = ({ label, total, totalLabel, children, ...rest }) => (
  <section className="fp-day" data-testid={rest['data-testid']}>
    <div className="fp-day__head">
      <h3 style={{ margin: 0, font: 'inherit' }}>{label}</h3>
      {total !== undefined && <span className="fp-day__total" aria-label={totalLabel}>{total}</span>}
    </div>
    <ul className="fp-list">{children}</ul>
  </section>
);

export default ListRow;

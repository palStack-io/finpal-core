import React from 'react';

/**
 * ONE card style (critique C6, design brief rule 4): 18 px radius, the two-layer soft shadow, no card inside a card.
 * The look lives in `.fp-surface` (styles/revamp.css), so a page never re-types a radius or a shadow. `title` gives the
 * card its h2 and an optional `meta` on the right (a total, a count); `lift` adds the web hover lift (2 px, deeper
 * shadow), still under reduced motion. `as` keeps the right landmark (a section by default).
 */
export interface SurfaceProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  as?: 'section' | 'div' | 'article' | 'aside';
  title?: React.ReactNode;
  titleId?: string;
  meta?: React.ReactNode;
  pad?: boolean;
  quiet?: boolean;
  lift?: boolean;
}

export const Surface: React.FC<SurfaceProps> = ({
  as: Tag = 'section', title, titleId, meta, pad = true, quiet = false, lift = false, className, children, ...rest
}) => {
  const classes = ['fp-surface', pad && 'fp-surface--pad', quiet && 'fp-surface--quiet', lift && 'fp-surface--lift', className]
    .filter(Boolean).join(' ');
  return (
    <Tag className={classes} aria-labelledby={title && titleId ? titleId : undefined} {...rest}>
      {(title || meta) && (
        <div className="fp-surface__head">
          {title && <h2 id={titleId} className="fp-surface__title">{title}</h2>}
          {meta && <span className="fp-surface__meta">{meta}</span>}
        </div>
      )}
      {children}
    </Tag>
  );
};

export default Surface;

/**
 * A pace or day mark that fades in after its bar has grown (design brief "Motion": bars grow once, pace markers fade in
 * after). Kit timing only (the fill's own duration as the delay). Reduced motion: drawn at rest.
 */
import React from 'react';
import { m, T, sec, useReducedMotion } from '../../motion';

export const MarkFade: React.FC<{ className: string; left: string; title?: string }> = ({ className, left, title }) => {
  const reduced = useReducedMotion();
  if (reduced) return <span className={className} aria-hidden="true" title={title} style={{ left }} />;
  return (
    <m.span className={className} aria-hidden="true" title={title} style={{ left }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      transition={{ duration: sec(T.moves.fill.duration) / 2, delay: sec(T.moves.fill.duration) }} />
  );
};

export default MarkFade;

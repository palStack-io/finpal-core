/**
 * The ⋯ on a list row (critique C5): a disclosure holding the row's secondary and destructive actions, so a row shows
 * one amount and nothing that shouts. Same behaviour and look as Budgets C's row menu (`.fp-bc-menu*`): Escape, a
 * click outside, or focus leaving close it; Escape hands focus back to the ⋯. Each action receives the ⋯ button so the
 * page can return focus to it when a panel or dialog it opens closes. A disclosure, not `role="menu"`: it may hold
 * form controls (`children`), and a menu's arrow-key model would fight them.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { useMenuFlip } from './useMenuFlip';
import { MoreHorizontal } from 'lucide-react';

export interface RowMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  onSelect: (opener: HTMLButtonElement | null) => void;
}

export const RowMenu: React.FC<{
  /** The accessible name of the ⋯ button, e.g. "Options for Rent". */
  label: string;
  items: RowMenuItem[];
  children?: React.ReactNode;
  'data-testid'?: string;
}> = ({ label, items, children, ...rest }) => {
  const [open, setOpen] = useState(false);
  const flip = useMenuFlip(open);
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const onPointer = (e: PointerEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer); };
  }, [open]);

  const onBlur = (e: React.FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (next && wrap.current?.contains(next)) return;
    if (next) setOpen(false);
  };

  return (
    <div className="fp-bc-menu-wrap" ref={wrap} onBlur={onBlur}>
      <button ref={button} type="button" className="fp-bc-more mk-press" aria-label={label} aria-expanded={open}
        aria-controls={open ? panelId : undefined} onClick={() => setOpen((v) => !v)} data-testid={rest['data-testid']}>
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} ref={flip.panel} className={flip.className} role="group" aria-label={label}>
          {children && <div className="fp-bc-menu-controls">{children}</div>}
          {items.map((item) => (
            <button key={item.key} type="button" data-destructive={item.destructive ? '' : undefined}
              className={item.destructive ? 'fp-bc-menu-item fp-bc-menu-danger mk-press' : 'fp-bc-menu-item mk-press'}
              onClick={() => { setOpen(false); item.onSelect(button.current); }}>
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default RowMenu;

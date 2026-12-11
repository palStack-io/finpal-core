import { useLayoutEffect, useRef, useState } from 'react';

/**
 * A ⋯ panel opens downward unless it would run past the bottom of the window and there is room above the ⋯; then it
 * opens upward (UI walk 2026-11-21: a budget's menu, with its controls, started off-screen on lower rows).
 */
export function useMenuFlip(open: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!open) { setUp(false); return; }
    const el = panel.current;
    const anchor = el?.parentElement;
    if (!el || !anchor) return;
    const box = el.getBoundingClientRect();
    const top = anchor.getBoundingClientRect().top;
    setUp(box.bottom > window.innerHeight - 8 && top - box.height - 8 > 0);
  }, [open]);
  return { panel, className: up ? 'fp-bc-menu is-up' : 'fp-bc-menu' };
}

import { lazy } from 'react';
import type { ModuleManifest } from '../registry';

const manifest: ModuleManifest = {
  slug: 'pointspal',
  label: 'pointsPal',
  icon: '✦',
  description: 'Track credit card points, spending caps, and get card recommendations.',
  // 2026-11-22 redesign (hosted finPal, ported 2026-12): one home built around the goal, a page per card, All cards.
  // Best card, Caps and Redeem folded into these; their addresses redirect.
  navLinks: [
    { label: 'Overview',  path: '/pointspal' },
    { label: 'All cards', path: '/pointspal/cards' },
  ],
  routes: [
    { path: '/pointspal',           component: lazy(() => import('./pages/Home')) },
    { path: '/pointspal/cards',     component: lazy(() => import('./pages/AllCards')) },
    { path: '/pointspal/cards/:id', component: lazy(() => import('./pages/CardPage')) },
    { path: '/pointspal/caps',      component: lazy(() => import('./pages/ToHome')) },
    { path: '/pointspal/recommend', component: lazy(() => import('./pages/ToHome')) },
    { path: '/pointspal/redeem',    component: lazy(() => import('./pages/ToHome')) },
  ],
};

export default manifest;

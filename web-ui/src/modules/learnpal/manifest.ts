import { lazy } from 'react';
import type { ModuleManifest } from '../registry';

/**
 * *** THE NAV AND ROUTES APPEAR ONLY WHEN `learnpal` IS IN `user.modules`. ***
 * `_get_user_modules` lists every backend module that is enabled AND permitted
 * for the user, so a deployment with `LEARNPAL_ENABLED` unset gets neither the
 * sidebar section nor the routes — matching the API, where the namespace is not
 * registered at all and every path 404s.
 */
/** The one spelling of the slug. Two spellings of one slug is how a guard goes blind. */
export const MODULE_SLUG = 'learnpal';

const manifest: ModuleManifest = {
  slug: MODULE_SLUG,
  // User copy says "Learn" (UX audit 2026-11-20 P1-1); `learnpal` stays the slug.
  label: 'Learn',
  icon: '⛰',
  description:
    'Your goals as a range of mountains, with short lessons that use your own '
    + 'figures rather than by a schedule.',
  // *** `/learnpal` IS THE HOME AND THE RANGE MOVED TO `/learnpal/range`. ***
  // The module's landing page used to BE the range, which made the one screen
  // that answers "what have I learned and what is next" a thing you had to know
  // to look for. The range is a visualisation; the home is the progression.
  //
  // Anything linking to `/learnpal` meaning "the range" has to move with it --
  // `RangeBanner`'s "See the whole range" was the one caller.
  navLinks: [
    { label: 'Learn',      path: '/learnpal' },
    { label: 'Your range', path: '/learnpal/range' },
    { label: 'Lessons',    path: '/learnpal/lessons' },
  ],
  routes: [
    { path: '/learnpal',         component: lazy(() => import('./pages/Home')) },
    { path: '/learnpal/range',   component: lazy(() => import('./pages/Range')) },
    { path: '/learnpal/lessons', component: lazy(() => import('./pages/Lessons')) },
    // Redesign W3 (Learn C): one page per topic; 'core' is Money basics (the only topic core serves).
    { path: '/learnpal/topic/:id', component: lazy(() => import('./pages/TopicPage')) },
  ],
};

export default manifest;

import { describe, it, expect } from 'vitest';
import manifest from '../../../modules/pointspal/manifest';

// 2026-11-22 redesign: one home, All cards, a page per card; Best card, Caps and Redeem folded in and redirect.
describe('pointsPal manifest', () => {
  it('has slug pointspal', () => {
    expect(manifest.slug).toBe('pointspal');
  });

  it('shows the module and All cards in the menu, nothing else', () => {
    expect(manifest.navLinks.map((l) => l.path)).toEqual(['/pointspal', '/pointspal/cards']);
  });

  it('routes the home, All cards and a card page, and keeps the old tab addresses alive as redirects', () => {
    expect(manifest.routes.map((r) => r.path)).toEqual([
      '/pointspal', '/pointspal/cards', '/pointspal/cards/:id', '/pointspal/caps', '/pointspal/recommend', '/pointspal/redeem',
    ]);
  });

  it('all navLinks have label and path', () => {
    for (const link of manifest.navLinks) {
      expect(link.label).toBeTruthy();
      expect(link.path).toMatch(/^\/pointspal/);
    }
  });

  it('all routes have path and component', () => {
    for (const route of manifest.routes) {
      expect(route.path).toMatch(/^\/pointspal/);
      expect(route.component).toBeDefined();
    }
  });
});

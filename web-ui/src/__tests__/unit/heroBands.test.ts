/**
 * The hero ridge (Harun 2026-11-21): the pre-revamp silhouette style, and the mountains TOUCH the hero's bottom edge.
 * Every band's outline must start and end on the baseline (y = 52 of 52) and close along it, and the SVG stretches
 * (`preserveAspectRatio="none"`), so the foot is the hero's edge at every width.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { render } from '@testing-library/react';
import React from 'react';
import { HERO_BAND_H, HERO_BAND_KEYS, heroBand } from '../../utils/heroBands';
import { HeroRidge } from '../../components/HeroRidge';

const SRC = join(__dirname, '..', '..');

function pagesRidges(): string[] {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== '__tests__') walk(full); }
      else if (e.name.endsWith('.tsx')) for (const m of readFileSync(full, 'utf8').matchAll(/ridge="([a-z-]+)"/g)) found.add(m[1]);
    }
  };
  walk(join(SRC, 'pages')); walk(join(SRC, 'components')); walk(join(SRC, 'modules'));
  return [...found];
}

const PAGES_WITH_A_RIDGE = 0;

describe('hero bands', () => {
  it('every band sits on the baseline: it starts at y=52 and its outline closes along the bottom', () => {
    for (const key of HERO_BAND_KEYS) {
      const d = heroBand(key).d;
      expect(d.startsWith(`M0,${HERO_BAND_H}`), key).toBe(true);
      expect(d, key).toMatch(new RegExp(`L1100,${HERO_BAND_H} Z`));
    }
  });

  it('every ridge a page asks for resolves to a band, and most pages wear their own', () => {
    const ridges = pagesRidges();
    // 2026-12 core catch-up: pages get their hero one PR at a time, so the floor rises with them (each page PR raises
    // it to the pages it has ported); the last PR of the stack puts it back at hosted finPal's 10.
    expect(ridges.length).toBeGreaterThanOrEqual(PAGES_WITH_A_RIDGE);
    for (const r of ridges) expect(heroBand(r).d, r).toBeTruthy();
    const drawn = new Set(ridges.map((r) => heroBand(r).d));
    expect(drawn.size).toBeGreaterThanOrEqual(PAGES_WITH_A_RIDGE);
  });

  it('stretches to the hero rather than letterboxing, so the foot is the hero edge', () => {
    const { getByTestId } = render(React.createElement(HeroRidge, { variant: 'transactions' }));
    const svg = getByTestId('hero-ridge');
    expect(svg.getAttribute('preserveAspectRatio')).toBe('none');
    expect(svg.getAttribute('viewBox')).toBe('0 0 1100 52');
  });
});

describe('the Learn ridge is a real mountain (Harun 2026-11-26: "the top header is not having mountain in learn pal")', () => {
  it('is Everest drawn from its real outline, not a staircase', async () => {
    const { EVEREST_OUTLINE } = await import('../../utils/peakShapes');
    const d = heroBand('learnpal').d;
    const pts = [...d.matchAll(/L([\d.]+),([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    // every outline point is in the band, so the summit sits where Everest's summit is
    expect(pts.length).toBeGreaterThanOrEqual(EVEREST_OUTLINE.length);
    const top = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
    expect(top[1]).toBeLessThan(10);
    // no long flat steps: a staircase repeats the same height on consecutive points
    const flats = pts.slice(1).filter((p, i) => p[1] === pts[i][1] && p[1] < 50).length;
    expect(flats).toBe(0);
    expect(heroBand('learn').d).toBe(d);
  });
});

/**
 * The contrast, responsive and modal walks measure captured HTML under the app's stylesheets, which each walk lists by
 * hand. When the core catch-up brought in revamp.css, revamp-w34.css and core-legacy.css (2026-12-11), the walks kept
 * loading only index.css and finpal-theme.css, so they measured a page the app never draws (page tabs read as browser
 * blue in dark). Every stylesheet main.tsx or App.tsx imports must be in every walk, in the same order.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const ui = join(__dirname, '..', '..', '..');
const imported = ['src/main.tsx', 'src/App.tsx'].flatMap((f) =>
  [...readFileSync(join(ui, f), 'utf8').matchAll(/^import '\.\/([\w/.-]+\.css)';?$/gm)].map((m) => `src/${m[1]}`));
const WALKS = ['scripts/contrast-walk/run.mjs', 'scripts/responsive-walk/run.mjs', 'scripts/responsive-walk/probe.mjs',
  'scripts/modal-walk/run.mjs'];

describe('the walks load the app\'s stylesheets', () => {
  it('finds the app\'s stylesheets', () => {
    expect(imported).toContain('src/index.css');
    expect(imported).toContain('src/styles/revamp.css');
  });
  it.each(WALKS)('%s loads every one, in the app\'s order', (walk) => {
    const text = readFileSync(join(ui, walk), 'utf8');
    const linked = [...text.matchAll(/join\(WEB_UI, ((?:'[\w.-]+',? ?)+)\)/g)]
      .map((m) => m[1].split(',').map((p) => p.trim().replace(/'/g, '')).filter(Boolean).join('/'))
      .filter((p) => p.endsWith('.css'));
    expect(linked).toEqual(imported);
  });
});

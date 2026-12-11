/**
 * The Nov 2026 marks replaced finPal.png and palStack.png under the same names. Browsers, tab icons and Cloudflare keep
 * those files for a year, so every link carries a version (?v=2611); a link without one shows the old mark (hosted
 * finPal #210). Change the version everywhere when a logo changes again.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..', '..');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === '__tests__' || n === 'vendor' ? [] : files(p);
    return /\.(tsx?|html|css)$/.test(n) ? [p] : [];
  });
}

describe('logo links', () => {
  it('every link to /finPal.png or /palStack.png carries ?v=', () => {
    const unversioned: string[] = [];
    for (const f of [join(root, 'index.html'), ...files(join(root, 'src'))]) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/["'(]\/(finPal|palStack)\.png(\?v=\w+)?/g)) {
        if (!m[2]) unversioned.push(`${f.slice(root.length + 1)}: ${m[0]}`);
      }
    }
    expect(unversioned).toEqual([]);
  });
});

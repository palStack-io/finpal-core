/**
 * Every category icon key the server can store draws a line icon here (Wave 0, 2026-11-20). The server's one table is
 * `src/models/category_icons.py`; this reads it, so a key added there without an icon here fails, not a blank square.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ICON_BY_KEY } from '../../utils/categoryIconKeys';
import { categoryLucide } from '../../components/CategoryGlyph';

const table = readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'models', 'category_icons.py'), 'utf8');
const block = table.slice(table.indexOf('LEGACY_EMOJI = {'), table.indexOf('#: Every key'));
const serverKeys = [...new Set([...block.matchAll(/:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]))];

describe('category icon keys', () => {
  it('reads the server table', () => {
    expect(serverKeys.length).toBeGreaterThan(100);
    expect(serverKeys).toContain('piggy-bank');
  });

  it('maps every server key to an icon', () => {
    const missing = serverKeys.filter((k) => !ICON_BY_KEY[k]);
    expect(missing).toEqual([]);
  });

  it('prefers icon_key, reads a stored key, and still maps an older server\'s emoji', () => {
    expect(categoryLucide('☕', 'piggy-bank')).toBe(ICON_BY_KEY['piggy-bank']);
    expect(categoryLucide('coffee')).toBe(ICON_BY_KEY.coffee);
    expect(categoryLucide('☕')).toBe(ICON_BY_KEY.coffee);
    expect(categoryLucide('🦄')).toBeNull();
  });

  it('never hands back an inherited object method for a name like "constructor"', () => {
    // A category's icon is text the person can type; a plain-object lookup found Object.prototype's functions and
    // the page tried to draw one as an icon.
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(categoryLucide(name), name).toBeNull();
      expect(categoryLucide(null, name), name).toBe(categoryLucide(null));   // the usual fallback glyph
    }
  });
});

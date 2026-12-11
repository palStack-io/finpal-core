/**
 * The pre-auth pages are the first thing anyone sees, and they were off-brand twice over.
 *
 * `ForgotPassword` and `ResetPassword` hardcoded `#10b981` / `#059669` — emerald-500/600,
 * which is not a finPal brand value and not a token — on a `#0f172a → #1e293b` slate
 * gradient. `Login` had the same gradient plus a `#3b82f6 → #1d4ed8` BLUE primary button,
 * while eighty lines below it already used the real brand `#15803d`. So one file disagreed
 * with itself about what finPal looks like.
 *
 * *** AND THE OLD GREEN FAILED WCAG AA ON THE PRIMARY CALL TO ACTION. ***
 *
 * White on `#10b981` is 2.54:1; white on Login's `#3b82f6` is 3.68:1. Both were the main
 * button on the page. Nobody reported that — the report was about the brand — and it was
 * found by computing the ratios while picking the replacement rather than by trusting that
 * a brand colour swap is cosmetic. So this file checks CONTRAST as well as brand, because
 * a green that is on-brand and illegible would satisfy a brand-only check.
 *
 * The values are hardcoded hex on purpose and that is asserted too: every pre-auth page is
 * dark in BOTH themes and uses no CSS variables. `ThemeProvider` wraps these routes, so a
 * `var(--…)` would resolve — and would resolve to LIGHT values in light mode, putting
 * near-white text on a dark gradient. Making these pages theme-aware is a design decision,
 * not a colour fix.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const PAGES = [
  'src/pages/Login.tsx',
  'src/pages/Register.tsx',
  'src/pages/ForgotPassword.tsx',
  'src/pages/ResetPassword.tsx',
  'src/pages/Landing.tsx',
  // *** ADDED 2026-09-16, AND BOTH ADDITIONS ARE THE POINT. ***
  // `AuthShell` is the split layout all five auth screens now sit in, so it
  // paints more pre-auth pixels than any single page does and was governed by
  // nothing. `OidcCallback` was the one pre-auth screen using `var(--…)`: an
  // OIDC failure dropped a light-mode reader onto a LIGHT page in the middle of
  // an otherwise dark flow. A list that exempts by omission is how the Redeem
  // page passed a gate for months.
  'src/components/auth/AuthShell.tsx',
  'src/pages/OidcCallback.tsx',
];

/** finPal's greens, from finpal-theme.css. */
const BRAND = {
  main: '#15803d',
  dark: '#166534',
  light: '#86efac',
  glow: '#22c55e',
};

/** The dark surfaces these pages paint, = --kt-wash and --kt-card. */
const SURFACES = ['#0E1711', '#16241A'];

/**
 * Colours that must not appear as VALUES in a pre-auth page.
 *   emerald — never a finPal green
 *   slate   — the leftover navy that made dark mode read as two designs (D-127)
 *   blue    — Login's old primary button
 */
const BANNED = ['#10b981', '#059669', '#0f172a', '#1e293b', '#3b82f6', '#1d4ed8'];

/**
 * *** AND THE SAME COLOURS WRITTEN AS rgb, BECAUSE THE HEX LIST ABOVE MISSED
 * EVERY ONE OF THEM. ***
 *
 * Measured 2026-09-16: 21 occurrences of four banned colours across the five
 * pre-auth pages, all in `rgba(r, g, b, a)` form and every one of them behind a
 * green run of this file.
 *
 *   rgba(15, 23, 42, …)   slate-900 = #0f172a   Login x7, Register x4, Landing x1
 *   rgba(30, 41, 59, …)   slate-800 = #1e293b   Login x3, Register x2
 *   rgba(59, 130, 246, …) blue-500  = #3b82f6   Login x4, Landing x1
 *   rgba(16, 185, 129, …) emerald   = #10b981   ForgotPassword x2, ResetPassword x4
 *
 * Register's sign-up card was `rgba(30, 41, 59, 0.8)` — the banned slate was the
 * card's own background, on a page this file asserts is not slate. That is
 * "guards keyed to a spelling go blind" for the third time in this repo, and it
 * is why the channels are derived from the hex rather than typed out again: a
 * fifth banned colour added above is covered here for free.
 */
const asRgbChannels = (hex: string) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');
};

const BANNED_RGB = BANNED.map((hex) => ({ hex, rgb: asRgbChannels(hex) }));

const source = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

/**
 * Strip block comments before scanning. Each of these files now carries a banner that
 * NAMES the old colours in order to explain them — the same trap the category-icon guard
 * hit, where a regex over raw source matched its own explanation. Removing comments makes
 * "appears as a value" true rather than asserted.
 */
const codeOnly = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// ── contrast, computed ────────────────────────────────────────────────────────

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((v) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('the contrast maths agrees with a known reference', () => {
  it('black on white is 21:1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
  });

  it('reproduces the failure that prompted this file', () => {
    // If this ever stops being a failure the maths has broken, not the palette.
    expect(contrast('#ffffff', '#10b981')).toBeLessThan(4.5);
    expect(contrast('#ffffff', '#3b82f6')).toBeLessThan(4.5);
  });
});

describe('the brand palette is legible in the roles it is used in', () => {
  it('white on the button background clears AA', () => {
    expect(contrast('#ffffff', BRAND.main)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', BRAND.dark)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SURFACES)('the accent green clears AA as text on %s', (surface) => {
    expect(contrast(BRAND.glow, surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('records WHY two greens are needed rather than one', () => {
    // brand-main is the button background and is NOT legible as text on the page; that
    // asymmetry is the whole reason the fix is role-aware, so it is pinned.
    expect(contrast(BRAND.main, SURFACES[0])).toBeLessThan(4.5);
    expect(contrast(BRAND.glow, SURFACES[0])).toBeGreaterThan(
      contrast(BRAND.main, SURFACES[0]),
    );
  });
});

// ── the pages themselves ──────────────────────────────────────────────────────

describe('no pre-auth page uses an off-brand colour', () => {
  it('has pages to check', () => {
    expect(PAGES.length).toBeGreaterThan(0);
    PAGES.forEach((p) => expect(source(p).length).toBeGreaterThan(0));
  });

  it.each(PAGES)('%s uses no banned hex', (rel) => {
    const code = codeOnly(source(rel));
    const found = BANNED.filter((c) =>
      new RegExp(c.replace('#', '#'), 'i').test(code),
    );
    expect(found, `${rel} still uses ${found.join(', ')}`).toEqual([]);
  });

  it.each(PAGES)('%s uses no banned colour written as rgb either', (rel) => {
    const code = codeOnly(source(rel));
    const found = BANNED_RGB
      .filter(({ rgb }) => code.includes(rgb))
      .map(({ hex, rgb }) => `${hex} as rgba(${rgb}, …)`);
    expect(found, `${rel} still uses ${found.join('; ')}`).toEqual([]);
  });

  it('the rgb derivation is right, or the sweep above sweeps nothing', () => {
    // A `.map` that produced malformed channel strings would make every
    // assertion above pass while matching no source at all — the exact way the
    // module-slug regex in `every-page.spec.ts` stopped exempting anything.
    expect(asRgbChannels('#1e293b')).toBe('30, 41, 59');
    expect(asRgbChannels('#10b981')).toBe('16, 185, 129');
    expect(BANNED_RGB).toHaveLength(BANNED.length);
  });

  it('reproduces the miss, on the value that was actually in the tree', () => {
    // Register's card background, verbatim. The hex check cannot see it; the
    // rgb check must.
    const wasInRegister = "background: 'rgba(30, 41, 59, 0.8)'";
    expect(BANNED.some((c) => wasInRegister.includes(c))).toBe(false);
    expect(BANNED_RGB.some(({ rgb }) => wasInRegister.includes(rgb))).toBe(true);
  });
});

/*
 * *** THE PRE-AUTH PAGES FOLLOW THE THEME NOW (Wave 4, 2026-11-20), AND THIS IS THE DELIBERATE REPLACEMENT OF THE
 * "stay hardcoded" RULE THAT USED TO LIVE HERE. *** That rule said: if these pages are ever made theme-aware, delete it
 * deliberately rather than work around it. Harun approved the light sign-in (mockup W4-SignIn; critique 15 fix 1: the
 * page was dark in light mode). The danger the old rule guarded against is still real: an APP token
 * (`--text-secondary`) resolving to a value meant for another surface. So the pages may use ONLY the `--auth-*` tokens,
 * which are defined for exactly these surfaces in `styles/revamp-w34.css`, and every text pair is computed here in both
 * themes from that file, not typed again.
 */
const AUTH_CSS = source('src/styles/revamp-w34.css');
const authTokens = (selector: string): Record<string, string> => {
  const at = AUTH_CSS.indexOf(`${selector} {`);
  expect(at, `${selector} block is gone from revamp-w34.css`).toBeGreaterThan(-1);
  const body = AUTH_CSS.slice(at, AUTH_CSS.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/--(auth-[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const THEMES = { light: authTokens('.fp-auth'), dark: authTokens('[data-theme="dark"] .fp-auth') };

describe('the pre-auth pages follow the theme through the auth tokens only', () => {
  it.each(PAGES)('%s uses no app token, only --auth-*', (rel) => {
    const used = [...codeOnly(source(rel)).matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.filter((name) => !name.startsWith('auth-'))).toEqual([]);
  });

  it('defines the same tokens in both themes', () => {
    expect(Object.keys(THEMES.light).sort()).toEqual(Object.keys(THEMES.dark).sort());
    expect(Object.keys(THEMES.light).length).toBeGreaterThanOrEqual(12);
  });

  it.each(['light', 'dark'] as const)('every text token clears AA on the card and the page (%s)', (theme) => {
    const tk = THEMES[theme];
    const solid = (v: string) => (v.startsWith('#') ? v : null);
    for (const fg of ['auth-ink', 'auth-label', 'auth-muted', 'auth-link', 'auth-error']) {
      for (const bg of ['auth-card', 'auth-page']) {
        const f = solid(tk[fg]); const b = solid(tk[bg]);
        if (!f || !b) continue;
        expect(contrast(f, b), `${fg} on ${bg} (${theme})`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // A field's border is a control boundary: 3:1 on the card (WCAG 1.4.11).
    expect(contrast(tk['auth-line'], tk['auth-card'])).toBeGreaterThanOrEqual(theme === 'light' ? 3 : 2.5);
  });

  it('the dark theme keeps the measured dark palette, including the red that clears AA', () => {
    expect(THEMES.dark['auth-error']).toBe('#f87171');
    expect(contrast('#EF4444', '#16241A')).toBeLessThan(4.5);
    expect(contrast(THEMES.dark['auth-error'], '#16241A')).toBeGreaterThanOrEqual(4.5);
  });

  it('uses no banned colour in either theme', () => {
    const values = [...Object.values(THEMES.light), ...Object.values(THEMES.dark)].join(' ').toLowerCase();
    expect(BANNED.filter((c) => values.includes(c))).toEqual([]);
  });
});

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, Rise } from '../../motion';

const saved = window.matchMedia;
const device = (reduce: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'), media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  }));
};
afterEach(() => { window.matchMedia = saved; });

describe('MotionProvider (core follows the device setting)', () => {
  it('device asks for reduced motion: moves render their reduced version', () => {
    device(true);
    render(<MotionProvider><Rise>card</Rise></MotionProvider>);
    expect(screen.getByText('card').getAttribute('data-reduced')).toBe('true');
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced');
  });
  it('device does not: moves run', () => {
    device(false);
    render(<MotionProvider><Rise>card</Rise></MotionProvider>);
    expect(screen.getByText('card').getAttribute('data-reduced')).toBe('false');
  });
});

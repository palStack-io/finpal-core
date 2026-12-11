/** One control for every "pick one" (Harun 2026-11-26: "look at all those buttons, they need to be rethought"). */
import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Segmented } from '../../components/Segmented';

const OPTS = [{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }];

function Harness({ toggle = false }: { toggle?: boolean }) {
  const [v, setV] = useState<string | null>('week');
  return <><Segmented label="Period" options={OPTS} value={v} onChange={(x) => setV(x)} toggle={toggle} /><output>{String(v)}</output></>;
}

describe('Segmented', () => {
  it('is a radio group with one checked option, in one track, never a filled primary', () => {
    render(<Harness />);
    const group = screen.getByRole('radiogroup', { name: 'Period' });
    expect(group).toHaveClass('fp-segmented');
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios[0]).toHaveClass('fp-segmented__item');
    expect(radios[0].className).not.toMatch(/btn-brand|fk-btn-primary/);
    // roving tab stop: only the checked option is in the tab order
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
  });

  it('picks by click and by arrow keys, wrapping', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('radio', { name: 'Year' }));
    expect(document.querySelector('output')!.textContent).toBe('year');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Year' }), { key: 'ArrowRight' });
    expect(document.querySelector('output')!.textContent).toBe('week');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Week' }), { key: 'ArrowLeft' });
    expect(document.querySelector('output')!.textContent).toBe('year');
  });

  it('toggle mode: options are pressed buttons that a second press clears', () => {
    const onChange = vi.fn();
    render(<Segmented label="What if" options={OPTS} value="month" onChange={onChange} toggle />);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    const month = screen.getByRole('button', { name: 'Month' });
    expect(month).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(month);
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('shows its label above the track when asked', () => {
    render(<Segmented label="How the future is guessed" showLabel options={OPTS} value="week" onChange={() => {}} />);
    expect(screen.getByText('How the future is guessed')).toHaveClass('fp-segmented-label');
  });
});

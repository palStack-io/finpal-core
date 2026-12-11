import React, { useRef } from 'react';

export interface SegmentedOption<V extends string | number> { value: V; label: React.ReactNode; testId?: string }

interface Props<V extends string | number> {
  /** The group's name, read by screen readers; shown above the track with `showLabel`. */
  label: string;
  showLabel?: boolean;
  options: SegmentedOption<V>[];
  value: V | null;
  onChange: (value: V | null) => void;
  /** Toggle mode: each option is a pressed/unpressed button and a second press clears it (a "what if" you can turn off). */
  toggle?: boolean;
  testId?: string;
  className?: string;
  disabled?: boolean;
}

/**
 * The one control for "pick one" in finPal (Harun 2026-11-26: "look at all those buttons, they need to be rethought").
 * The options sit in ONE neutral track; the chosen one is raised (card colour, bold, a thin area-colour edge). Never a
 * green fill: green is the page's one main action, and a choice must not look like an action.
 * Radio semantics (arrow keys move and pick, one tab stop) unless `toggle`, which is pressed buttons.
 * CSS `.fp-segmented*` in `styles/revamp.css`; the older `.fp-seg`, `.fk-seg` and `.fp-ip-seg` are styled to match.
 */
export function Segmented<V extends string | number>({ label, showLabel, options, value, onChange, toggle, testId, className, disabled }: Props<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = options.findIndex((o) => o.value === value);
  const move = (from: number, step: number) => {
    const next = (from + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  const track = (
    <div className={["fp-segmented", className].filter(Boolean).join(" ")} role={toggle ? 'group' : 'radiogroup'} aria-label={label}
      data-testid={testId}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button key={String(o.value)} ref={(el) => { refs.current[i] = el; }} type="button" disabled={disabled}
            className="fp-segmented__item" data-testid={o.testId}
            {...(toggle
              ? { 'aria-pressed': on, onClick: () => onChange(on ? null : o.value) }
              : {
                role: 'radio', 'aria-checked': on, tabIndex: on || (current < 0 && i === 0) ? 0 : -1,
                onClick: () => onChange(o.value),
                onKeyDown: (e: React.KeyboardEvent) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1); }
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1); }
                },
              })}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
  if (!showLabel) return track;
  return <div className="fp-segmented-field"><span className="fp-segmented-label" aria-hidden="true">{label}</span>{track}</div>;
}

export default Segmented;

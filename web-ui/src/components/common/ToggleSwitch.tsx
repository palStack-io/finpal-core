import React from 'react';

/**
 * The one on/off switch in Settings: a real `<button role="switch">` (keyboard, name and state for assistive tech),
 * drawn as a 44×24 pill inside a 44×44 hit area. Extracted 2026-11-20 from Settings > Modules' card so "Learn as you
 * go" renders with the same control (UX audit P1-8: it was a 22×22 checkbox beside pill toggles).
 *
 * Shows what it is given and nothing else: callers save first and pass the accepted value (no optimistic flip).
 * Motion uses the hover duration token (--dur-hover) and the house ease, so there is no millisecond literal here.
 */
export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  busy?: boolean;
  'aria-label': string;
  'aria-describedby'?: string;
}> = ({ checked, onChange, busy = false, ...aria }) => (
  <button
    type="button"
    role="switch"
    data-toggle="switch"
    aria-checked={checked}
    aria-busy={busy || undefined}
    {...aria}
    onClick={() => { if (!busy) onChange(!checked); }}
    disabled={busy}
    style={{
      minWidth: 44, minHeight: 44, padding: 0, border: 'none', background: 'none', flexShrink: 0,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1,
    }}
  >
    <span aria-hidden="true" style={{
      width: 44, height: 24, borderRadius: 12, position: 'relative', display: 'block',
      background: checked ? 'var(--g500)' : 'var(--border-light)',
      transition: 'background var(--dur-hover) var(--ease-out)',
    }}>
      <span style={{
        position: 'absolute', top: 3, left: checked ? 23 : 3, width: 18, height: 18, borderRadius: '50%',
        background: '#fff', transition: 'left var(--dur-hover) var(--ease-out)',
      }} />
    </span>
  </button>
);

export default ToggleSwitch;

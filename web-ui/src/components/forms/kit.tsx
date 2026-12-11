import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Form kit pieces (2026-11-18 wave). Add transaction wrote these inline; every other
 * add or edit form uses them from here so the pattern stays one pattern:
 * essentials as grouped rows, the rest under More options, Cancel + one flat primary
 * pinned at the bottom. Styles are the `.fk-*` rules in styles/finpal-theme.css.
 */

export const FkRows: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="fk-rows">{children}</div>
);

export const FkRow: React.FC<{
  icon?: React.ReactNode;
  green?: boolean;
  label?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
}> = ({ icon, green, label, htmlFor, children }) => (
  <div className="fk-row">
    {icon && <span className={`fk-row-icon${green ? ' is-green' : ''}`} aria-hidden="true">{icon}</span>}
    {label && <label htmlFor={htmlFor} className="fk-row-label">{label}</label>}
    {children}
  </div>
);

export const FkAmount: React.FC<{
  id: string;
  label: React.ReactNode;
  currency?: string;
  children: React.ReactNode;
}> = ({ id, label, currency, children }) => (
  <div className="fk-amount">
    <label htmlFor={id} className="fk-amount-label">{label}</label>
    <div className="fk-amount-row">
      {currency && <span className="fk-amount-cur" aria-hidden="true">{currency}</span>}
      {children}
    </div>
  </div>
);

export function FkMore({
  id, title, summary, defaultOpen = false, children,
}: {
  id: string;
  title: React.ReactNode;
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="fk-more">
      <button type="button" className="fk-more-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <span className="fk-more-title">{title}</span>
        {!open && summary && <span className="fk-more-summary">{summary}</span>}
        <ChevronDown size={16} className={`fk-more-chevron${open ? ' is-open' : ''}`} aria-hidden="true" />
      </button>
      {open && <div id={id} className="fk-more-panel">{children}</div>}
    </div>
  );
}

export const FkActions: React.FC<{
  cancelLabel: React.ReactNode;
  onCancel: () => void;
  submitLabel: React.ReactNode;
  busy?: boolean;
  /** For a modal without the panel's 24px padding: actions sit at the end, not pinned into the padding. */
  inline?: boolean;
}> = ({ cancelLabel, onCancel, submitLabel, busy, inline }) => (
  <div className={`fk-actions${inline ? ' is-inline' : ''}`}>
    <button type="button" className="fk-btn fk-btn-secondary" onClick={onCancel}>{cancelLabel}</button>
    <button type="submit" className="fk-btn fk-btn-primary" disabled={busy}>{submitLabel}</button>
  </div>
);

/** Choices as tiles (radio semantics): for a small set that decides what the rest of the form shows. */
export function FkTiles<T extends string>({
  name, label, options, value, onChange,
}: {
  name: string;
  label: React.ReactNode;
  options: { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="fk-tiles-fs">
      <legend className="fk-amount-label">{label}</legend>
      <div className="fk-tiles">
        {options.map((o) => (
          <label key={o.value} className={`fk-tile${value === o.value ? ' is-on' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

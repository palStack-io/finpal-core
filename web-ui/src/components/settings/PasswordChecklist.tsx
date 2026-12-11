import React from 'react';
import { Check, Circle } from 'lucide-react';

/**
 * What makes a strong password, ticking as the person types (Settings revamp, Wave 3, 2026-11-20; critique fix 1: the
 * old blue info box was off the palette and failed contrast). Ink, not blue; a tick is drawn AND said ("met"), never
 * colour alone. Only the length is required by the form (`handlePasswordChange`); the other three are advice, and the
 * list says so.
 */
export interface PasswordCheck { key: 'length' | 'cases' | 'number' | 'symbol'; met: boolean; required: boolean }

export const passwordChecks = (pw: string): PasswordCheck[] => [
  { key: 'length', met: pw.length >= 8, required: true },
  { key: 'cases', met: /[a-z]/.test(pw) && /[A-Z]/.test(pw), required: false },
  { key: 'number', met: /\d/.test(pw), required: false },
  { key: 'symbol', met: /[^A-Za-z0-9]/.test(pw), required: false },
];

const LABEL: Record<PasswordCheck['key'], string> = {
  length: 'At least 8 characters long',
  cases: 'Contains uppercase and lowercase letters',
  number: 'Includes at least one number',
  symbol: 'Has at least one special character',
};

export const PasswordChecklist: React.FC<{ password: string; id?: string }> = ({ password, id }) => (
  <div className="fp-pw-checks" id={id} data-testid="password-checklist">
    <p className="fp-pw-checks__title">A strong password has:</p>
    <ul>
      {passwordChecks(password).map((c) => (
        <li key={c.key} className={c.met ? 'is-met' : undefined} data-met={c.met || undefined}>
          {c.met ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
          <span>{LABEL[c.key]}</span>
          <span className="sr-only">{c.met ? 'met' : 'not yet'}</span>
          {c.required && <span className="fp-pw-checks__req">required</span>}
        </li>
      ))}
    </ul>
  </div>
);

export default PasswordChecklist;

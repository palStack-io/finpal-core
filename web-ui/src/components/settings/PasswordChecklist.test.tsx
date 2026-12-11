import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PasswordChecklist, passwordChecks } from './PasswordChecklist';

describe('the password checklist', () => {
  it('ticks each check from the typed password, and only length is required', () => {
    expect(passwordChecks('abc').map((c) => c.met)).toEqual([false, false, false, false]);
    expect(passwordChecks('Abcdefg1!').map((c) => c.met)).toEqual([true, true, true, true]);
    expect(passwordChecks('').filter((c) => c.required).map((c) => c.key)).toEqual(['length']);
  });

  it('says met or not yet in words, never by colour alone', () => {
    render(<PasswordChecklist password="abcdefgh" />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('met');
    expect(items[1]).toHaveTextContent('not yet');
  });
});

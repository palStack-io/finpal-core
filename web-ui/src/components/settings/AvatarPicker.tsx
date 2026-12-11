import React from 'react';

/**
 * The profile picture choice (back 2026-11-21, Harun: "bring back the emoji"). A person picks an emoji, or none and
 * the app shows their initials. Stored as `user.profile_emoji` ('' for initials). The emoji are the person's own
 * picture, not our copy, so the "no emoji in our UI" rule does not apply to them.
 */
export const AVATAR_EMOJIS = [
  '😊', '😎', '🤓', '🦊', '🐱', '🐶', '🦁', '🐼',
  '🦄', '🐉', '🌟', '🔥', '💎', '🎯', '🚀', '💰',
  '🌈', '🎨', '🎵', '🏆', '⚡', '🍀', '🌺', '🦋',
];

const initialsOf = (name: string) =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '·';

export const AvatarPicker: React.FC<{ value: string; name: string; onChange: (v: string) => void }> = ({ value, name, onChange }) => {
  const choice = (v: string, label: string, glyph: React.ReactNode, extra = '') => (
    <button key={v || 'initials'} type="button" role="radio" aria-checked={value === v} aria-label={label}
      className={(value === v ? 'fp-avatar-pick__opt is-on' : 'fp-avatar-pick__opt') + extra} onClick={() => onChange(v)}>
      {glyph}
    </button>
  );
  return (
    <fieldset className="fp-avatar-pick" data-testid="avatar-picker">
      <legend className="fp-avatar-pick__legend">Your emoji</legend>
      <p className="fp-avatar-pick__hint">Pick an emoji to use as your picture</p>
      <div className="fp-avatar-pick__now">
        <span className="user-avatar fp-avatar-pick__preview" aria-hidden="true">{value || initialsOf(name)}</span>
      </div>
      <div className="fp-avatar-pick__grid" role="radiogroup" aria-label="Your emoji">
        {choice('', 'Use my initials', <span className="fp-avatar-pick__ini">{initialsOf(name)}</span>)}
        {AVATAR_EMOJIS.map((e) => choice(e, e, <span aria-hidden="true">{e}</span>))}
      </div>
    </fieldset>
  );
};

export default AvatarPicker;

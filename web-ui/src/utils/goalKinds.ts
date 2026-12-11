/**
 * The four goals a person actually sets, and the three the server stores.
 *
 * *** THE CREATE FORM NEVER EXPOSED `kind` AT ALL — IT DEFAULTED TO
 * `savings`. *** So every goal anybody has made through the UI is a savings
 * goal as far as the payload is concerned, including the ones paying a card
 * off. The arithmetic survived that because `direction` is DERIVED from the
 * amounts (see `Goal.kind`'s own comment), which is exactly why nobody
 * noticed.
 *
 * *** FOUR CHOICES, THREE STORED VALUES, AND THE COLLAPSE IS DELIBERATE. ***
 * `GOAL_KINDS` on the server is `['payoff', 'savings', 'custom']`, validated
 * with `OneOf`. An emergency fund and a sinking fund are both `savings`, so
 * AFTER CREATION finPal cannot tell them apart. That is a real limitation and
 * it is the cheap one: the difference only decides which calculator helps you
 * pick a target, and nothing downstream acts on it. Adding two enum values
 * would mean a server change plus every reader of `kind` learning them, to
 * preserve a distinction no code consults.
 *
 * *** BYTE-IDENTICAL IN `web-ui/src/utils/` AND `mobile/src/utils/`. *** Two
 * clients offering different goal kinds is D-101 in a dropdown. A test diffs
 * the files; `peakCopy.ts` and `badgeGlyph.ts` are kept the same way.
 */

/** What the user picks. NOT what goes on the wire. */
export type GoalKindChoice = 'payoff' | 'buffer' | 'sinking' | 'wedding' | 'travel' | 'home' | 'purchase' | 'invest' | 'education' | 'other';

/** What the server stores. `schemas/input_schemas.py: GOAL_KINDS`. */
export type StoredGoalKind = 'payoff' | 'savings' | 'custom';

export interface GoalKindOption {
  value: GoalKindChoice;
  label: string;
  /** One line under the picker saying what choosing this will do. */
  hint: string;
  stored: StoredGoalKind;
  /** A name to start the goal with when the name field is still empty (the person can change it). */
  suggestedName?: string;
}

export const GOAL_KIND_OPTIONS: GoalKindOption[] = [
  {
    value: 'payoff',
    get label() { return 'Debt paydown' },
    get hint() { return 'Clearing a card or a loan. finPal will show what it costs you and how long it takes.'; },
    stored: 'payoff',
  },
  {
    value: 'buffer',
    get label() { return 'Emergency fund' },
    get hint() { return 'Money for the month something goes wrong. finPal works out what three or six months of your essentials would cost.'; },
    stored: 'savings',
  },
  {
    value: 'sinking',
    get label() { return 'Bills that are not monthly' },
    get hint() { return 'Car tax, renewals, presents in December. finPal adds up last year’s and divides by twelve.'; },
    stored: 'savings',
  },
  /* Life goals (Harun 2026-11-21: "a user might wanna save for a wedding, some might wanna invest for the future"). All
     accumulate, so they store as `savings` like the buffer and sinking choices: no server change, and the name and hint
     are what differ. */
  {
    value: 'wedding',
    get label() { return 'A wedding' },
    get hint() { return 'Save toward the day, a little each month, so it is paid for when it comes.'; },
    get suggestedName() { return 'Our wedding'; },
    stored: 'savings',
  },
  {
    value: 'travel',
    get label() { return 'Travel' },
    get hint() { return 'A trip you can see coming: set the date and the cost, and finPal shows the monthly amount.'; },
    get suggestedName() { return 'A trip'; },
    stored: 'savings',
  },
  {
    value: 'home',
    get label() { return 'A home' },
    get hint() { return 'A deposit or a move: link the account you save it in, and the climb follows the balance.'; },
    get suggestedName() { return 'Home deposit'; },
    stored: 'savings',
  },
  {
    value: 'purchase',
    get label() { return 'A big purchase' },
    get hint() { return 'A car, a laptop, a sofa: pay for it from savings instead of a card.'; },
    get suggestedName() { return 'A big purchase'; },
    stored: 'savings',
  },
  {
    value: 'invest',
    get label() { return 'Investing for the future' },
    get hint() { return 'Money you are putting to work for years: link the investment account and watch it grow.'; },
    get suggestedName() { return 'Investing for the future'; },
    stored: 'savings',
  },
  {
    value: 'education',
    get label() { return 'Education' },
    get hint() { return 'A course, a degree or a child\'s school costs, saved for ahead of time.'; },
    get suggestedName() { return 'Education'; },
    stored: 'savings',
  },
  {
    value: 'other',
    get label() { return 'Something else' },
    get hint() { return 'Name it and set a target yourself.' },
    stored: 'custom',
  },
];

/** `GoalKindChoice` -> the value the API accepts. */
export const storedKind = (choice: GoalKindChoice): StoredGoalKind =>
  GOAL_KIND_OPTIONS.find((o) => o.value === choice)?.stored ?? 'custom';

/**
 * A suggestion's `kind` -> the choice to preselect.
 *
 * *** `suggest.py` SENDS THE STORED KIND, WHICH IS LOSSY IN EXACTLY ONE
 * PLACE. *** Both savings suggestions arrive as `'savings'`, so the CHECK
 * name is what distinguishes them — `has_non_monthly_spending` is the sinking
 * fund and everything else savings-shaped is the buffer. Keyed on the check
 * rather than on the headline, because a headline is copy somebody will
 * reword and a check name is an identifier.
 */
export const choiceForSuggestion = (
  kind: string, check: string,
): GoalKindChoice => {
  if (kind === 'payoff') return 'payoff';
  if (check === 'has_non_monthly_spending') return 'sinking';
  return 'buffer';
};

/**
 * Percentages are shown as whole numbers (voice rules 6 and 9).
 *
 * "58.6%" and "+63.39%" ask the reader to hold a decimal that means nothing to the decision in front of them,
 * and a long decimal reads as more certain than the figure underneath it is. Warmth never pads a number
 * (rule 9), and precision the data does not have is a kind of padding. Exports keep their decimals.
 */
export const wholePercent = (value: number): string => `${Math.round(value)}%`;

/** `+12%` / `-5%` / `0%`. A sign only when there is a direction to name. */
export const signedWholePercent = (value: number): string => {
  const n = Math.round(value);
  return `${n > 0 ? '+' : ''}${n}%`;
};

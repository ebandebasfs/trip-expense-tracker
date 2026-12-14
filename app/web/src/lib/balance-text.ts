// Balance wording for the web app (F5.R4, F5.R5, F5.AC4). The amount comes from formatCents, so it
// always has two decimals and uses integer arithmetic only.

import { formatCents } from './money';

/**
 * Writes one person's balance as a sentence. A positive balance is "is owed", a negative one is
 * "owes" with the absolute amount, and zero is "is even" with no amount.
 * Throws a RangeError (from formatCents) for anything that is not a safe whole number of cents.
 */
export function balanceText(name: string, balanceCents: number): string {
  if (balanceCents > 0) {
    return `${name} is owed ${formatCents(balanceCents)}`;
  }
  if (balanceCents < 0) {
    return `${name} owes ${formatCents(Math.abs(balanceCents))}`;
  }
  if (!Number.isSafeInteger(balanceCents)) {
    throw new RangeError('balanceText needs a whole number of cents');
  }
  return `${name} is even`;
}

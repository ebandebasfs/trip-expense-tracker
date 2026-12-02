import { sortNewestFirst } from './trip-rules';

export const DESCRIPTION_MAX_LENGTH = 100;
export const AMOUNT_MAX_CENTS = 100000000; // 1,000,000.00

export type DescriptionError = 'description_required' | 'description_too_long';

export type AmountError =
  | 'amount_required'
  | 'amount_invalid'
  | 'amount_too_many_decimals'
  | 'amount_not_positive'
  | 'amount_too_large';

export type ParseAmountResult = { cents: number } | { error: AmountError };

// Accepted shapes after the optional leading "-": digits, digits.digits, .digits, digits.
const AMOUNT_FORM = /^(\d+|\d+\.\d*|\.\d+)$/;

/**
 * Checks an expense description (F4.R2).
 * Leading and trailing spaces are trimmed before the check. Length counts Unicode code points.
 * Returns the error code, or null when the description is accepted.
 */
export function checkDescription(description: string): DescriptionError | null {
  const trimmed = description.trim();
  if (trimmed.length === 0) {
    return 'description_required';
  }
  if ([...trimmed].length > DESCRIPTION_MAX_LENGTH) {
    return 'description_too_long';
  }
  return null;
}

/**
 * Parses an amount typed as text into whole cents (F4.R3).
 * Uses string and integer work only, so no floating-point value is created.
 * Returns { cents } when valid, or { error } with the code to show.
 */
export function parseAmount(text: string): ParseAmountResult {
  if (text.length === 0) {
    return { error: 'amount_required' };
  }

  if (text.startsWith('-')) {
    const rest = text.slice(1);
    if (AMOUNT_FORM.test(rest)) {
      return { error: 'amount_not_positive' };
    }
    return { error: 'amount_invalid' };
  }

  if (!AMOUNT_FORM.test(text)) {
    return { error: 'amount_invalid' };
  }

  const dot = text.indexOf('.');
  const whole = dot === -1 ? text : text.slice(0, dot);
  const fraction = dot === -1 ? '' : text.slice(dot + 1);

  if (fraction.length > 2) {
    return { error: 'amount_too_many_decimals' };
  }

  // Drop leading zeros. Anything with more than 7 whole digits is above 1,000,000.
  const wholeDigits = whole.replace(/^0+/, '');
  if (wholeDigits.length > 7) {
    return { error: 'amount_too_large' };
  }

  const cents = Number(wholeDigits || '0') * 100 + Number(fraction.padEnd(2, '0'));

  if (cents === 0) {
    return { error: 'amount_not_positive' };
  }
  if (cents > AMOUNT_MAX_CENTS) {
    return { error: 'amount_too_large' };
  }
  return { cents };
}

/**
 * Returns a copy of the expenses ordered by creation time, newest added first,
 * with ties broken by ID, descending (F4.R7). Same tie rule as the trip list (F2.R6).
 */
export function sortExpensesNewestFirst<T extends { id: string; createdAt: Date }>(
  expenses: readonly T[],
): T[] {
  return sortNewestFirst(expenses);
}

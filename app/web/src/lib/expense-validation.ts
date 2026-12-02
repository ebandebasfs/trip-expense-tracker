// Client-side checks for fast feedback (F4 spec, description and amount rules). They mirror the API
// rules and codes in F4.R2 and F4.R3. The server result always wins.

export const DESCRIPTION_MAX_LENGTH = 100;
/** 1,000,000.00 in cents (F4.R3). */
export const AMOUNT_MAX_CENTS = 100000000;

export const DESCRIPTION_REQUIRED_MESSAGE = 'Enter a description.';
export const DESCRIPTION_TOO_LONG_MESSAGE = 'Descriptions can be up to 100 characters.';
export const AMOUNT_REQUIRED_MESSAGE = 'Enter an amount.';
export const AMOUNT_INVALID_MESSAGE = 'Enter an amount like 12.50.';
export const AMOUNT_NOT_POSITIVE_MESSAGE = 'The amount must be more than zero.';
export const AMOUNT_TOO_LARGE_MESSAGE = 'The amount can be up to 1,000,000.00.';
export const AMOUNT_TOO_MANY_DECIMALS_MESSAGE = 'Use at most two decimal places, like 12.50.';

/** The fields of the add form that these rules check. */
export type ExpenseField = 'description' | 'amount';

/** A failed check. `code` is the API's error code for the same problem (F4.R2, F4.R3). */
export interface ExpenseValidationError {
  field: ExpenseField;
  code: string;
  message: string;
}

/** Result of reading an amount: whole cents when valid, or the error to show. */
export type AmountResult =
  | { cents: number; error: null }
  | { cents: null; error: ExpenseValidationError };

/** Trims leading and trailing spaces, as the API does before it checks or saves the description (F4.R2). */
export function normalizeExpenseDescription(description: string): string {
  return description.trim();
}

/**
 * First problem with an expense description (F4.R2), or null. The description is trimmed first.
 * Length counts Unicode code points, not UTF-16 units.
 */
export function validateExpenseDescription(description: string): ExpenseValidationError | null {
  const normalized = normalizeExpenseDescription(description);
  if (normalized.length === 0) {
    return {
      field: 'description',
      code: 'description_required',
      message: DESCRIPTION_REQUIRED_MESSAGE,
    };
  }
  if ([...normalized].length > DESCRIPTION_MAX_LENGTH) {
    return {
      field: 'description',
      code: 'description_too_long',
      message: DESCRIPTION_TOO_LONG_MESSAGE,
    };
  }
  return null;
}

// Optional minus sign, digits before the point, then optionally a point and digits after it.
// Both sides may be empty here; the code below checks that at least one digit is present.
const AMOUNT_SHAPE = /^(-?)(\d*)(?:\.(\d*))?$/;

function amountFailure(code: string, message: string): AmountResult {
  return { cents: null, error: { field: 'amount', code, message } };
}

/**
 * Reads an amount typed as text (F4.R3) into whole cents, with the first problem found.
 * Accepts "12", "12.5", "12.50", ".5" and "12."; it does not accept "1,000.00" or spaces.
 * The arithmetic uses integers only, so no float is ever stored.
 */
export function parseExpenseAmount(amount: string): AmountResult {
  if (amount === '') {
    return amountFailure('amount_required', AMOUNT_REQUIRED_MESSAGE);
  }
  const match = AMOUNT_SHAPE.exec(amount);
  if (match === null) {
    return amountFailure('amount_invalid', AMOUNT_INVALID_MESSAGE);
  }
  const [, sign, wholeDigits, fractionDigits = ''] = match;
  if (wholeDigits === '' && fractionDigits === '') {
    return amountFailure('amount_invalid', AMOUNT_INVALID_MESSAGE);
  }
  if (sign === '-') {
    return amountFailure('amount_not_positive', AMOUNT_NOT_POSITIVE_MESSAGE);
  }
  if (fractionDigits.length > 2) {
    return amountFailure('amount_too_many_decimals', AMOUNT_TOO_MANY_DECIMALS_MESSAGE);
  }

  // More than seven whole digits is above the maximum, so it is never converted to a number.
  const whole = wholeDigits.replace(/^0+/, '');
  if (whole.length > 7) {
    return amountFailure('amount_too_large', AMOUNT_TOO_LARGE_MESSAGE);
  }
  const cents = Number(whole === '' ? '0' : whole) * 100 + Number(fractionDigits.padEnd(2, '0'));
  if (cents === 0) {
    return amountFailure('amount_not_positive', AMOUNT_NOT_POSITIVE_MESSAGE);
  }
  if (cents > AMOUNT_MAX_CENTS) {
    return amountFailure('amount_too_large', AMOUNT_TOO_LARGE_MESSAGE);
  }
  return { cents, error: null };
}

/** First problem with an amount (F4.R3), or null. Use parseExpenseAmount to get the cents too. */
export function validateExpenseAmount(amount: string): ExpenseValidationError | null {
  const result = parseExpenseAmount(amount);
  return result.error;
}

// Money text for the web app (F4.AC16). Money is whole cents everywhere. This turns cents into
// text with two decimals. It uses integer arithmetic only.

/**
 * Writes whole cents as text with two decimals, for example 1250 gives "12.50" and 5 gives "0.05".
 * Throws a RangeError for anything that is not a safe whole number of cents.
 */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('formatCents needs a whole number of cents');
  }
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const remainder = absolute % 100;
  const whole = (absolute - remainder) / 100;
  return `${sign}${whole}.${String(remainder).padStart(2, '0')}`;
}

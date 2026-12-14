/**
 * Input checks for a recorded settle-up payment (F6.R5, F6.R16). Pure domain code: no Nest or Prisma.
 *
 * A payment needs a payer and a payee on the same trip, and they must be different people.
 * The amount is whole cents above zero, never a floating-point number.
 */

export interface PaymentInput {
  payerId: string;
  payeeId: string;
  amountCents: number;
}

export type PaymentInputError = 'invalid_payment';

function isMissingId(id: unknown): boolean {
  return typeof id !== 'string' || id.trim().length === 0;
}

/**
 * Checks a payment before it is recorded.
 * Returns 'invalid_payment' when a required ID is missing or empty, when the payer equals
 * the payee, or when the amount is not a positive safe integer. Otherwise returns the input unchanged.
 */
export function checkPaymentInput(input: PaymentInput): PaymentInput | PaymentInputError {
  if (isMissingId(input.payerId) || isMissingId(input.payeeId)) {
    return 'invalid_payment';
  }
  if (input.payerId === input.payeeId) {
    return 'invalid_payment';
  }
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    return 'invalid_payment';
  }
  return input;
}

import type { BalanceSourceRecord } from '../balances/balance.repository';

/** The payment as entered, after the input checks in the service (F6.R5, F6.R16). */
export interface PaymentDraft {
  payerId: string;
  payeeId: string;
  amountCents: number;
}

/** A saved settle-up payment (F6.R5). */
export interface PaymentRecord {
  id: string;
  tripId: string;
  payerId: string;
  payeeId: string;
  amountCents: number;
  /** UTC, set on insert. */
  createdAt: Date;
}

/**
 * The check run inside the record transaction, on the ledger read in that transaction (F6.R6, F6.R7).
 * 'ok' means the payment may be inserted. The other values stop the insert.
 */
export type PaymentDecision = 'ok' | 'stale_suggestion' | 'invalid_payment';

/** Result of recording a payment. */
export type RecordPaymentResult =
  | { status: 'recorded'; payment: PaymentRecord }
  | { status: 'stale_suggestion' }
  | { status: 'invalid_payment' }
  | { status: 'not_found' };

/** Result of deleting a payment (F6.R10, F6.R14). */
export type DeletePaymentResult = 'removed' | 'trip_not_found' | 'payment_not_found';

export interface PaymentRepository {
  /**
   * Runs decide on the trip's ledger and inserts the payment only when decide returns 'ok'.
   * The check and the insert run in one transaction, so two requests cannot both record the
   * same suggestion (F6.R7). Returns 'not_found' when the trip does not belong to the user.
   * Writes nothing else.
   */
  recordForOwner(
    userId: string,
    tripId: string,
    draft: PaymentDraft,
    decide: (ledger: BalanceSourceRecord) => PaymentDecision,
  ): Promise<RecordPaymentResult>;
  /**
   * Removes the payment only when it is on a trip that belongs to the user (F6.R10, F6.R14).
   * Returns 'trip_not_found' for a trip that is not the user's or does not exist, and
   * 'payment_not_found' for a payment that is missing or on another trip.
   * Changes only the payments table (F6.R17).
   */
  deleteForOwner(userId: string, tripId: string, paymentId: string): Promise<DeletePaymentResult>;
}

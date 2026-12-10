/** A person on a trip, as needed to show balances. */
export interface BalancePersonRecord {
  id: string;
  name: string;
}

/** One participant's share of a saved expense. */
export interface BalanceShareRecord {
  personId: string;
  shareCents: number;
}

/** A saved expense, with the payer's ID and each share. */
export interface BalanceExpenseRecord {
  payerId: string;
  amountCents: number;
  shares: BalanceShareRecord[];
}

/** A saved settle-up payment (F6.R13). */
export interface BalancePaymentRecord {
  id: string;
  payerId: string;
  payeeId: string;
  amountCents: number;
  createdAt: Date;
}

/** The saved data a trip's balances are calculated from (F5.R2, F6.R13). */
export interface BalanceSourceRecord {
  /** People in trip order (createdAt, then id). */
  people: BalancePersonRecord[];
  expenses: BalanceExpenseRecord[];
  /** Payments newest added first (createdAt, then id, both descending). */
  payments: BalancePaymentRecord[];
}

export interface BalanceRepository {
  /**
   * Returns the trip's people and saved expenses, read from one snapshot.
   * Returns null when the trip does not belong to the user, or does not exist.
   * Writes nothing.
   */
  loadForOwner(userId: string, tripId: string): Promise<BalanceSourceRecord | null>;
}

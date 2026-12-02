/** A person on a trip, as needed to check and order expense participants. */
export interface TripPerson {
  id: string;
  name: string;
}

/** One participant's share of an expense, with the person's name. */
export interface ExpenseShareRecord {
  personId: string;
  name: string;
  shareCents: number;
}

/** A saved expense with its payer (name included) and shares (names included). */
export interface ExpenseRecord {
  id: string;
  tripId: string;
  description: string;
  amountCents: number;
  payer: { id: string; name: string };
  /** UTC, set on insert. Sort key for the list (newest first). */
  createdAt: Date;
  shares: ExpenseShareRecord[];
}

/** Input for saving a new expense. Shares are already split and ordered by the service. */
export interface NewExpense {
  description: string;
  amountCents: number;
  payerId: string;
  shares: { personId: string; shareCents: number }[];
}

/** Result of removing an expense. */
export type RemoveExpenseResult = 'removed' | 'not_found';

/** Result of saving an expense when the trip is not the user's. */
export type CreateExpenseResult = ExpenseRecord | 'not_found';

export interface ExpenseRepository {
  /**
   * Returns the trip's people in trip order (createdAt, then id).
   * Returns null when the trip does not belong to the user.
   */
  findTripPeopleForOwner(userId: string, tripId: string): Promise<TripPerson[] | null>;
  /**
   * Saves an expense and its shares on the trip and returns the saved expense,
   * with the payer's and each share's person name filled in.
   * Returns 'not_found' when the trip does not belong to the user.
   */
  createForOwner(userId: string, tripId: string, expense: NewExpense): Promise<CreateExpenseResult>;
  /**
   * Returns the trip's expenses newest added first, with the payer's and each share's
   * person name filled in.
   * Returns null when the trip does not belong to the user.
   */
  listForOwner(userId: string, tripId: string): Promise<ExpenseRecord[] | null>;
  /**
   * Removes the expense and its shares only when the expense is on a trip that belongs to the user.
   * Returns 'not_found' for a missing, foreign or malformed ID.
   */
  deleteForOwner(userId: string, tripId: string, expenseId: string): Promise<RemoveExpenseResult>;
}

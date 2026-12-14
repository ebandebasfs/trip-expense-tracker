/**
 * Balance calculation (F5.R1 to F5.R3, F5.R7). Pure domain code: no Nest or Prisma.
 *
 * A person's balance is what they paid minus their total shares (F5.R1).
 * Each payment adds to the payer's balance and subtracts from the payee's (F6.R13),
 * so the balances still add up to zero (F5.R3).
 * All amounts are integer cents.
 */

export interface BalancePerson {
  id: string;
}

export interface BalanceShare {
  personId: string;
  shareCents: number;
}

export interface BalanceExpense {
  payerId: string;
  amountCents: number;
  shares: BalanceShare[];
}

/** A settle-up payment: the payer hands money to the payee (F6.R13). */
export interface BalancePayment {
  payerId: string;
  payeeId: string;
  amountCents: number;
}

export interface PersonBalance {
  personId: string;
  balanceCents: number;
}

function assertCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer number of cents`);
  }
}

/**
 * Returns one balance per person, in the order the people were given.
 * People with no expenses get zero (F5.R7). Throws if an expense or payment refers to a
 * person who is not in `people`, or if an amount is not an integer.
 */
export function computeBalances(
  people: BalancePerson[],
  expenses: BalanceExpense[],
  payments: BalancePayment[],
): PersonBalance[] {
  const totals = new Map<string, number>();
  for (const person of people) {
    totals.set(person.id, 0);
  }

  const credit = (personId: string, cents: number): void => {
    const current = totals.get(personId);
    if (current === undefined) {
      throw new RangeError(`unknown person in expense: ${personId}`);
    }
    totals.set(personId, current + cents);
  };

  for (const expense of expenses) {
    assertCents(expense.amountCents, 'amountCents');
    credit(expense.payerId, expense.amountCents);
    for (const share of expense.shares) {
      assertCents(share.shareCents, 'shareCents');
      credit(share.personId, -share.shareCents);
    }
  }

  for (const payment of payments) {
    assertCents(payment.amountCents, 'amountCents');
    credit(payment.payerId, payment.amountCents);
    credit(payment.payeeId, -payment.amountCents);
  }

  return people.map((person) => ({
    personId: person.id,
    balanceCents: totals.get(person.id) ?? 0,
  }));
}

/**
 * Returns true when the balances add up to exactly zero (F5.R3).
 * Integer arithmetic only.
 */
export function sumIsZero(balances: Pick<PersonBalance, 'balanceCents'>[]): boolean {
  let total = 0;
  for (const balance of balances) {
    assertCents(balance.balanceCents, 'balanceCents');
    total += balance.balanceCents;
  }
  return total === 0;
}

/**
 * Suggested settle-up payments (F6.R1 to F6.R3). Pure domain code: no Nest or Prisma.
 *
 * Each step takes the person who owes the most and the person who is owed the most,
 * and suggests the smaller of their two amounts from the first to the second (product.md R6).
 * Ties go to the person added to the trip first (F6.R2).
 * All amounts are integer cents.
 */

export interface SettleBalance {
  personId: string;
  balanceCents: number;
}

export interface SuggestedPayment {
  payerId: string;
  payeeId: string;
  amountCents: number;
}

function assertCents(value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError('balance must be a safe integer number of cents');
  }
}

/**
 * Returns the short list of payments that settles the balances, in the order calculated.
 * Balances must be integers that add up to zero. Zero balances are skipped, and every
 * suggested amount is above zero (F6.R3). Throws if the balances do not add up to zero.
 */
export function suggestPayments(balances: SettleBalance[]): SuggestedPayment[] {
  let total = 0;
  for (const balance of balances) {
    assertCents(balance.balanceCents);
    total += balance.balanceCents;
  }
  if (total !== 0) {
    throw new RangeError('balances must add up to zero');
  }

  // Work on copies so the caller's balances are not changed.
  const remaining = balances.map((balance) => ({
    personId: balance.personId,
    balanceCents: balance.balanceCents,
  }));
  const payments: SuggestedPayment[] = [];

  for (;;) {
    // Strict comparisons keep the earliest person in trip order on a tie (F6.R2).
    let debtorIndex = -1;
    let creditorIndex = -1;
    for (let i = 0; i < remaining.length; i++) {
      const cents = remaining[i].balanceCents;
      if (cents < 0 && (debtorIndex === -1 || cents < remaining[debtorIndex].balanceCents)) {
        debtorIndex = i;
      }
      if (cents > 0 && (creditorIndex === -1 || cents > remaining[creditorIndex].balanceCents)) {
        creditorIndex = i;
      }
    }

    if (debtorIndex === -1) {
      break;
    }
    if (creditorIndex === -1) {
      throw new RangeError('balances must add up to zero');
    }

    const debtor = remaining[debtorIndex];
    const creditor = remaining[creditorIndex];
    const amountCents = Math.min(-debtor.balanceCents, creditor.balanceCents);
    debtor.balanceCents += amountCents;
    creditor.balanceCents -= amountCents;

    payments.push({
      payerId: debtor.personId,
      payeeId: creditor.personId,
      amountCents,
    });
  }

  return payments;
}

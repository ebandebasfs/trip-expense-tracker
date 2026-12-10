import type { Prisma } from '@prisma/client';
import type { BalanceSourceRecord } from './balance.repository';

/**
 * Reads a trip's people, expenses and payments for its owner, inside the caller's transaction.
 * The trip is found by ID and userId together, and every child query filters on the trip with
 * the owner too, so another user's trip is never matched. A malformed ID matches no row.
 * Returns null when the trip is not the owner's or does not exist. Writes nothing.
 *
 * Used by the balance repository (F5, F6.R13) and the payment repository (F6.T6), so the
 * ledger has one owner filter and one snapshot query.
 */
export async function readLedgerForOwner(
  tx: Prisma.TransactionClient,
  userId: string,
  tripId: string,
): Promise<BalanceSourceRecord | null> {
  // Owner check: the trip is found by id and userId together.
  const trip = await tx.trip.findFirst({
    where: { id: tripId, userId },
    select: { id: true },
  });
  if (!trip) {
    return null;
  }
  const people = await tx.person.findMany({
    where: { tripId, trip: { userId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
  const expenses = await tx.expense.findMany({
    where: { tripId, trip: { userId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      payerId: true,
      amountCents: true,
      shares: { select: { personId: true, shareCents: true } },
    },
  });
  const payments = await tx.payment.findMany({
    where: { tripId, trip: { userId } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, payerId: true, payeeId: true, amountCents: true, createdAt: true },
  });
  return { people, expenses, payments };
}

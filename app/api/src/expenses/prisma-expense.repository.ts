import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  type CreateExpenseResult,
  type ExpenseRecord,
  type ExpenseRepository,
  type NewExpense,
  type RemoveExpenseResult,
  type TripPerson,
} from './expense.repository';

const EXPENSE_SELECT = {
  id: true,
  tripId: true,
  description: true,
  amountCents: true,
  createdAt: true,
  payer: { select: { id: true, name: true } },
  shares: {
    select: { personId: true, shareCents: true, person: { select: { name: true } } },
    orderBy: { person: { createdAt: 'asc' } },
  },
} as const;

type ExpenseRow = Prisma.ExpenseGetPayload<{ select: typeof EXPENSE_SELECT }>;

/** Maps a Prisma row to the repository record. */
function toExpenseRecord(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    tripId: row.tripId,
    description: row.description,
    amountCents: row.amountCents,
    payer: { id: row.payer.id, name: row.payer.name },
    createdAt: row.createdAt,
    shares: row.shares.map((share) => ({
      personId: share.personId,
      name: share.person.name,
      shareCents: share.shareCents,
    })),
  };
}

/**
 * Prisma implementation of ExpenseRepository.
 * Every query reaches the trip through the Expense.trip relation and filters on userId
 * together with the trip ID, so another user's trip or expense is never matched.
 * Uses parameterized calls only. Amounts are integer cents.
 */
@Injectable()
export class PrismaExpenseRepository implements ExpenseRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findTripPeopleForOwner(userId: string, tripId: string): Promise<TripPerson[] | null> {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, userId },
      select: { id: true },
    });
    if (!trip) {
      return null;
    }
    return this.prisma.person.findMany({
      where: { tripId, trip: { userId } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true },
    });
  }

  /**
   * Saves the expense and its shares in one transaction. The owner-scoped trip read runs first.
   * A foreign key failure (for example a person removed after the service read the people)
   * is not caught here. The transaction rolls back and the error is rethrown.
   */
  async createForOwner(
    userId: string,
    tripId: string,
    expense: NewExpense,
  ): Promise<CreateExpenseResult> {
    return this.prisma.$transaction(async (tx) => {
      const trip = await tx.trip.findFirst({
        where: { id: tripId, userId },
        select: { id: true },
      });
      if (!trip) {
        return 'not_found';
      }
      const row = await tx.expense.create({
        data: {
          tripId,
          description: expense.description,
          amountCents: expense.amountCents,
          payerId: expense.payerId,
          shares: {
            create: expense.shares.map((share) => ({
              personId: share.personId,
              shareCents: share.shareCents,
            })),
          },
        },
        select: EXPENSE_SELECT,
      });
      return toExpenseRecord(row);
    });
  }

  async listForOwner(userId: string, tripId: string): Promise<ExpenseRecord[] | null> {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, userId },
      select: { id: true },
    });
    if (!trip) {
      return null;
    }
    const rows = await this.prisma.expense.findMany({
      where: { tripId, trip: { userId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: EXPENSE_SELECT,
    });
    return rows.map(toExpenseRecord);
  }

  /**
   * One owner-scoped deleteMany. The shares are removed by the cascade on expense_shares.
   * deleteMany does not throw when no row matches, so a missing, foreign or malformed ID
   * returns not_found.
   */
  async deleteForOwner(
    userId: string,
    tripId: string,
    expenseId: string,
  ): Promise<RemoveExpenseResult> {
    const deleted = await this.prisma.expense.deleteMany({
      where: { id: expenseId, tripId, trip: { userId } },
    });
    return deleted.count === 0 ? 'not_found' : 'removed';
  }
}

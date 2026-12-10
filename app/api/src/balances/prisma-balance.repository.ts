import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { BalanceRepository, BalanceSourceRecord } from './balance.repository';

/**
 * Prisma implementation of BalanceRepository.
 * The trip, its people, its expenses and their shares are read in one transaction,
 * so they all come from one snapshot. Every read filters on userId together with the
 * trip ID, so another user's trip is never matched. Uses parameterized calls only.
 * Writes nothing.
 */
@Injectable()
export class PrismaBalanceRepository implements BalanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async loadForOwner(userId: string, tripId: string): Promise<BalanceSourceRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      // Owner check: the trip is found by id and userId together. A malformed ID matches no row.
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
      return { people, expenses };
    });
  }
}

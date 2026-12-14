import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { BalanceRepository, BalanceSourceRecord } from './balance.repository';
import { readLedgerForOwner } from './ledger-read';

/**
 * Prisma implementation of BalanceRepository.
 * The owner check, people, expenses, shares and payments are read by readLedgerForOwner in one
 * transaction, so they all come from one snapshot. Every read filters on userId together with
 * the trip ID, so another user's trip is never matched. Uses parameterized calls only.
 * Writes nothing.
 */
@Injectable()
export class PrismaBalanceRepository implements BalanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async loadForOwner(userId: string, tripId: string): Promise<BalanceSourceRecord | null> {
    return this.prisma.$transaction((tx) => readLedgerForOwner(tx, userId, tripId));
  }
}

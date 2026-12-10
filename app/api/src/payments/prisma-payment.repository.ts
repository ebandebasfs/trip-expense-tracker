import { Injectable } from '@nestjs/common';
import type { BalanceSourceRecord } from '../balances/balance.repository';
import { readLedgerForOwner } from '../balances/ledger-read';
import { PrismaService } from '../prisma/prisma.service';
import type {
  DeletePaymentResult,
  PaymentDecision,
  PaymentDraft,
  PaymentRecord,
  PaymentRepository,
  RecordPaymentResult,
} from './payment.repository';

const PAYMENT_SELECT = {
  id: true,
  tripId: true,
  payerId: true,
  payeeId: true,
  amountCents: true,
  createdAt: true,
} as const;

/**
 * Prisma implementation of PaymentRepository.
 * Every query reaches the trip with its userId together with the trip ID, so another user's
 * trip is never matched. A malformed ID matches no row. Uses parameterized calls only.
 */
@Injectable()
export class PrismaPaymentRepository implements PaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records a payment in one transaction (F6.R7). The first statement is a no-op UPDATE of the
   * owner's trip row. It takes SQLite's write lock before the ledger is read, so a second request
   * waits here and then sees the first request's payment. A count of 0 means the trip is not the
   * user's, so it returns not_found. The ledger is then read and decide runs on it. The insert
   * runs only when decide returns 'ok'.
   */
  async recordForOwner(
    userId: string,
    tripId: string,
    draft: PaymentDraft,
    decide: (ledger: BalanceSourceRecord) => PaymentDecision,
  ): Promise<RecordPaymentResult> {
    return this.prisma.$transaction(async (tx): Promise<RecordPaymentResult> => {
      const touched = await tx.$executeRaw`UPDATE "Trip" SET "id" = "id" WHERE "id" = ${tripId} AND "userId" = ${userId}`;
      if (touched === 0) {
        return { status: 'not_found' };
      }
      const ledger = await readLedgerForOwner(tx, userId, tripId);
      if (!ledger) {
        return { status: 'not_found' };
      }
      const decision = decide(ledger);
      if (decision === 'stale_suggestion') {
        return { status: 'stale_suggestion' };
      }
      if (decision === 'invalid_payment') {
        return { status: 'invalid_payment' };
      }
      const payment: PaymentRecord = await tx.payment.create({
        data: {
          tripId,
          payerId: draft.payerId,
          payeeId: draft.payeeId,
          amountCents: draft.amountCents,
        },
        select: PAYMENT_SELECT,
      });
      return { status: 'recorded', payment };
    });
  }

  /**
   * Deletes a payment in one transaction. The first statement is the owner-scoped read of the
   * trip. The second is a deleteMany on the payment ID and trip ID. A count of 0 returns
   * payment_not_found, so a payment on another trip is never removed.
   */
  async deleteForOwner(
    userId: string,
    tripId: string,
    paymentId: string,
  ): Promise<DeletePaymentResult> {
    return this.prisma.$transaction(async (tx): Promise<DeletePaymentResult> => {
      const trip = await tx.trip.findFirst({
        where: { id: tripId, userId },
        select: { id: true },
      });
      if (!trip) {
        return 'trip_not_found';
      }
      // deleteMany does not throw when no row matches, so a malformed or foreign ID returns payment_not_found.
      const deleted = await tx.payment.deleteMany({
        where: { id: paymentId, tripId },
      });
      return deleted.count === 0 ? 'payment_not_found' : 'removed';
    });
  }
}

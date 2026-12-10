import {
  type BalanceExpenseRecord,
  type BalancePaymentRecord,
  type BalancePersonRecord,
  type BalanceRepository,
  type BalanceSourceRecord,
} from '../balances/balance.repository';
import { PaymentError, PaymentsService } from './payments.service';

interface StoredExpense extends BalanceExpenseRecord {
  id: number;
}

interface StoredPayment extends BalancePaymentRecord {
  /** Insert order. Newer payments have a higher number. */
  sequence: number;
}

interface FakeTrip {
  ownerId: string;
  people: BalancePersonRecord[];
  expenses: StoredExpense[];
  payments: StoredPayment[];
}

/**
 * In-memory BalanceRepository. Models trip owners, people in trip order, saved expenses and
 * payments in one store. Returns copies, so the service cannot change the stored data.
 * Payments come back newest added first, as the Prisma read does.
 */
class FakeLedgerRepository implements BalanceRepository {
  readonly trips = new Map<string, FakeTrip>();
  private nextId = 1;

  addTrip(tripId: string, ownerId: string): void {
    this.trips.set(tripId, { ownerId, people: [], expenses: [], payments: [] });
  }

  addPerson(tripId: string, id: string, name: string): void {
    this.tripOrThrow(tripId).people.push({ id, name });
  }

  addExpense(
    tripId: string,
    expense: { payerId: string; amountCents: number; shares: { personId: string; shareCents: number }[] },
  ): void {
    this.tripOrThrow(tripId).expenses.push({
      id: this.nextId++,
      payerId: expense.payerId,
      amountCents: expense.amountCents,
      shares: expense.shares.map((share) => ({ ...share })),
    });
  }

  addPayment(tripId: string, payment: { payerId: string; payeeId: string; amountCents: number }): string {
    const sequence = this.nextId++;
    const id = `pay-${sequence}`;
    this.tripOrThrow(tripId).payments.push({
      id,
      payerId: payment.payerId,
      payeeId: payment.payeeId,
      amountCents: payment.amountCents,
      createdAt: new Date(0),
      sequence,
    });
    return id;
  }

  async loadForOwner(userId: string, tripId: string): Promise<BalanceSourceRecord | null> {
    const trip = this.trips.get(tripId);
    if (trip === undefined || trip.ownerId !== userId) {
      return null;
    }
    const payments = [...trip.payments]
      .sort((a, b) => b.sequence - a.sequence)
      .map(({ sequence: _sequence, ...payment }) => ({ ...payment }));
    return {
      people: trip.people.map((person) => ({ ...person })),
      expenses: trip.expenses.map((expense) => ({
        payerId: expense.payerId,
        amountCents: expense.amountCents,
        shares: expense.shares.map((share) => ({ ...share })),
      })),
      payments,
    };
  }

  private tripOrThrow(tripId: string): FakeTrip {
    const trip = this.trips.get(tripId);
    if (trip === undefined) {
      throw new Error(`no trip ${tripId} in the fake`);
    }
    return trip;
  }
}

const OWNER = 'user-owner';
const TRIP = 'trip-1';

function setup(): { repo: FakeLedgerRepository; service: PaymentsService } {
  const repo = new FakeLedgerRepository();
  repo.addTrip(TRIP, OWNER);
  return { repo, service: new PaymentsService(repo) };
}

describe('PaymentsService.settleUp', () => {
  it('F6.AC11 all-zero balances give an empty suggestions list', async () => {
    const { repo, service } = setup();
    repo.addPerson(TRIP, 'p-a', 'Alex');
    repo.addPerson(TRIP, 'p-b', 'Sam');
    // Alex pays 10.00 and is the only share, so both balances are zero.
    repo.addExpense(TRIP, { payerId: 'p-a', amountCents: 1000, shares: [{ personId: 'p-a', shareCents: 1000 }] });

    const view = await service.settleUp(OWNER, TRIP);

    expect(view.suggestions).toEqual([]);
    expect(view.payments).toEqual([]);
  });

  it('F6.AC11 zero balances give no suggestions, also after the suggested payment is recorded', async () => {
    const { repo, service } = setup();
    repo.addPerson(TRIP, 'p-a', 'Alex');
    repo.addPerson(TRIP, 'p-b', 'Sam');
    // Alex pays 10.00 split equally: Alex is owed 5.00 and Sam owes 5.00.
    repo.addExpense(TRIP, {
      payerId: 'p-a',
      amountCents: 1000,
      shares: [
        { personId: 'p-a', shareCents: 500 },
        { personId: 'p-b', shareCents: 500 },
      ],
    });

    const before = await service.settleUp(OWNER, TRIP);
    expect(before.suggestions).toEqual([
      {
        payer: { id: 'p-b', name: 'Sam' },
        payee: { id: 'p-a', name: 'Alex' },
        amountCents: 500,
      },
    ]);
    expect(before.payments).toEqual([]);

    // Sam pays the suggested 5.00 to Alex. Every balance is now zero.
    const paymentId = repo.addPayment(TRIP, { payerId: 'p-b', payeeId: 'p-a', amountCents: 500 });

    const after = await service.settleUp(OWNER, TRIP);
    expect(after.suggestions).toEqual([]);
    expect(after.payments).toEqual([
      {
        id: paymentId,
        payer: { id: 'p-b', name: 'Sam' },
        payee: { id: 'p-a', name: 'Alex' },
        amountCents: 500,
      },
    ]);
  });

  it('F6.AC12 a trip with no people returns no suggestions and no payments', async () => {
    const { service } = setup();

    const view = await service.settleUp(OWNER, TRIP);

    expect(view).toEqual({ suggestions: [], payments: [] });
  });

  it('F6.AC13 a trip the user does not own throws not_found', async () => {
    const { repo, service } = setup();
    repo.addPerson(TRIP, 'p-a', 'Alex');

    const error = await service.settleUp('user-other', TRIP).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PaymentError);
    expect((error as PaymentError).code).toBe('not_found');
  });

  it('F6.AC13 a trip that does not exist throws not_found', async () => {
    const { service } = setup();

    await expect(service.settleUp(OWNER, 'missing-trip')).rejects.toMatchObject({ code: 'not_found' });
  });
});

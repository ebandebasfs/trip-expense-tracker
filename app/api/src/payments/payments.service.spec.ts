import {
  type BalanceExpenseRecord,
  type BalancePaymentRecord,
  type BalancePersonRecord,
  type BalanceRepository,
  type BalanceSourceRecord,
} from '../balances/balance.repository';
import { computeBalances } from '../domain/balance-rules';
import { type PaymentLogEvent, type PaymentLogger } from './payment-logger';
import {
  type DeletePaymentResult,
  type PaymentDecision,
  type PaymentDraft,
  type PaymentRepository,
  type RecordPaymentResult,
} from './payment.repository';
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
class FakeLedgerRepository implements BalanceRepository, PaymentRepository {
  readonly trips = new Map<string, FakeTrip>();
  /** Number of recordForOwner calls, so tests can check the service stops before the repository. */
  recordCalls = 0;
  /** When set, the next repository call of that kind throws, as a database failure would. */
  failNextRecord = false;
  failNextDelete = false;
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

  /** Payment IDs on a trip, for checking what was saved. */
  paymentIds(tripId: string): string[] {
    return this.tripOrThrow(tripId).payments.map((payment) => payment.id);
  }

  /** Same contract as the Prisma repository: decide runs on the ledger, and the insert runs only on 'ok'. */
  async recordForOwner(
    userId: string,
    tripId: string,
    draft: PaymentDraft,
    decide: (ledger: BalanceSourceRecord) => PaymentDecision,
  ): Promise<RecordPaymentResult> {
    this.recordCalls += 1;
    if (this.failNextRecord) {
      this.failNextRecord = false;
      throw new Error('database unavailable');
    }
    const ledger = await this.loadForOwner(userId, tripId);
    if (ledger === null) {
      return { status: 'not_found' };
    }
    const decision = decide(ledger);
    if (decision === 'stale_suggestion') {
      return { status: 'stale_suggestion' };
    }
    if (decision === 'invalid_payment') {
      return { status: 'invalid_payment' };
    }
    const id = this.addPayment(tripId, draft);
    return {
      status: 'recorded',
      payment: {
        id,
        tripId,
        payerId: draft.payerId,
        payeeId: draft.payeeId,
        amountCents: draft.amountCents,
        createdAt: new Date(0),
      },
    };
  }

  async deleteForOwner(userId: string, tripId: string, paymentId: string): Promise<DeletePaymentResult> {
    if (this.failNextDelete) {
      this.failNextDelete = false;
      throw new Error('database unavailable');
    }
    const trip = this.trips.get(tripId);
    if (trip === undefined || trip.ownerId !== userId) {
      return 'trip_not_found';
    }
    const index = trip.payments.findIndex((payment) => payment.id === paymentId);
    if (index === -1) {
      return 'payment_not_found';
    }
    trip.payments.splice(index, 1);
    return 'removed';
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

/** Fake PaymentLogger that keeps a copy of every event it is given. */
class FakePaymentLogger implements PaymentLogger {
  readonly calls: PaymentLogEvent[] = [];

  log(event: PaymentLogEvent): void {
    this.calls.push({ ...event });
  }
}

function setup(): {
  repo: FakeLedgerRepository;
  logger: FakePaymentLogger;
  service: PaymentsService;
} {
  const repo = new FakeLedgerRepository();
  const logger = new FakePaymentLogger();
  repo.addTrip(TRIP, OWNER);
  return { repo, logger, service: new PaymentsService(repo, repo, logger) };
}

/**
 * Sam pays 20.00 for dinner, split equally. Alex owes Sam 10.00, so the only suggestion is
 * "Alex pays Sam 10.00": payer p-a, payee p-b, 1000 cents.
 */
function addAlexOwesSam(repo: FakeLedgerRepository): void {
  repo.addPerson(TRIP, 'p-a', 'Alex');
  repo.addPerson(TRIP, 'p-b', 'Sam');
  repo.addExpense(TRIP, {
    payerId: 'p-b',
    amountCents: 2000,
    shares: [
      { personId: 'p-a', shareCents: 1000 },
      { personId: 'p-b', shareCents: 1000 },
    ],
  });
}

const ALEX_PAYS_SAM = { payerId: 'p-a', payeeId: 'p-b', amountCents: 1000 };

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

/** Each person's balance from the saved data, using the same domain rule the balances use. */
async function balancesOf(repo: FakeLedgerRepository): Promise<Map<string, number>> {
  const ledger = await repo.loadForOwner(OWNER, TRIP);
  if (ledger === null) {
    throw new Error('test trip is missing');
  }
  const balances = computeBalances(
    ledger.people.map((person) => ({ id: person.id })),
    ledger.expenses,
    ledger.payments,
  );
  return new Map(balances.map((balance) => [balance.personId, balance.balanceCents]));
}

describe('PaymentsService.record', () => {
  it('F6.AC5 marking a current suggestion as paid records it and returns it with names', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);

    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);

    expect(payment).toEqual({
      id: expect.any(String),
      payer: { id: 'p-a', name: 'Alex' },
      payee: { id: 'p-b', name: 'Sam' },
      amountCents: 1000,
    });
    expect(repo.paymentIds(TRIP)).toEqual([payment.id]);
    const view = await service.settleUp(OWNER, TRIP);
    expect(view.payments).toEqual([payment]);
    expect(logger.calls).toEqual([{ action: 'record', userId: OWNER, tripId: TRIP, paymentId: payment.id }]);
  });

  it('F6.AC6 a draft whose amount differs from the suggestion is stale and nothing is recorded', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);

    const error = await service
      .record(OWNER, TRIP, { ...ALEX_PAYS_SAM, amountCents: 999 })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PaymentError);
    expect((error as PaymentError).code).toBe('stale_suggestion');
    expect(repo.paymentIds(TRIP)).toEqual([]);
    expect(logger.calls).toEqual([{ action: 'stale', userId: OWNER, tripId: TRIP }]);
  });

  it('F6.AC6 a draft with the payer and payee swapped is stale and nothing is recorded', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);

    await expect(
      service.record(OWNER, TRIP, { payerId: 'p-b', payeeId: 'p-a', amountCents: 1000 }),
    ).rejects.toMatchObject({ code: 'stale_suggestion' });
    expect(repo.paymentIds(TRIP)).toEqual([]);
  });

  it('F6.AC6 a payer who is not on the trip is invalid_payment and nothing is recorded', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);

    await expect(
      service.record(OWNER, TRIP, { payerId: 'p-missing', payeeId: 'p-b', amountCents: 1000 }),
    ).rejects.toMatchObject({ code: 'invalid_payment' });
    expect(repo.paymentIds(TRIP)).toEqual([]);
    expect(logger.calls).toEqual([]);
  });

  it('F6.AC5 a draft with the payer equal to the payee is rejected before the repository is called', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);

    await expect(
      service.record(OWNER, TRIP, { payerId: 'p-a', payeeId: 'p-a', amountCents: 1000 }),
    ).rejects.toMatchObject({ code: 'invalid_payment' });
    expect(repo.recordCalls).toBe(0);
  });

  it('F6.AC5 a draft with an amount that is not a positive whole number is rejected before the repository is called', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);

    await expect(service.record(OWNER, TRIP, { ...ALEX_PAYS_SAM, amountCents: 10.5 })).rejects.toMatchObject({
      code: 'invalid_payment',
    });
    await expect(service.record(OWNER, TRIP, { ...ALEX_PAYS_SAM, amountCents: 0 })).rejects.toMatchObject({
      code: 'invalid_payment',
    });
    expect(repo.recordCalls).toBe(0);
  });

  it('F6.AC7 the same suggestion recorded twice gives one payment and the second is stale', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);

    const first = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);
    const second = await service.record(OWNER, TRIP, ALEX_PAYS_SAM).catch((caught: unknown) => caught);

    expect(first.amountCents).toBe(1000);
    expect(second).toBeInstanceOf(PaymentError);
    expect((second as PaymentError).code).toBe('stale_suggestion');
    expect(repo.paymentIds(TRIP)).toEqual([first.id]);
  });

  it('F6.AC8 a recorded payment raises the payer balance and lowers the payee balance, and all balances add to zero', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);
    const before = await balancesOf(repo);

    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);

    const after = await balancesOf(repo);
    expect(after.get('p-a')).toBe((before.get('p-a') ?? 0) + payment.amountCents);
    expect(after.get('p-b')).toBe((before.get('p-b') ?? 0) - payment.amountCents);
    expect(after.get('p-a')).toBe(0);
    expect(after.get('p-b')).toBe(0);
    expect([...after.values()].reduce((sum, value) => sum + value, 0)).toBe(0);
  });

  it('F6.AC13 a trip the user does not own is not_found and nothing is recorded', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);

    await expect(service.record('user-other', TRIP, ALEX_PAYS_SAM)).rejects.toMatchObject({ code: 'not_found' });
    expect(repo.paymentIds(TRIP)).toEqual([]);
    expect(logger.calls).toEqual([{ action: 'not_found', userId: 'user-other', tripId: TRIP }]);
  });

  it('F6.AC13 a trip that does not exist is not_found', async () => {
    const { service } = setup();

    await expect(service.record(OWNER, 'missing-trip', ALEX_PAYS_SAM)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('F6.AC15 a repository failure is rethrown, nothing is saved and nothing is logged as recorded', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);
    repo.failNextRecord = true;

    await expect(service.record(OWNER, TRIP, ALEX_PAYS_SAM)).rejects.toThrow('database unavailable');
    expect(repo.paymentIds(TRIP)).toEqual([]);
    expect(logger.calls).toEqual([]);
  });
});

describe('PaymentsService.remove', () => {
  it('F6.AC9 removing a recorded payment deletes it and the suggestion returns', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);
    const suggestionsBefore = (await service.settleUp(OWNER, TRIP)).suggestions;
    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);

    await service.remove(OWNER, TRIP, payment.id);

    expect(repo.paymentIds(TRIP)).toEqual([]);
    const view = await service.settleUp(OWNER, TRIP);
    expect(view.payments).toEqual([]);
    expect(view.suggestions).toEqual(suggestionsBefore);
    expect(logger.calls.at(-1)).toEqual({ action: 'delete', userId: OWNER, tripId: TRIP, paymentId: payment.id });
  });

  it('F6.AC10 deleting a payment that is already gone throws payment_not_found and logs not_found', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);
    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);
    await service.remove(OWNER, TRIP, payment.id);
    logger.calls.length = 0;

    await expect(service.remove(OWNER, TRIP, payment.id)).rejects.toMatchObject({ code: 'payment_not_found' });
    expect(logger.calls).toEqual([{ action: 'not_found', userId: OWNER, tripId: TRIP, paymentId: payment.id }]);
    expect(repo.paymentIds(TRIP)).toEqual([]);
  });

  it('F6.AC10 a payment that is on another trip is payment_not_found and is not removed', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);
    repo.addTrip('trip-2', OWNER);
    const otherTripPayment = repo.addPayment('trip-2', { payerId: 'p-a', payeeId: 'p-b', amountCents: 1 });

    await expect(service.remove(OWNER, TRIP, otherTripPayment)).rejects.toMatchObject({
      code: 'payment_not_found',
    });
    expect(repo.paymentIds('trip-2')).toEqual([otherTripPayment]);
  });

  it('F6.AC13 removing from a trip the user does not own is not_found and nothing is removed', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);
    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);
    logger.calls.length = 0;

    await expect(service.remove('user-other', TRIP, payment.id)).rejects.toMatchObject({ code: 'not_found' });
    expect(repo.paymentIds(TRIP)).toEqual([payment.id]);
    expect(logger.calls).toEqual([
      { action: 'not_found', userId: 'user-other', tripId: TRIP, paymentId: payment.id },
    ]);
  });

  it('F6.AC13 removing from a trip that does not exist is not_found', async () => {
    const { service } = setup();

    await expect(service.remove(OWNER, 'missing-trip', 'pay-1')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('F6.AC9 a repository failure on delete is rethrown and the payment stays', async () => {
    const { repo, service } = setup();
    addAlexOwesSam(repo);
    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);
    repo.failNextDelete = true;

    await expect(service.remove(OWNER, TRIP, payment.id)).rejects.toThrow('database unavailable');
    expect(repo.paymentIds(TRIP)).toEqual([payment.id]);
  });
});

describe('PaymentsService logging', () => {
  it('F6.AC5 the logger receives IDs only: no amount, no name and no token in any call', async () => {
    const { repo, logger, service } = setup();
    addAlexOwesSam(repo);

    const payment = await service.record(OWNER, TRIP, ALEX_PAYS_SAM);
    await service.record(OWNER, TRIP, { ...ALEX_PAYS_SAM, amountCents: 999 }).catch(() => undefined);
    await service.remove(OWNER, TRIP, payment.id);
    await service.remove(OWNER, TRIP, payment.id).catch(() => undefined);

    expect(logger.calls.map((call) => call.action)).toEqual(['record', 'stale', 'delete', 'not_found']);
    for (const call of logger.calls) {
      for (const key of Object.keys(call)) {
        expect(['action', 'paymentId', 'tripId', 'userId']).toContain(key);
      }
    }
    const logged = JSON.stringify(logger.calls);
    for (const secret of ['Alex', 'Sam', '1000', '999', '2000', 'token', 'Bearer']) {
      expect(logged).not.toContain(secret);
    }
  });
});

import { Logger } from '@nestjs/common';
import {
  BalanceRepository,
  BalanceSourceRecord,
  BalancePersonRecord,
  BalanceExpenseRecord,
  BalancePaymentRecord,
} from './balance.repository';
import {
  BalanceLogEvent,
  BalanceLogger,
  BalanceLogIds,
  BalanceWarnEvent,
  BalanceWarnIds,
  NestBalanceLogger,
} from './balance-logger';
import { BalanceError, BalancesService } from './balances.service';

/** Fake logger. Records every call so tests can check what was logged. */
class FakeBalanceLogger implements BalanceLogger {
  readonly infoCalls: Array<{ event: BalanceLogEvent; ids: BalanceLogIds }> = [];
  readonly warnCalls: Array<{ event: BalanceWarnEvent; ids: BalanceWarnIds }> = [];

  log(event: BalanceLogEvent, ids: BalanceLogIds): void {
    this.infoCalls.push({ event, ids });
  }

  warn(event: BalanceWarnEvent, ids: BalanceWarnIds): void {
    this.warnCalls.push({ event, ids });
  }
}

interface StoredExpense extends BalanceExpenseRecord {
  id: number;
}

interface StoredPayment extends BalancePaymentRecord {
  tripOrder: number;
}

interface FakeTrip {
  ownerId: string;
  people: BalancePersonRecord[];
  expenses: StoredExpense[];
  payments: StoredPayment[];
}

/**
 * In-memory BalanceRepository. Models trip owners, people in trip order, saved expenses and
 * payments. Returns copies, so the service cannot change the stored data. Payments come back
 * newest added first, as the Prisma read does.
 */
class FakeBalanceRepository implements BalanceRepository {
  readonly trips = new Map<string, FakeTrip>();
  private nextExpenseId = 1;
  private nextPaymentId = 1;

  addTrip(tripId: string, ownerId: string): void {
    this.trips.set(tripId, { ownerId, people: [], expenses: [], payments: [] });
  }

  /** Saves a payment and returns its ID. */
  addPayment(tripId: string, payment: Omit<BalancePaymentRecord, 'id' | 'createdAt'>): string {
    const id = `pay-${this.nextPaymentId}`;
    this.tripOrThrow(tripId).payments.push({
      id,
      payerId: payment.payerId,
      payeeId: payment.payeeId,
      amountCents: payment.amountCents,
      createdAt: new Date(0),
      tripOrder: this.nextPaymentId,
    });
    this.nextPaymentId += 1;
    return id;
  }

  addPerson(tripId: string, person: BalancePersonRecord): void {
    this.tripOrThrow(tripId).people.push({ ...person });
  }

  /** Saves an expense and returns its ID, so a test can delete it later. */
  addExpense(tripId: string, expense: BalanceExpenseRecord): number {
    const id = this.nextExpenseId;
    this.nextExpenseId += 1;
    this.tripOrThrow(tripId).expenses.push({
      id,
      payerId: expense.payerId,
      amountCents: expense.amountCents,
      shares: expense.shares.map((share) => ({ ...share })),
    });
    return id;
  }

  removeExpense(tripId: string, expenseId: number): void {
    const trip = this.tripOrThrow(tripId);
    trip.expenses = trip.expenses.filter((expense) => expense.id !== expenseId);
  }

  async loadForOwner(userId: string, tripId: string): Promise<BalanceSourceRecord | null> {
    const trip = this.trips.get(tripId);
    if (!trip || trip.ownerId !== userId) {
      return null;
    }
    return {
      people: trip.people.map((person) => ({ ...person })),
      expenses: trip.expenses.map((expense) => ({
        payerId: expense.payerId,
        amountCents: expense.amountCents,
        shares: expense.shares.map((share) => ({ ...share })),
      })),
      payments: [...trip.payments]
        .sort((a, b) => b.tripOrder - a.tripOrder)
        .map(({ tripOrder: _tripOrder, ...payment }) => ({ ...payment })),
    };
  }

  private tripOrThrow(tripId: string): FakeTrip {
    const trip = this.trips.get(tripId);
    if (!trip) {
      throw new Error(`fake repository has no trip ${tripId}`);
    }
    return trip;
  }
}

const OWNER = 'user-owner';
const TRIP = 'trip-1';

// Fixed-seed pseudo-random generator (mulberry32), integer work only.
// Gives the same sequence on every run, so the property check is repeatable.
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(next: () => number, max: number): number {
  return Math.floor(next() * (max + 1));
}

/** Builds an expense whose shares add up to exactly its amount, with a random payer. */
function randomExpense(next: () => number, personIds: string[]): BalanceExpenseRecord {
  const amountCents = randomInt(next, 100000);
  const payerId = personIds[randomInt(next, personIds.length - 1)];
  const participants = personIds.filter(() => next() < 0.6);
  const holders = participants.length > 0 ? participants : [personIds[0]];
  const shares = holders.map((personId) => ({ personId, shareCents: 0 }));
  let remaining = amountCents;
  shares.forEach((share, index) => {
    if (index === shares.length - 1) {
      share.shareCents = remaining;
    } else {
      share.shareCents = randomInt(next, remaining);
      remaining -= share.shareCents;
    }
  });
  return { payerId, amountCents, shares };
}

function setUp(): { repo: FakeBalanceRepository; logger: FakeBalanceLogger; service: BalancesService } {
  const repo = new FakeBalanceRepository();
  const logger = new FakeBalanceLogger();
  const service = new BalancesService(repo, logger);
  repo.addTrip(TRIP, OWNER);
  return { repo, logger, service };
}

describe('BalancesService', () => {
  it('F5.AC5 a person with no expenses is shown with a zero balance', async () => {
    const { repo, service } = setUp();
    repo.addPerson(TRIP, { id: 'p-ana', name: 'Ana' });
    repo.addPerson(TRIP, { id: 'p-ben', name: 'Ben' });

    const rows = await service.forTrip(OWNER, TRIP);

    expect(rows).toEqual([
      { personId: 'p-ana', name: 'Ana', balanceCents: 0 },
      { personId: 'p-ben', name: 'Ben', balanceCents: 0 },
    ]);
  });

  it('F5.AC5 rows follow the order people were added, not their names', async () => {
    const { repo, service } = setUp();
    repo.addPerson(TRIP, { id: 'p-zoe', name: 'Zoe' });
    repo.addPerson(TRIP, { id: 'p-amy', name: 'Amy' });
    repo.addExpense(TRIP, {
      payerId: 'p-amy',
      amountCents: 900,
      shares: [
        { personId: 'p-zoe', shareCents: 300 },
        { personId: 'p-amy', shareCents: 600 },
      ],
    });

    const rows = await service.forTrip(OWNER, TRIP);

    expect(rows.map((row) => row.name)).toEqual(['Zoe', 'Amy']);
    expect(rows.map((row) => row.balanceCents)).toEqual([-300, 300]);
  });

  it('F5.AC6 a trip with no people returns an empty list and logs the list', async () => {
    const { logger, service } = setUp();

    const rows = await service.forTrip(OWNER, TRIP);

    expect(rows).toEqual([]);
    expect(logger.infoCalls).toEqual([
      { event: 'balances.listed', ids: { userId: OWNER, tripId: TRIP } },
    ]);
    expect(logger.warnCalls).toEqual([]);
  });

  it('F5.AC3 random expense sets always give balances that add up to zero', async () => {
    const next = seededRandom(20261210);
    for (let run = 0; run < 25; run += 1) {
      const { repo, logger, service } = setUp();
      const people = ['p-1', 'p-2', 'p-3', 'p-4', 'p-5'];
      people.forEach((id) => repo.addPerson(TRIP, { id, name: `Person ${id}` }));
      const expenseCount = randomInt(next, 12);
      for (let i = 0; i < expenseCount; i += 1) {
        repo.addExpense(TRIP, randomExpense(next, people));
      }

      const rows = await service.forTrip(OWNER, TRIP);

      const total = rows.reduce((sum, row) => sum + row.balanceCents, 0);
      expect(total).toBe(0);
      expect(logger.warnCalls).toEqual([]);
    }
  });

  it('F5.AC3 deleting an expense leaves the remaining balances adding up to zero', async () => {
    const { repo, service } = setUp();
    repo.addPerson(TRIP, { id: 'p-1', name: 'One' });
    repo.addPerson(TRIP, { id: 'p-2', name: 'Two' });
    repo.addPerson(TRIP, { id: 'p-3', name: 'Three' });
    const first = repo.addExpense(TRIP, {
      payerId: 'p-1',
      amountCents: 1000,
      shares: [
        { personId: 'p-1', shareCents: 333 },
        { personId: 'p-2', shareCents: 333 },
        { personId: 'p-3', shareCents: 334 },
      ],
    });
    repo.addExpense(TRIP, {
      payerId: 'p-2',
      amountCents: 250,
      shares: [
        { personId: 'p-2', shareCents: 125 },
        { personId: 'p-3', shareCents: 125 },
      ],
    });

    repo.removeExpense(TRIP, first);
    const rows = await service.forTrip(OWNER, TRIP);

    expect(rows.map((row) => row.balanceCents)).toEqual([0, 125, -125]);
    expect(rows.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
  });

  it('F5.AC3 a sum that is not zero is logged with the trip ID only and balances are still returned', async () => {
    const { repo, logger, service } = setUp();
    repo.addPerson(TRIP, { id: 'p-1', name: 'Secret Name' });
    repo.addPerson(TRIP, { id: 'p-2', name: 'Other Name' });
    // Shares add to 600, not 1000, so the balances cannot sum to zero.
    repo.addExpense(TRIP, {
      payerId: 'p-1',
      amountCents: 1000,
      shares: [
        { personId: 'p-1', shareCents: 300 },
        { personId: 'p-2', shareCents: 300 },
      ],
    });

    const rows = await service.forTrip(OWNER, TRIP);

    expect(rows).toEqual([
      { personId: 'p-1', name: 'Secret Name', balanceCents: 700 },
      { personId: 'p-2', name: 'Other Name', balanceCents: -300 },
    ]);
    expect(logger.warnCalls).toEqual([
      { event: 'balances.sum_mismatch', ids: { tripId: TRIP } },
    ]);
    expect(logger.infoCalls).toEqual([
      { event: 'balances.listed', ids: { userId: OWNER, tripId: TRIP } },
    ]);
  });

  it('F5.AC9 a trip the repository does not return throws not_found and logs IDs only', async () => {
    const { repo, logger, service } = setUp();
    repo.addPerson(TRIP, { id: 'p-1', name: 'Private Name' });
    repo.addExpense(TRIP, {
      payerId: 'p-1',
      amountCents: 500,
      shares: [{ personId: 'p-1', shareCents: 500 }],
    });

    const attempt = service.forTrip('user-stranger', TRIP);

    await expect(attempt).rejects.toBeInstanceOf(BalanceError);
    await expect(attempt).rejects.toMatchObject({ code: 'not_found' });
    expect(logger.infoCalls).toEqual([
      { event: 'balances.not_found', ids: { userId: 'user-stranger', tripId: TRIP } },
    ]);
    expect(logger.warnCalls).toEqual([]);
    expect(JSON.stringify(logger.infoCalls)).not.toContain('Private Name');
  });

  it('F5.AC9 an unknown trip throws not_found and returns no balances', async () => {
    const { logger, service } = setUp();

    await expect(service.forTrip(OWNER, 'no-such-trip')).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(logger.infoCalls).toEqual([
      { event: 'balances.not_found', ids: { userId: OWNER, tripId: 'no-such-trip' } },
    ]);
  });

  it('F6.AC8 a recorded payment raises the payer balance, lowers the payee balance, and the sum stays zero', async () => {
    const { repo, logger, service } = setUp();
    repo.addPerson(TRIP, { id: 'p-ana', name: 'Ana' });
    repo.addPerson(TRIP, { id: 'p-ben', name: 'Ben' });
    repo.addPerson(TRIP, { id: 'p-cy', name: 'Cy' });
    repo.addExpense(TRIP, {
      payerId: 'p-ana',
      amountCents: 900,
      shares: [
        { personId: 'p-ana', shareCents: 300 },
        { personId: 'p-ben', shareCents: 300 },
        { personId: 'p-cy', shareCents: 300 },
      ],
    });
    const before = await service.forTrip(OWNER, TRIP);
    expect(before.map((row) => row.balanceCents)).toEqual([600, -300, -300]);

    repo.addPayment(TRIP, { payerId: 'p-ben', payeeId: 'p-ana', amountCents: 300 });
    const after = await service.forTrip(OWNER, TRIP);

    expect(after).toEqual([
      { personId: 'p-ana', name: 'Ana', balanceCents: 300 },
      { personId: 'p-ben', name: 'Ben', balanceCents: 0 },
      { personId: 'p-cy', name: 'Cy', balanceCents: -300 },
    ]);
    expect(after.reduce((sum, row) => sum + row.balanceCents, 0)).toBe(0);
    expect(logger.warnCalls).toEqual([]);
  });

  it('F6.AC8 payments on another trip do not change this trip balances', async () => {
    const { repo, service } = setUp();
    repo.addTrip('trip-2', OWNER);
    repo.addPerson(TRIP, { id: 'p-1', name: 'One' });
    repo.addPerson(TRIP, { id: 'p-2', name: 'Two' });
    repo.addPerson('trip-2', { id: 'p-3', name: 'Three' });
    repo.addPerson('trip-2', { id: 'p-4', name: 'Four' });
    repo.addPayment('trip-2', { payerId: 'p-3', payeeId: 'p-4', amountCents: 500 });

    const rows = await service.forTrip(OWNER, TRIP);

    expect(rows).toEqual([
      { personId: 'p-1', name: 'One', balanceCents: 0 },
      { personId: 'p-2', name: 'Two', balanceCents: 0 },
    ]);
  });

  it('F5.AC9 the Nest adapter writes list and not-found events with IDs only', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const adapter = new NestBalanceLogger();
      adapter.log('balances.listed', { userId: 'u-1', tripId: 't-1' });
      adapter.log('balances.not_found', { userId: 'u-2', tripId: 't-2' });
      adapter.warn('balances.sum_mismatch', { tripId: 't-3' });

      expect(logSpy.mock.calls.map((call) => call[0])).toEqual([
        'balances.listed user=u-1 trip=t-1',
        'balances.not_found user=u-2 trip=t-2',
      ]);
      expect(warnSpy.mock.calls.map((call) => call[0])).toEqual([
        'balances.sum_mismatch trip=t-3',
      ]);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});

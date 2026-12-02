import { ExpenseError, ExpensesService } from './expenses.service';
import {
  CreateExpenseResult,
  ExpenseRecord,
  ExpenseRepository,
  NewExpense,
  RemoveExpenseResult,
  TripPerson,
} from './expense.repository';
import { ExpenseLogEvent, ExpenseLogger, ExpenseLogIds } from './expense-logger';

/** Fake logger. Records every call so tests can check what was logged. */
class FakeExpenseLogger implements ExpenseLogger {
  readonly calls: Array<{ event: ExpenseLogEvent; ids: ExpenseLogIds }> = [];

  log(event: ExpenseLogEvent, ids: ExpenseLogIds): void {
    this.calls.push({ event, ids });
  }
}

interface FakeTrip {
  ownerId: string;
  people: TripPerson[];
}

/** In-memory ExpenseRepository. Models trip owners, people in trip order and saved expenses. */
class FakeExpenseRepository implements ExpenseRepository {
  readonly trips = new Map<string, FakeTrip>();
  readonly expenses: ExpenseRecord[] = [];
  failCreateWith: Error | null = null;
  private nextId = 1;

  addTrip(tripId: string, ownerId: string, people: TripPerson[]): void {
    this.trips.set(tripId, { ownerId, people: [...people] });
  }

  async findTripPeopleForOwner(userId: string, tripId: string): Promise<TripPerson[] | null> {
    const trip = this.trips.get(tripId);
    if (!trip || trip.ownerId !== userId) {
      return null;
    }
    return trip.people.map((person) => ({ ...person }));
  }

  async createForOwner(
    userId: string,
    tripId: string,
    expense: NewExpense,
  ): Promise<CreateExpenseResult> {
    if (this.failCreateWith) {
      throw this.failCreateWith;
    }
    const trip = this.trips.get(tripId);
    if (!trip || trip.ownerId !== userId) {
      return 'not_found';
    }
    const nameOf = (personId: string): string =>
      trip.people.find((person) => person.id === personId)?.name ?? '';
    const record: ExpenseRecord = {
      id: `expense-${this.nextId++}`,
      tripId,
      description: expense.description,
      amountCents: expense.amountCents,
      payer: { id: expense.payerId, name: nameOf(expense.payerId) },
      createdAt: new Date('2026-01-01T00:00:00Z'),
      shares: expense.shares.map((share) => ({
        personId: share.personId,
        name: nameOf(share.personId),
        shareCents: share.shareCents,
      })),
    };
    this.expenses.push(record);
    return record;
  }

  async listForOwner(userId: string, tripId: string): Promise<ExpenseRecord[] | null> {
    const trip = this.trips.get(tripId);
    if (!trip || trip.ownerId !== userId) {
      return null;
    }
    return this.expenses.filter((expense) => expense.tripId === tripId);
  }

  async deleteForOwner(
    userId: string,
    tripId: string,
    expenseId: string,
  ): Promise<RemoveExpenseResult> {
    const trip = this.trips.get(tripId);
    if (!trip || trip.ownerId !== userId) {
      return 'not_found';
    }
    const index = this.expenses.findIndex(
      (expense) => expense.id === expenseId && expense.tripId === tripId,
    );
    if (index === -1) {
      return 'not_found';
    }
    this.expenses.splice(index, 1);
    return 'removed';
  }
}

const OWNER = 'user-owner';
const TRIP = 'trip-1';
const ANA = { id: 'p-ana', name: 'Ana' };
const BEN = { id: 'p-ben', name: 'Ben' };
const CHI = { id: 'p-chi', name: 'Chi' };

describe('ExpensesService', () => {
  let repo: FakeExpenseRepository;
  let logger: FakeExpenseLogger;
  let service: ExpensesService;

  beforeEach(() => {
    repo = new FakeExpenseRepository();
    repo.addTrip(TRIP, OWNER, [ANA, BEN, CHI]);
    logger = new FakeExpenseLogger();
    service = new ExpensesService(repo, logger);
  });

  const validInput = {
    description: 'Dinner',
    amount: '12.50',
    payer_id: ANA.id,
    participant_ids: [ANA.id, BEN.id, CHI.id],
  };

  it('F4.AC16 logs add, list, not-found and delete with IDs only, never an amount, description or token', async () => {
    const SESSION_TOKEN = 'session-token-abc123';
    const secretInput = {
      description: 'Secret dinner',
      amount: '98.76',
      payer_id: ANA.id,
      participant_ids: [ANA.id, BEN.id],
    };

    const saved = await service.add(OWNER, TRIP, secretInput);
    await service.list(OWNER, TRIP);
    await expect(service.list('someone-else', TRIP)).rejects.toMatchObject({ code: 'not_found' });
    await service.remove(OWNER, TRIP, saved.id);

    expect(logger.calls.map((call) => call.event)).toEqual([
      'expense.added',
      'expense.listed',
      'expense.not_found',
      'expense.deleted',
    ]);
    expect(logger.calls[0].ids).toEqual({ userId: OWNER, tripId: TRIP, expenseId: saved.id });
    expect(logger.calls[3].ids).toEqual({ userId: OWNER, tripId: TRIP, expenseId: saved.id });

    // Every logged argument, serialised, must lack the amount in text and cents form,
    // the description, the payer name and the session token.
    const logged = JSON.stringify(logger.calls);
    for (const forbidden of ['98.76', '9876', 'Secret dinner', 'Ana', SESSION_TOKEN]) {
      expect(logged).not.toContain(forbidden);
    }
    for (const call of logger.calls) {
      for (const value of Object.values(call.ids)) {
        expect(typeof value === 'string' || value === undefined).toBe(true);
      }
    }
  });

  it('F4.AC1 saves the expense with its trimmed description, cents amount and payer', async () => {
    const saved = await service.add(OWNER, TRIP, { ...validInput, description: '  Dinner  ' });

    expect(saved.description).toBe('Dinner');
    expect(saved.amountCents).toBe(1250);
    expect(saved.payer).toEqual({ id: ANA.id, name: 'Ana' });
    expect(repo.expenses).toHaveLength(1);
  });

  it('F4.AC1 splits the amount equally and gives leftover cents in trip order', async () => {
    // 10.00 over 3 people leaves 1 cent. Selected in a different order than the trip order.
    const saved = await service.add(OWNER, TRIP, {
      description: 'Taxi',
      amount: '10.00',
      payer_id: ANA.id,
      participant_ids: [CHI.id, ANA.id, BEN.id],
    });

    expect(saved.shares).toEqual([
      { personId: ANA.id, name: 'Ana', shareCents: 334 },
      { personId: BEN.id, name: 'Ben', shareCents: 333 },
      { personId: CHI.id, name: 'Chi', shareCents: 333 },
    ]);
    expect(saved.shares.reduce((sum, share) => sum + share.shareCents, 0)).toBe(1000);
  });

  it('F4.AC1 rejects a trip the user does not own as not_found and saves nothing', async () => {
    await expect(service.add('someone-else', TRIP, validInput)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC1 rejects an invalid description with its code and saves nothing', async () => {
    await expect(service.add(OWNER, TRIP, { ...validInput, description: '   ' })).rejects.toMatchObject({
      code: 'description_required',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC1 rejects an invalid amount with its code and saves nothing', async () => {
    await expect(service.add(OWNER, TRIP, { ...validInput, amount: '1,000.00' })).rejects.toMatchObject({
      code: 'amount_invalid',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC4 refuses an expense with no payer and saves nothing', async () => {
    await expect(service.add(OWNER, TRIP, { ...validInput, payer_id: '' })).rejects.toMatchObject({
      code: 'payer_required',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC4 refuses a payer who is not on the trip and saves nothing', async () => {
    await expect(service.add(OWNER, TRIP, { ...validInput, payer_id: 'p-other' })).rejects.toMatchObject({
      code: 'payer_not_on_trip',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC5 refuses an expense with no participants and saves nothing', async () => {
    await expect(service.add(OWNER, TRIP, { ...validInput, participant_ids: [] })).rejects.toMatchObject({
      code: 'participants_required',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC5 refuses a participant who is not on the trip and saves nothing', async () => {
    await expect(
      service.add(OWNER, TRIP, { ...validInput, participant_ids: [ANA.id, 'p-other'] }),
    ).rejects.toMatchObject({ code: 'participant_not_on_trip' });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC7 accepts a payer who is not a participant and gives the payer no share', async () => {
    const saved = await service.add(OWNER, TRIP, {
      description: 'Museum',
      amount: '10.00',
      payer_id: BEN.id,
      participant_ids: [ANA.id],
    });

    expect(saved.payer.id).toBe(BEN.id);
    expect(saved.shares).toEqual([{ personId: ANA.id, name: 'Ana', shareCents: 1000 }]);
  });

  it('F4.AC8 refuses to add to a trip with no people and saves nothing', async () => {
    repo.addTrip('trip-empty', OWNER, []);

    await expect(service.add(OWNER, 'trip-empty', validInput)).rejects.toMatchObject({
      code: 'no_people',
    });
    expect(repo.expenses).toHaveLength(0);
  });

  it('F4.AC14 rethrows a repository failure as-is and saves nothing', async () => {
    const failure = new Error('database unavailable');
    repo.failCreateWith = failure;

    const attempt = service.add(OWNER, TRIP, validInput);
    await expect(attempt).rejects.toBe(failure);
    await expect(attempt).rejects.not.toBeInstanceOf(ExpenseError);
    expect(repo.expenses).toHaveLength(0);
  });

  describe('list', () => {
    it('F4.AC9 returns the trip expenses newest added first, with payer and shares', async () => {
      const first = await service.add(OWNER, TRIP, { ...validInput, description: 'First' });
      const second = await service.add(OWNER, TRIP, {
        description: 'Second',
        amount: '10.00',
        payer_id: BEN.id,
        participant_ids: [ANA.id, CHI.id],
      });
      // The fake stamps every row with the same time, so set the creation times here.
      repo.expenses.find((e) => e.id === first.id)!.createdAt = new Date('2026-01-01T10:00:00Z');
      repo.expenses.find((e) => e.id === second.id)!.createdAt = new Date('2026-01-02T10:00:00Z');

      const listed = await service.list(OWNER, TRIP);

      expect(listed.map((e) => e.description)).toEqual(['Second', 'First']);
      expect(listed[0].payer).toEqual({ id: BEN.id, name: 'Ben' });
      expect(listed[0].amountCents).toBe(1000);
      expect(listed[0].shares).toEqual([
        { personId: ANA.id, name: 'Ana', shareCents: 500 },
        { personId: CHI.id, name: 'Chi', shareCents: 500 },
      ]);
      expect(listed[1].payer).toEqual({ id: ANA.id, name: 'Ana' });
      expect(listed[1].shares).toHaveLength(3);
    });

    it('F4.AC9 returns an empty list when the trip has no expenses', async () => {
      await expect(service.list(OWNER, TRIP)).resolves.toEqual([]);
    });

    it('F4.AC9 throws not_found for a trip the user does not own', async () => {
      await service.add(OWNER, TRIP, validInput);

      await expect(service.list('someone-else', TRIP)).rejects.toMatchObject({
        code: 'not_found',
      });
    });
  });

  describe('remove', () => {
    it('F4.AC10 confirmed deletion calls the repository once with the trip ID and expense ID', async () => {
      const saved = await service.add(OWNER, TRIP, validInput);
      const spy = jest.spyOn(repo, 'deleteForOwner');

      await service.remove(OWNER, TRIP, saved.id);

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith(OWNER, TRIP, saved.id);
      expect(repo.expenses).toHaveLength(0);
    });

    it('F4.AC11 throws not_found for an expense ID that is not on the requested trip', async () => {
      repo.addTrip('trip-2', OWNER, [ANA]);
      const otherTrip = await service.add(OWNER, 'trip-2', {
        description: 'Other trip',
        amount: '5.00',
        payer_id: ANA.id,
        participant_ids: [ANA.id],
      });
      const spy = jest.spyOn(repo, 'deleteForOwner');

      await expect(service.remove(OWNER, TRIP, otherTrip.id)).rejects.toMatchObject({
        code: 'not_found',
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(repo.expenses.map((e) => e.id)).toEqual([otherTrip.id]);
    });

    it('F4.AC11 throws not_found when the expense was already deleted in another tab', async () => {
      const saved = await service.add(OWNER, TRIP, validInput);
      await service.remove(OWNER, TRIP, saved.id);

      await expect(service.remove(OWNER, TRIP, saved.id)).rejects.toMatchObject({
        code: 'not_found',
      });
    });

    it('F4.AC10 throws not_found and deletes nothing for a trip the user does not own', async () => {
      const saved = await service.add(OWNER, TRIP, validInput);

      await expect(service.remove('someone-else', TRIP, saved.id)).rejects.toMatchObject({
        code: 'not_found',
      });
      expect(repo.expenses).toHaveLength(1);
    });
  });
});

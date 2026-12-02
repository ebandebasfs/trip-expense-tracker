import { ExpenseError, ExpensesService } from './expenses.service';
import {
  CreateExpenseResult,
  ExpenseRecord,
  ExpenseRepository,
  NewExpense,
  RemoveExpenseResult,
  TripPerson,
} from './expense.repository';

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
  let service: ExpensesService;

  beforeEach(() => {
    repo = new FakeExpenseRepository();
    repo.addTrip(TRIP, OWNER, [ANA, BEN, CHI]);
    service = new ExpensesService(repo);
  });

  const validInput = {
    description: 'Dinner',
    amount: '12.50',
    payer_id: ANA.id,
    participant_ids: [ANA.id, BEN.id, CHI.id],
  };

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
});

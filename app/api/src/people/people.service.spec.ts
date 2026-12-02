import { Logger } from '@nestjs/common';
import { personNameKey } from '../domain/person-rules';
import { NestPeopleLogger, type PeopleLogEvent, type PeopleLogger } from './people-logger';
import { NameTakenError, type PersonRecord, type PersonRepository, type RemovePersonResult } from './person.repository';
import { PeopleService, PersonError } from './people.service';

/** Fake PeopleLogger that records every call. */
class FakePeopleLogger implements PeopleLogger {
  readonly events: PeopleLogEvent[] = [];

  log(event: PeopleLogEvent): void {
    this.events.push({ ...event });
  }
}

interface StoredPerson {
  record: PersonRecord;
  nameKey: string;
}

/** In-memory PersonRepository that models trip owners and per-trip name keys. No DB. */
class FakePersonRepository implements PersonRepository {
  /** Trip ID to owning user ID. */
  readonly owners = new Map<string, string>();
  /** Trip ID to its people, in insertion order. */
  readonly people = new Map<string, StoredPerson[]>();
  /** When true, the next createForOwner throws NameTakenError as if a racing insert won. */
  raceOnNextCreate = false;

  private nextId = 1;

  addTrip(tripId: string, userId: string): void {
    this.owners.set(tripId, userId);
    this.people.set(tripId, []);
  }

  async listForOwner(userId: string, tripId: string): Promise<PersonRecord[] | null> {
    if (this.owners.get(tripId) !== userId) {
      return null;
    }
    return (this.people.get(tripId) ?? []).map((stored) => ({ ...stored.record }));
  }

  async createForOwner(
    userId: string,
    tripId: string,
    name: string,
    nameKey: string,
  ): Promise<PersonRecord | null> {
    if (this.owners.get(tripId) !== userId) {
      return null;
    }
    const list = this.people.get(tripId) ?? [];
    if (this.raceOnNextCreate || list.some((stored) => stored.nameKey === nameKey)) {
      this.raceOnNextCreate = false;
      throw new NameTakenError();
    }
    const id = `person-${this.nextId}`;
    // Fixed times, so the order does not depend on the clock.
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, this.nextId));
    this.nextId += 1;
    const record: PersonRecord = { id, tripId, name, createdAt };
    list.push({ record, nameKey });
    this.people.set(tripId, list);
    return { ...record };
  }

  /** Person IDs the fake treats as in an expense or payment. The real check is in the Prisma adapter. */
  readonly inUseIds = new Set<string>();
  /** Every removeForOwner call, in order, so tests can check for deletes. */
  readonly removeCalls: Array<{ userId: string; tripId: string; personId: string }> = [];

  async removeForOwner(userId: string, tripId: string, personId: string): Promise<RemovePersonResult> {
    this.removeCalls.push({ userId, tripId, personId });
    if (this.owners.get(tripId) !== userId) {
      return 'not_found';
    }
    const list = this.people.get(tripId) ?? [];
    const index = list.findIndex((stored) => stored.record.id === personId);
    if (index === -1) {
      return 'not_found';
    }
    if (this.inUseIds.has(personId)) {
      return 'in_use';
    }
    list.splice(index, 1);
    return 'removed';
  }

  /** Names stored on a trip, in insertion order. */
  storedNames(tripId: string): string[] {
    return (this.people.get(tripId) ?? []).map((stored) => stored.record.name);
  }
}

describe('PeopleService', () => {
  const OWNER = 'user-a';
  const OTHER = 'user-b';
  const TRIP_A = 'trip-a';
  const TRIP_B = 'trip-b';

  let repo: FakePersonRepository;
  let logger: FakePeopleLogger;
  let service: PeopleService;

  beforeEach(() => {
    repo = new FakePersonRepository();
    repo.addTrip(TRIP_A, OWNER);
    repo.addTrip(TRIP_B, OWNER);
    logger = new FakePeopleLogger();
    service = new PeopleService(repo, logger);
  });

  describe('add', () => {
    it('F3.AC1 saves "Sam" on the trip and returns its id and name', async () => {
      const added = await service.add(OWNER, TRIP_A, 'Sam');

      expect(added).toEqual({ id: expect.any(String), name: 'Sam' });
      expect(repo.storedNames(TRIP_A)).toEqual(['Sam']);
    });

    it('F3.AC1 puts the new person at the bottom of the people list', async () => {
      await service.add(OWNER, TRIP_A, 'Ana');
      await service.add(OWNER, TRIP_A, 'Sam');

      const names = (await service.list(OWNER, TRIP_A)).map((person) => person.name);
      expect(names).toEqual(['Ana', 'Sam']);
    });

    it('F3.AC5 rejects "sam" when the trip already has "Sam", and keeps the stored name', async () => {
      await service.add(OWNER, TRIP_A, 'Sam');

      await expect(service.add(OWNER, TRIP_A, 'sam')).rejects.toMatchObject({ code: 'name_taken' });
      expect(repo.storedNames(TRIP_A)).toEqual(['Sam']);
    });

    it('F3.AC5 rejects " SAM " when the trip already has "Sam", and keeps the stored name', async () => {
      await service.add(OWNER, TRIP_A, 'Sam');

      await expect(service.add(OWNER, TRIP_A, ' SAM ')).rejects.toBeInstanceOf(PersonError);
      await expect(service.add(OWNER, TRIP_A, ' SAM ')).rejects.toMatchObject({ code: 'name_taken' });
      expect(repo.storedNames(TRIP_A)).toEqual(['Sam']);
    });

    it('F3.AC5 maps a name_taken from the repository (a racing insert) to name_taken', async () => {
      repo.raceOnNextCreate = true;

      await expect(service.add(OWNER, TRIP_A, 'Sam')).rejects.toMatchObject({ code: 'name_taken' });
      expect(repo.storedNames(TRIP_A)).toEqual([]);
    });

    it('F3.AC6 allows "Sam" on trip B when trip A already has "Sam", and both trips list a Sam', async () => {
      await service.add(OWNER, TRIP_A, 'Sam');
      await service.add(OWNER, TRIP_B, 'Sam');

      expect((await service.list(OWNER, TRIP_A)).map((p) => p.name)).toEqual(['Sam']);
      expect((await service.list(OWNER, TRIP_B)).map((p) => p.name)).toEqual(['Sam']);
    });

    it('F3.AC3 rejects a name made only of spaces with name_required and saves nothing', async () => {
      await expect(service.add(OWNER, TRIP_A, '     ')).rejects.toMatchObject({ code: 'name_required' });
      expect(repo.storedNames(TRIP_A)).toEqual([]);
    });

    it('F3.AC4 rejects a name of 101 characters with name_too_long and saves nothing', async () => {
      await expect(service.add(OWNER, TRIP_A, 'a'.repeat(101))).rejects.toMatchObject({
        code: 'name_too_long',
      });
      expect(repo.storedNames(TRIP_A)).toEqual([]);
    });

    it('F3.AC14 throws not_found for another user\'s trip and saves nothing', async () => {
      await expect(service.add(OTHER, TRIP_A, 'Sam')).rejects.toMatchObject({ code: 'not_found' });
      expect(repo.storedNames(TRIP_A)).toEqual([]);
    });

    it('F3.AC14 throws not_found for a trip that does not exist', async () => {
      await expect(service.add(OWNER, 'missing-trip', 'Sam')).rejects.toMatchObject({ code: 'not_found' });
    });
  });

  describe('list', () => {
    it('F3.AC11 returns the names oldest added first, with only id and name on each row', async () => {
      await service.add(OWNER, TRIP_A, 'Chen');
      await service.add(OWNER, TRIP_A, 'Ana');
      await service.add(OWNER, TRIP_A, 'Sam');

      const people = await service.list(OWNER, TRIP_A);

      expect(people).toEqual([
        { id: expect.any(String), name: 'Chen' },
        { id: expect.any(String), name: 'Ana' },
        { id: expect.any(String), name: 'Sam' },
      ]);
      for (const person of people) {
        expect(Object.keys(person).sort()).toEqual(['id', 'name']);
      }
    });

    it('F3.AC11 returns an empty list for a trip with no people', async () => {
      await expect(service.list(OWNER, TRIP_A)).resolves.toEqual([]);
    });

    it('F3.AC14 throws not_found when another user lists the trip', async () => {
      await service.add(OWNER, TRIP_A, 'Sam');

      await expect(service.list(OTHER, TRIP_A)).rejects.toMatchObject({ code: 'not_found' });
    });

    it('F3.AC14 throws not_found for a trip that does not exist', async () => {
      await expect(service.list(OWNER, 'missing-trip')).rejects.toMatchObject({ code: 'not_found' });
    });
  });

  describe('remove', () => {
    it('F3.AC8 removes a person in no expense or payment with one repository call on the trip and person IDs', async () => {
      const added = await service.add(OWNER, TRIP_A, 'Sam');

      await expect(service.remove(OWNER, TRIP_A, added.id)).resolves.toBeUndefined();

      expect(repo.removeCalls).toEqual([{ userId: OWNER, tripId: TRIP_A, personId: added.id }]);
      expect(await service.list(OWNER, TRIP_A)).toEqual([]);
    });

    it('F3.AC9 throws person_in_use and keeps a person who is in an expense', async () => {
      const added = await service.add(OWNER, TRIP_A, 'Sam');
      repo.inUseIds.add(added.id);

      await expect(service.remove(OWNER, TRIP_A, added.id)).rejects.toMatchObject({ code: 'person_in_use' });
      expect(repo.storedNames(TRIP_A)).toEqual(['Sam']);
    });

    it('F3.AC10 throws person_in_use and keeps a person who is in a payment', async () => {
      const added = await service.add(OWNER, TRIP_A, 'Ana');
      repo.inUseIds.add(added.id);

      await expect(service.remove(OWNER, TRIP_A, added.id)).rejects.toBeInstanceOf(PersonError);
      await expect(service.remove(OWNER, TRIP_A, added.id)).rejects.toMatchObject({ code: 'person_in_use' });
      expect(repo.storedNames(TRIP_A)).toEqual(['Ana']);
    });

    it('F3.AC12 accepts a new person with the name of a removed person on the same trip', async () => {
      const first = await service.add(OWNER, TRIP_A, 'Sam');
      await service.remove(OWNER, TRIP_A, first.id);

      const again = await service.add(OWNER, TRIP_A, 'Sam');

      expect(again).toEqual({ id: expect.any(String), name: 'Sam' });
      expect(again.id).not.toBe(first.id);
      expect(repo.storedNames(TRIP_A)).toEqual(['Sam']);
    });

    it('F3.AC14 throws not_found when another user removes a person on the trip, and nothing changes', async () => {
      const added = await service.add(OWNER, TRIP_A, 'Sam');

      await expect(service.remove(OTHER, TRIP_A, added.id)).rejects.toMatchObject({ code: 'not_found' });
      expect(repo.storedNames(TRIP_A)).toEqual(['Sam']);
    });

    it('F3.AC15 throws not_found when a person ID from another trip of the same user is used on this trip', async () => {
      const onTripB = await service.add(OWNER, TRIP_B, 'Sam');

      await expect(service.remove(OWNER, TRIP_A, onTripB.id)).rejects.toMatchObject({ code: 'not_found' });
      expect(repo.storedNames(TRIP_B)).toEqual(['Sam']);
      expect(repo.storedNames(TRIP_A)).toEqual([]);
    });
  });

  it('F3.AC5 compares names with the same key the domain uses, so the check matches the stored key', async () => {
    await service.add(OWNER, TRIP_A, 'Sam');

    expect(personNameKey('SAM')).toBe(personNameKey('Sam'));
    await expect(service.add(OWNER, TRIP_A, 'SAM')).rejects.toMatchObject({ code: 'name_taken' });
  });

  describe('logging', () => {
    const SECRET_NAME = 'Zanzibar Quokka';
    const ALLOWED_KEYS = ['action', 'personId', 'tripId', 'userId'];

    it('F3.AC18 logs list, add, name-taken, not-found, remove and in-use events with IDs only', async () => {
      const ana = await service.add(OWNER, TRIP_A, 'Ana');
      await service.list(OWNER, TRIP_A);
      await expect(service.add(OWNER, TRIP_A, 'ana')).rejects.toMatchObject({ code: 'name_taken' });
      await expect(service.list(OTHER, TRIP_A)).rejects.toMatchObject({ code: 'not_found' });
      await expect(service.add(OTHER, TRIP_A, 'Bo')).rejects.toMatchObject({ code: 'not_found' });
      await expect(service.remove(OTHER, TRIP_A, ana.id)).rejects.toMatchObject({ code: 'not_found' });
      repo.inUseIds.add(ana.id);
      await expect(service.remove(OWNER, TRIP_A, ana.id)).rejects.toMatchObject({ code: 'person_in_use' });
      repo.inUseIds.delete(ana.id);
      await service.remove(OWNER, TRIP_A, ana.id);

      expect(logger.events).toEqual([
        { action: 'add', userId: OWNER, tripId: TRIP_A, personId: ana.id },
        { action: 'list', userId: OWNER, tripId: TRIP_A },
        { action: 'name_taken', userId: OWNER, tripId: TRIP_A },
        { action: 'not_found', userId: OTHER, tripId: TRIP_A },
        { action: 'not_found', userId: OTHER, tripId: TRIP_A },
        { action: 'not_found', userId: OTHER, tripId: TRIP_A, personId: ana.id },
        { action: 'in_use', userId: OWNER, tripId: TRIP_A, personId: ana.id },
        { action: 'remove', userId: OWNER, tripId: TRIP_A, personId: ana.id },
      ]);
    });

    it('F3.AC18 logs name_taken when the repository reports a racing duplicate', async () => {
      repo.raceOnNextCreate = true;

      await expect(service.add(OWNER, TRIP_A, 'Sam')).rejects.toMatchObject({ code: 'name_taken' });
      expect(logger.events).toEqual([{ action: 'name_taken', userId: OWNER, tripId: TRIP_A }]);
    });

    it('F3.AC18 never puts a person name or the stored name key in any logged event', async () => {
      const added = await service.add(OWNER, TRIP_A, SECRET_NAME);
      await service.list(OWNER, TRIP_A);
      await expect(service.add(OWNER, TRIP_A, SECRET_NAME.toUpperCase())).rejects.toBeInstanceOf(PersonError);
      await service.remove(OWNER, TRIP_A, added.id);

      expect(logger.events.length).toBeGreaterThan(0);
      for (const event of logger.events) {
        expect(Object.keys(event).sort().every((key) => ALLOWED_KEYS.includes(key))).toBe(true);
      }
      expect(JSON.stringify(logger.events)).not.toContain('Zanzibar');
      expect(JSON.stringify(logger.events)).not.toContain('zanzibar');
    });

    it('F3.AC18 writes no person name in the Nest log line for each event', async () => {
      const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      try {
        const adapter = new NestPeopleLogger();
        const nestService = new PeopleService(repo, adapter);
        const added = await nestService.add(OWNER, TRIP_A, SECRET_NAME);
        await nestService.list(OWNER, TRIP_A);
        await expect(nestService.add(OWNER, TRIP_A, SECRET_NAME)).rejects.toMatchObject({ code: 'name_taken' });
        await nestService.remove(OWNER, TRIP_A, added.id);

        const lines = spy.mock.calls.map((call) => String(call[0]));
        expect(lines).toHaveLength(4);
        for (const line of lines) {
          expect(line).not.toContain('Zanzibar');
          expect(line).toContain(`userId=${OWNER}`);
          expect(line).toContain(`tripId=${TRIP_A}`);
        }
      } finally {
        spy.mockRestore();
      }
    });
  });
});

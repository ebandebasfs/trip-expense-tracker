import { Inject, Injectable } from '@nestjs/common';
import {
  checkPersonName,
  normalizePersonName,
  personNameKey,
  type PersonNameError,
} from '../domain/person-rules';
import { PEOPLE_LOGGER, type PeopleLogger } from './people-logger';
import { NameTakenError, type PersonRepository } from './person.repository';

/** Injection token for the PersonRepository interface. */
export const PERSON_REPOSITORY = Symbol('PERSON_REPOSITORY');

/** Error codes the people service throws. `not_found` covers both missing and other users' trips (F3.R14). */
export type PersonErrorCode = PersonNameError | 'name_taken' | 'not_found' | 'person_in_use';

/** Thrown by PeopleService with the code the API maps to a response. */
export class PersonError extends Error {
  readonly code: PersonErrorCode;

  constructor(code: PersonErrorCode) {
    super(code);
    this.name = 'PersonError';
    this.code = code;
  }
}

/** The person fields the API returns. Only the ID and name (F3.R1, F3.R8). */
export interface PersonSummary {
  id: string;
  name: string;
}

@Injectable()
export class PeopleService {
  constructor(
    @Inject(PERSON_REPOSITORY) private readonly people: PersonRepository,
    @Inject(PEOPLE_LOGGER) private readonly logger: PeopleLogger,
  ) {}

  /** Lists the trip's people, oldest added first (F3.R7, F3.R8, F3.AC11). Throws not_found (F3.R14). */
  async list(userId: string, tripId: string): Promise<PersonSummary[]> {
    const records = await this.people.listForOwner(userId, tripId);
    if (records === null) {
      this.logger.log({ action: 'not_found', userId, tripId });
      throw new PersonError('not_found');
    }
    this.logger.log({ action: 'list', userId, tripId });
    return records.map((record) => ({ id: record.id, name: record.name }));
  }

  /**
   * Adds a person to the end of the trip's people (F3.R7, F3.AC1).
   * Checks the name (F3.R3), then the trip's name keys (F3.R4, F3.AC5).
   * A duplicate found by the database is mapped to name_taken too.
   */
  async add(userId: string, tripId: string, rawName: string): Promise<PersonSummary> {
    const existing = await this.people.listForOwner(userId, tripId);
    if (existing === null) {
      this.logger.log({ action: 'not_found', userId, tripId });
      throw new PersonError('not_found');
    }

    const nameError = checkPersonName(rawName);
    if (nameError !== null) {
      throw new PersonError(nameError);
    }

    const name = normalizePersonName(rawName);
    const nameKey = personNameKey(rawName);
    if (existing.some((record) => personNameKey(record.name) === nameKey)) {
      this.logger.log({ action: 'name_taken', userId, tripId });
      throw new PersonError('name_taken');
    }

    try {
      const created = await this.people.createForOwner(userId, tripId, name, nameKey);
      if (created === null) {
        this.logger.log({ action: 'not_found', userId, tripId });
        throw new PersonError('not_found');
      }
      this.logger.log({ action: 'add', userId, tripId, personId: created.id });
      return { id: created.id, name: created.name };
    } catch (error) {
      if (error instanceof NameTakenError) {
        this.logger.log({ action: 'name_taken', userId, tripId });
        throw new PersonError('name_taken');
      }
      throw error;
    }
  }

  /**
   * Removes a person from the trip (F3.R9, F3.R10). The repository runs the in-use
   * check and the delete in one transaction (F3.R11). Throws not_found (F3.R14)
   * or person_in_use when the person is in an expense or payment.
   */
  async remove(userId: string, tripId: string, personId: string): Promise<void> {
    const result = await this.people.removeForOwner(userId, tripId, personId);
    if (result === 'not_found') {
      this.logger.log({ action: 'not_found', userId, tripId, personId });
      throw new PersonError('not_found');
    }
    if (result === 'in_use') {
      this.logger.log({ action: 'in_use', userId, tripId, personId });
      throw new PersonError('person_in_use');
    }
    this.logger.log({ action: 'remove', userId, tripId, personId });
  }
}

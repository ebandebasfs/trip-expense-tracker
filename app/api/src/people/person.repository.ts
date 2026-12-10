export interface PersonRecord {
  id: string;
  tripId: string;
  /** Trimmed name, stored as typed. */
  name: string;
  /** UTC, set on insert. Sort key for the list. */
  createdAt: Date;
}

/** Result of removing a person. */
export type RemovePersonResult = 'removed' | 'not_found' | 'in_use';

/**
 * Thrown by a PersonRepository when the trip already has a person with the same
 * name key (the unique constraint on Person (tripId, nameKey)). The service maps it to name_taken.
 */
export class NameTakenError extends Error {
  constructor() {
    super('name_taken');
    this.name = 'NameTakenError';
  }
}

export interface PersonRepository {
  /**
   * Returns the trip's people, oldest added first (createdAt, then id).
   * Returns null when the trip does not belong to the user.
   */
  listForOwner(userId: string, tripId: string): Promise<PersonRecord[] | null>;
  /**
   * Saves a new person at the end of the trip's people and returns it.
   * Returns null when the trip does not belong to the user.
   * Throws NameTakenError when the trip already has the same nameKey.
   */
  createForOwner(
    userId: string,
    tripId: string,
    name: string,
    nameKey: string,
  ): Promise<PersonRecord | null>;
  /**
   * Removes the person only when the person is on a trip that belongs to the user.
   * Returns 'not_found' for a missing, foreign or malformed ID, and 'in_use' when the person is referenced.
   */
  removeForOwner(userId: string, tripId: string, personId: string): Promise<RemovePersonResult>;
}

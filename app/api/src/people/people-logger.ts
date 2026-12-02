import { Injectable, Logger } from '@nestjs/common';

/** Injection token for the PeopleLogger port. */
export const PEOPLE_LOGGER = Symbol('PEOPLE_LOGGER');

/**
 * A people event the service logs. It carries IDs only: no person name and no session token (F3.AC18).
 * `tripId` and `personId` are absent when the event has no such ID.
 */
export interface PeopleLogEvent {
  action: 'list' | 'add' | 'name_taken' | 'not_found' | 'remove' | 'in_use';
  userId: string;
  tripId?: string;
  personId?: string;
}

/** Port the people service logs through. The Nest adapter is NestPeopleLogger. */
export interface PeopleLogger {
  log(event: PeopleLogEvent): void;
}

/** Writes people events at info level through the Nest Logger. */
@Injectable()
export class NestPeopleLogger implements PeopleLogger {
  private readonly logger = new Logger('People');

  log(event: PeopleLogEvent): void {
    const tripPart = event.tripId === undefined ? '' : ` tripId=${event.tripId}`;
    const personPart = event.personId === undefined ? '' : ` personId=${event.personId}`;
    this.logger.log(`people.${event.action} userId=${event.userId}${tripPart}${personPart}`);
  }
}

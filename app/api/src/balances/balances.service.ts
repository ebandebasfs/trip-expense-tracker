import { Inject, Injectable } from '@nestjs/common';
import { computeBalances, sumIsZero } from '../domain/balance-rules';
import { type BalanceRepository } from './balance.repository';
import { BALANCE_LOGGER, type BalanceLogger } from './balance-logger';

/** Injection token for the BalanceRepository interface. */
export const BALANCE_REPOSITORY = Symbol('BALANCE_REPOSITORY');

export type BalanceErrorCode = 'not_found';

/** A failure with the error code the API returns (spec API contract). */
export class BalanceError extends Error {
  readonly code: BalanceErrorCode;

  constructor(code: BalanceErrorCode) {
    super(code);
    this.name = 'BalanceError';
    this.code = code;
  }
}

/** One row of the Balances section (F5.R6, F5.R8). */
export interface PersonBalanceRow {
  personId: string;
  name: string;
  balanceCents: number;
}

@Injectable()
export class BalancesService {
  constructor(
    @Inject(BALANCE_REPOSITORY) private readonly balances: BalanceRepository,
    @Inject(BALANCE_LOGGER) private readonly logger: BalanceLogger,
  ) {}

  /**
   * Returns each person's balance on a trip the user owns, in added order (F5.R6).
   * Throws BalanceError('not_found') when the trip is not the user's or does not exist (F5.R9).
   * A sum that is not zero is logged with the trip ID only, and the balances are still returned.
   */
  async forTrip(userId: string, tripId: string): Promise<PersonBalanceRow[]> {
    const source = await this.balances.loadForOwner(userId, tripId);
    if (source === null) {
      this.logger.log('balances.not_found', { userId, tripId });
      throw new BalanceError('not_found');
    }

    const balances = computeBalances(
      source.people.map((person) => ({ id: person.id })),
      source.expenses,
      [], // Payments are read in F6.T4.
    );
    if (!sumIsZero(balances)) {
      this.logger.warn('balances.sum_mismatch', { tripId });
    }
    this.logger.log('balances.listed', { userId, tripId });

    // computeBalances returns one balance per person, in the order given.
    return source.people.map((person, index) => ({
      personId: person.id,
      name: person.name,
      balanceCents: balances[index].balanceCents,
    }));
  }
}

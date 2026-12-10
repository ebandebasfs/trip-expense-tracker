import { Logger } from '@nestjs/common';

/** Injection token for the BalanceLogger port. */
export const BALANCE_LOGGER = Symbol('BALANCE_LOGGER');

/** Info events the balances service logs. */
export type BalanceLogEvent = 'balances.listed' | 'balances.not_found';

/** Warning event for a balance sum that is not zero (F5.R3). */
export type BalanceWarnEvent = 'balances.sum_mismatch';

/**
 * IDs only. The types have no field for names, amounts, shares or tokens,
 * so those cannot reach the log by accident (F5.R9, project logging rules).
 */
export interface BalanceLogIds {
  userId: string;
  tripId: string;
}

/** The sum-mismatch warning logs the trip ID only. */
export interface BalanceWarnIds {
  tripId: string;
}

/** Port for logging balance events. The service depends on this, not on Nest Logger. */
export interface BalanceLogger {
  log(event: BalanceLogEvent, ids: BalanceLogIds): void;
  warn(event: BalanceWarnEvent, ids: BalanceWarnIds): void;
}

/** Adapter: writes balance events through the Nest Logger. */
export class NestBalanceLogger implements BalanceLogger {
  private readonly logger = new Logger('Balances');

  log(event: BalanceLogEvent, ids: BalanceLogIds): void {
    this.logger.log(`${event} user=${ids.userId} trip=${ids.tripId}`);
  }

  warn(event: BalanceWarnEvent, ids: BalanceWarnIds): void {
    this.logger.warn(`${event} trip=${ids.tripId}`);
  }
}

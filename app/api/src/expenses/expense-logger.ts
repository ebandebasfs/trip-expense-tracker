import { Logger } from '@nestjs/common';

/** Injection token for the ExpenseLogger port. */
export const EXPENSE_LOGGER = Symbol('EXPENSE_LOGGER');

/** Events the expense service logs (F4.AC16). */
export type ExpenseLogEvent =
  | 'expense.added'
  | 'expense.listed'
  | 'expense.not_found'
  | 'expense.deleted';

/**
 * IDs only. The type has no field for amounts, descriptions, payer names, shares or tokens,
 * so those cannot reach the log by accident (F4.AC16).
 */
export interface ExpenseLogIds {
  userId: string;
  tripId: string;
  expenseId?: string;
}

/** Port for logging expense events. The service depends on this, not on Nest Logger. */
export interface ExpenseLogger {
  log(event: ExpenseLogEvent, ids: ExpenseLogIds): void;
}

/** Adapter: writes expense events through the Nest Logger. */
export class NestExpenseLogger implements ExpenseLogger {
  private readonly logger = new Logger('Expenses');

  log(event: ExpenseLogEvent, ids: ExpenseLogIds): void {
    const parts = [`user=${ids.userId}`, `trip=${ids.tripId}`];
    if (ids.expenseId !== undefined) {
      parts.push(`expense=${ids.expenseId}`);
    }
    this.logger.log(`${event} ${parts.join(' ')}`);
  }
}

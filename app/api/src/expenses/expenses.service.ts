import { Inject, Injectable } from '@nestjs/common';
import {
  AmountError,
  checkDescription,
  DescriptionError,
  parseAmount,
  sortExpensesNewestFirst,
} from '../domain/expense-rules';
import { orderByTripOrder, splitEqually } from '../domain/split';
import { type ExpenseRecord, type ExpenseRepository } from './expense.repository';
import { EXPENSE_LOGGER, type ExpenseLogger, type ExpenseLogIds } from './expense-logger';

/** Injection token for the ExpenseRepository interface. */
export const EXPENSE_REPOSITORY = Symbol('EXPENSE_REPOSITORY');

export type ExpenseErrorCode =
  | DescriptionError
  | AmountError
  | 'payer_required'
  | 'payer_not_on_trip'
  | 'participants_required'
  | 'participant_not_on_trip'
  | 'no_people'
  | 'not_found';

/** A rule failure with the error code the API returns (spec API contract). */
export class ExpenseError extends Error {
  readonly code: ExpenseErrorCode;

  constructor(code: ExpenseErrorCode) {
    super(code);
    this.name = 'ExpenseError';
    this.code = code;
  }
}

/** Input for adding an expense. The amount is text, as typed (F4.R3). */
export interface AddExpenseInput {
  description: string;
  amount: string;
  payer_id?: string | null;
  participant_ids?: string[] | null;
}

@Injectable()
export class ExpensesService {
  constructor(
    @Inject(EXPENSE_REPOSITORY) private readonly expenses: ExpenseRepository,
    @Inject(EXPENSE_LOGGER) private readonly logger: ExpenseLogger,
  ) {}

  /**
   * Adds an expense to a trip the user owns (F4.R1 to F4.R6, F4.R10).
   * Checks run in this order: trip and people, description, amount, payer, participants.
   * Throws ExpenseError with the matching code. Other repository errors are rethrown.
   */
  async add(userId: string, tripId: string, input: AddExpenseInput): Promise<ExpenseRecord> {
    const people = await this.expenses.findTripPeopleForOwner(userId, tripId);
    if (people === null) {
      throw this.notFound({ userId, tripId });
    }
    if (people.length === 0) {
      throw new ExpenseError('no_people');
    }

    const descriptionError = checkDescription(input.description);
    if (descriptionError !== null) {
      throw new ExpenseError(descriptionError);
    }

    const amount = parseAmount(input.amount);
    if ('error' in amount) {
      throw new ExpenseError(amount.error);
    }

    const tripPersonIds = people.map((person) => person.id);
    const onTrip = new Set(tripPersonIds);

    const payerId = input.payer_id ?? '';
    if (payerId === '') {
      throw new ExpenseError('payer_required');
    }
    if (!onTrip.has(payerId)) {
      throw new ExpenseError('payer_not_on_trip');
    }

    const selectedIds = input.participant_ids ?? [];
    if (selectedIds.length === 0) {
      throw new ExpenseError('participants_required');
    }
    if (selectedIds.some((id) => !onTrip.has(id))) {
      throw new ExpenseError('participant_not_on_trip');
    }

    const participantIds = orderByTripOrder(selectedIds, tripPersonIds);
    const shareCents = splitEqually(amount.cents, participantIds.length);

    const saved = await this.expenses.createForOwner(userId, tripId, {
      description: input.description.trim(),
      amountCents: amount.cents,
      payerId,
      shares: participantIds.map((personId, i) => ({ personId, shareCents: shareCents[i] })),
    });
    if (saved === 'not_found') {
      throw this.notFound({ userId, tripId });
    }
    this.logger.log('expense.added', { userId, tripId, expenseId: saved.id });
    return saved;
  }

  /**
   * Lists a trip's expenses newest added first, with payer and shares (F4.R7, F4.R11).
   * Throws ExpenseError('not_found') when the trip is not the user's.
   */
  async list(userId: string, tripId: string): Promise<ExpenseRecord[]> {
    const expenses = await this.expenses.listForOwner(userId, tripId);
    if (expenses === null) {
      throw this.notFound({ userId, tripId });
    }
    this.logger.log('expense.listed', { userId, tripId });
    return sortExpensesNewestFirst(expenses);
  }

  /**
   * Deletes an expense and its shares on a trip the user owns (F4.R8, F4.R11).
   * The confirmation step is in the UI (F4.R9). Throws ExpenseError('not_found')
   * when the trip or expense is not the user's, or is not on this trip.
   */
  async remove(userId: string, tripId: string, expenseId: string): Promise<void> {
    const result = await this.expenses.deleteForOwner(userId, tripId, expenseId);
    if (result === 'not_found') {
      throw this.notFound({ userId, tripId, expenseId });
    }
    this.logger.log('expense.deleted', { userId, tripId, expenseId });
  }

  /** Logs a not-found event with IDs only and returns the error to throw. */
  private notFound(ids: ExpenseLogIds): ExpenseError {
    this.logger.log('expense.not_found', ids);
    return new ExpenseError('not_found');
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { type AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { type ExpenseRecord } from './expense.repository';
import { ExpenseError, type ExpenseErrorCode, ExpensesService } from './expenses.service';

/**
 * JSON body for adding an expense. Only these four fields are read (F4.AC12, F4 API table).
 * Any owner or user ID in the body is ignored.
 */
export interface AddExpenseBody {
  description?: unknown;
  amount?: unknown;
  payer_id?: unknown;
  participant_ids?: unknown;
}

/**
 * Text used in place of a non-string amount. The service runs its trip and people checks
 * first, then reads this text, so a non-string amount still gets amount_invalid in the
 * same order as a typed-in bad amount. It is not a valid amount, so parseAmount rejects it.
 */
const NOT_TEXT_AMOUNT = 'not a number';

/** Non-string description counts as empty, so the service reports description_required. */
function descriptionOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Non-string amount becomes text the amount rules reject as amount_invalid (F4 API table). */
function amountOf(value: unknown): string {
  return typeof value === 'string' ? value : NOT_TEXT_AMOUNT;
}

/** Non-string payer ID counts as missing, so the service reports payer_required. */
function payerIdOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * Non-array participants count as missing, so the service reports participants_required.
 * A non-string entry becomes an empty ID, which is never on the trip, so the service reports
 * participant_not_on_trip.
 */
function participantIdsOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  return value.map((id: unknown) => (typeof id === 'string' ? id : ''));
}

/** One share in the API shape (F4 API table). */
export interface ExpenseShareJson {
  person_id: string;
  name: string;
  share_cents: number;
}

/** One expense in the API shape (F4 API table). */
export interface ExpenseJson {
  id: string;
  description: string;
  amount_cents: number;
  payer: { id: string; name: string };
  shares: ExpenseShareJson[];
}

/** Response body for one expense: `{ "expense": { ... } }` (F4 API table). */
export interface ExpenseBody {
  expense: ExpenseJson;
}

/** Response body for the expense list: `{ "expenses": [ ... ] }`, newest added first (F4 API table). */
export interface ExpenseListBody {
  expenses: ExpenseJson[];
}

/** HTTP status for each expense error code (F4 API table). */
const STATUS_BY_CODE: Record<ExpenseErrorCode, HttpStatus> = {
  description_required: HttpStatus.BAD_REQUEST,
  description_too_long: HttpStatus.BAD_REQUEST,
  amount_required: HttpStatus.BAD_REQUEST,
  amount_invalid: HttpStatus.BAD_REQUEST,
  amount_not_positive: HttpStatus.BAD_REQUEST,
  amount_too_large: HttpStatus.BAD_REQUEST,
  amount_too_many_decimals: HttpStatus.BAD_REQUEST,
  payer_required: HttpStatus.BAD_REQUEST,
  payer_not_on_trip: HttpStatus.BAD_REQUEST,
  participants_required: HttpStatus.BAD_REQUEST,
  participant_not_on_trip: HttpStatus.BAD_REQUEST,
  no_people: HttpStatus.CONFLICT,
  not_found: HttpStatus.NOT_FOUND,
};

/** Maps an expense service error to its status and the `{ error }` body. Never 403. */
function toHttpException(error: ExpenseError): HttpException {
  return new HttpException({ error: error.code }, STATUS_BY_CODE[error.code]);
}

/**
 * Runs an expenses service call. Expense errors become HTTP errors. Anything else passes through
 * to Nest's error handler.
 */
async function withExpenseErrors<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ExpenseError) {
      throw toHttpException(error);
    }
    throw error;
  }
}

/** Maps a saved expense to the API shape. */
function toExpenseJson(expense: ExpenseRecord): ExpenseJson {
  return {
    id: expense.id,
    description: expense.description,
    amount_cents: expense.amountCents,
    payer: { id: expense.payer.id, name: expense.payer.name },
    shares: expense.shares.map((share) => ({
      person_id: share.personId,
      name: share.name,
      share_cents: share.shareCents,
    })),
  };
}

/**
 * Expense routes under a trip. The class-level guard rejects requests with no valid session
 * (F4.AC12), so every route is guarded. The owner always comes from the session.
 * There is no PUT or PATCH route, so expenses cannot be edited (F4.R13).
 */
@Controller('trips/:id/expenses')
@UseGuards(SessionGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  /** Lists the trip's expenses, newest added first. Other users' trips give 404 (F4.AC12). */
  @Get()
  async list(
    @Req() request: AuthenticatedRequest,
    @Param('id') tripId: string,
  ): Promise<ExpenseListBody> {
    const userId = this.sessionUserId(request);
    const expenses = await withExpenseErrors(() => this.expenses.list(userId, tripId));
    return { expenses: expenses.map(toExpenseJson) };
  }

  /** Adds an expense to the trip. Reads the four request fields from the body only (F4.AC12). */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Req() request: AuthenticatedRequest,
    @Param('id') tripId: string,
    @Body() body: AddExpenseBody | undefined,
  ): Promise<ExpenseBody> {
    const userId = this.sessionUserId(request);
    const expense = await withExpenseErrors(() =>
      this.expenses.add(userId, tripId, {
        description: descriptionOf(body?.description),
        amount: amountOf(body?.amount),
        payer_id: payerIdOf(body?.payer_id),
        participant_ids: participantIdsOf(body?.participant_ids),
      }),
    );
    return { expense: toExpenseJson(expense) };
  }

  /** Deletes an expense and its shares from the trip. Returns 404 when it is not the user's (F4.AC12). */
  @Delete(':expenseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id') tripId: string,
    @Param('expenseId') expenseId: string,
  ): Promise<void> {
    const userId = this.sessionUserId(request);
    await withExpenseErrors(() => this.expenses.remove(userId, tripId, expenseId));
  }

  /** The guard sets userId on every request that reaches a handler. */
  private sessionUserId(request: AuthenticatedRequest): string {
    const userId = request.userId;
    if (userId === undefined) {
      throw new UnauthorizedException();
    }
    return userId;
  }
}

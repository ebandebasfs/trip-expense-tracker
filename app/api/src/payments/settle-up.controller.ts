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
import { type PaymentInput } from '../domain/payment-rules';
import {
  type PaymentErrorCode,
  PaymentError,
  PaymentsService,
  type SettleUpPayment,
  type SettleUpPerson,
  type SettleUpSuggestion,
  type SettleUpView,
} from './payments.service';

/** A person in the API shape: `{ id, name }`. */
export interface SettleUpPersonJson {
  id: string;
  name: string;
}

/** One suggested payment in the API shape (F6 API table). */
export interface SettleUpSuggestionJson {
  payer: SettleUpPersonJson;
  payee: SettleUpPersonJson;
  amount_cents: number;
}

/** One recorded payment in the API shape (F6 API table). */
export interface SettleUpPaymentJson {
  id: string;
  payer: SettleUpPersonJson;
  payee: SettleUpPersonJson;
  amount_cents: number;
}

/** Response body for GET settle-up (F6 API table). */
export interface SettleUpBody {
  suggestions: SettleUpSuggestionJson[];
  payments: SettleUpPaymentJson[];
}

/** Response body for POST payments (F6 API table). */
export interface RecordPaymentBody {
  payment: SettleUpPaymentJson;
}

/**
 * JSON body for recording a payment. Only these three fields are read. Any owner or user ID
 * in the body is ignored, and the owner comes from the session (F6.R14).
 */
export interface RecordPaymentRequest {
  payer_id?: unknown;
  payee_id?: unknown;
  amount_cents?: unknown;
}

/** Non-string IDs count as missing, so the service reports them as invalid_payment. */
function idOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Non-number amounts become NaN, which the service rejects as not a positive integer. */
function amountOf(value: unknown): number {
  return typeof value === 'number' ? value : Number.NaN;
}

function personJson(person: SettleUpPerson): SettleUpPersonJson {
  return { id: person.id, name: person.name };
}

function suggestionJson(suggestion: SettleUpSuggestion): SettleUpSuggestionJson {
  return {
    payer: personJson(suggestion.payer),
    payee: personJson(suggestion.payee),
    amount_cents: suggestion.amountCents,
  };
}

function paymentJson(payment: SettleUpPayment): SettleUpPaymentJson {
  return {
    id: payment.id,
    payer: personJson(payment.payer),
    payee: personJson(payment.payee),
    amount_cents: payment.amountCents,
  };
}

/** Settle-up JSON: suggestions in calculated order, payments newest added first (F6.R2, F6.R9). */
function settleUpJson(view: SettleUpView): SettleUpBody {
  return {
    suggestions: view.suggestions.map(suggestionJson),
    payments: view.payments.map(paymentJson),
  };
}

/** HTTP status for each payment error code (F6 API table). */
const STATUS_BY_CODE: Record<PaymentErrorCode, HttpStatus> = {
  not_found: HttpStatus.NOT_FOUND,
  payment_not_found: HttpStatus.NOT_FOUND,
  invalid_payment: HttpStatus.BAD_REQUEST,
  stale_suggestion: HttpStatus.CONFLICT,
};

/** Maps a payment service error to its status and the `{ error: code }` body. */
function toHttpException(error: PaymentError): HttpException {
  return new HttpException({ error: error.code }, STATUS_BY_CODE[error.code]);
}

/**
 * Runs a payments service call. Payment errors become HTTP errors. Anything else passes
 * through to Nest's error handler.
 */
async function withPaymentErrors<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof PaymentError) {
      throw toHttpException(error);
    }
    throw error;
  }
}

/**
 * Settle-up routes. The class-level guard rejects requests with no valid session (F6.AC13),
 * so every route is guarded. The owner always comes from the session (F6.R14).
 * There is no PUT or PATCH route, so a payment is never edited (F6.R12).
 */
@Controller('trips/:id')
@UseGuards(SessionGuard)
export class SettleUpController {
  constructor(private readonly payments: PaymentsService) {}

  /** Lists the suggested and recorded payments on one of the user's trips (F6 API table). */
  @Get('settle-up')
  async settleUp(@Req() request: AuthenticatedRequest, @Param('id') id: string): Promise<SettleUpBody> {
    const userId = this.sessionUserId(request);
    const view = await withPaymentErrors(() => this.payments.settleUp(userId, id));
    return settleUpJson(view);
  }

  /** Records a suggested payment as paid on one of the user's trips (F6.R5, F6.R6, F6.AC6). */
  @Post('payments')
  @HttpCode(HttpStatus.CREATED)
  async record(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: RecordPaymentRequest | undefined,
  ): Promise<RecordPaymentBody> {
    const userId = this.sessionUserId(request);
    const input: PaymentInput = {
      payerId: idOf(body?.payer_id),
      payeeId: idOf(body?.payee_id),
      amountCents: amountOf(body?.amount_cents),
    };
    const payment = await withPaymentErrors(() => this.payments.record(userId, id, input));
    return { payment: paymentJson(payment) };
  }

  /** Deletes a recorded payment on one of the user's trips (F6.AC10, F6.AC13). */
  @Delete('payments/:paymentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
  ): Promise<void> {
    const userId = this.sessionUserId(request);
    await withPaymentErrors(() => this.payments.remove(userId, id, paymentId));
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

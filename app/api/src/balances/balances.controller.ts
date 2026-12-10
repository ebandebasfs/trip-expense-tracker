import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { type AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { BalanceError, BalancesService, type PersonBalanceRow } from './balances.service';

/** One balance in the API shape (F5 API table). */
export interface BalanceJson {
  person_id: string;
  name: string;
  balance_cents: number;
}

/** Response body: `{ "balances": [{ person_id, name, balance_cents }] }` (F5 API table). */
export interface BalancesBody {
  balances: BalanceJson[];
}

/** Maps a balance service error to its HTTP status and body. */
function toHttpException(error: BalanceError): HttpException {
  return new HttpException({ error: error.code }, HttpStatus.NOT_FOUND);
}

/**
 * Runs a balances service call. Balance errors become HTTP errors. Anything else passes
 * through to Nest's error handler.
 */
async function withBalanceErrors<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof BalanceError) {
      throw toHttpException(error);
    }
    throw error;
  }
}

/** Balances JSON in the order the service returns it, which is the order people were added (F5.R6). */
function toJson(rows: PersonBalanceRow[]): BalanceJson[] {
  return rows.map((row) => ({
    person_id: row.personId,
    name: row.name,
    balance_cents: row.balanceCents,
  }));
}

/**
 * Balances route. Read-only: there is no write route, so no request in this feature changes
 * an expense, a person or a payment (F5.R10). The class-level guard rejects requests with
 * no valid session, so the route is guarded. The owner always comes from the session (F5.R9).
 */
@Controller('trips/:id/balances')
@UseGuards(SessionGuard)
export class BalancesController {
  constructor(private readonly balances: BalancesService) {}

  /** Lists the balances on one of the signed-in user's trips. Other users' trips give 404 (F5.R9). */
  @Get()
  async list(@Req() request: AuthenticatedRequest, @Param('id') id: string): Promise<BalancesBody> {
    const userId = this.sessionUserId(request);
    const rows = await withBalanceErrors(() => this.balances.forTrip(userId, id));
    return { balances: toJson(rows) };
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

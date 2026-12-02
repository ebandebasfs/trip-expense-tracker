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
import {
  PersonError,
  PeopleService,
  type PersonErrorCode,
  type PersonSummary,
} from './people.service';

/** JSON body for adding a person. Only `name` is read (F3.R7). */
export interface AddPersonBody {
  name?: unknown;
}

/** Non-string input counts as empty, so the service reports the missing name. */
function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Response body for one person: `{ "person": { id, name } }` (F3 API table). */
export interface PersonBody {
  person: PersonSummary;
}

/** Response body for the people list: `{ "people": [{ id, name }] }`, oldest added first (F3 API table). */
export interface PeopleListBody {
  people: PersonSummary[];
}

/** HTTP status for each people error code (F3 API table). */
const STATUS_BY_CODE: Record<PersonErrorCode, HttpStatus> = {
  name_required: HttpStatus.BAD_REQUEST,
  name_too_long: HttpStatus.BAD_REQUEST,
  not_found: HttpStatus.NOT_FOUND,
  name_taken: HttpStatus.CONFLICT,
  person_in_use: HttpStatus.CONFLICT,
};

/** Maps a people service error to its status and the `{ error }` body. Never 403 (F3.R14). */
function toHttpException(error: PersonError): HttpException {
  return new HttpException({ error: error.code }, STATUS_BY_CODE[error.code]);
}

/**
 * Runs a people service call. People errors become HTTP errors. Anything else passes through
 * to Nest's error handler.
 */
async function withPersonErrors<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof PersonError) {
      throw toHttpException(error);
    }
    throw error;
  }
}

/**
 * People routes under a trip. The class-level guard rejects requests with no valid session
 * (F3.AC16), so every route is guarded. The owner always comes from the session (F3.R14).
 * There is no PUT or PATCH route, so names cannot change (F3.R13, F3.AC13).
 */
@Controller('trips/:id/people')
@UseGuards(SessionGuard)
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  /** Lists the trip's people, oldest added first. Other users' trips give 404 (F3.R14). */
  @Get()
  async list(
    @Req() request: AuthenticatedRequest,
    @Param('id') tripId: string,
  ): Promise<PeopleListBody> {
    const userId = this.sessionUserId(request);
    const people = await withPersonErrors(() => this.people.list(userId, tripId));
    return { people };
  }

  /** Adds a person to the end of the trip's people. Reads `name` from the body only (F3.R7). */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Req() request: AuthenticatedRequest,
    @Param('id') tripId: string,
    @Body() body: AddPersonBody | undefined,
  ): Promise<PersonBody> {
    const userId = this.sessionUserId(request);
    const person = await withPersonErrors(() =>
      this.people.add(userId, tripId, textOf(body?.name)),
    );
    return { person };
  }

  /** Removes a person from the trip. Returns 404 or 409 when the person cannot be removed (F3.R9, F3.R10). */
  @Delete(':personId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id') tripId: string,
    @Param('personId') personId: string,
  ): Promise<void> {
    const userId = this.sessionUserId(request);
    await withPersonErrors(() => this.people.remove(userId, tripId, personId));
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

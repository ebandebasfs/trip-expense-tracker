import 'reflect-metadata';
import {
  ExecutionContext,
  HttpException,
  HttpStatus,
  RequestMethod,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { type AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import type { NewSession, SessionRepository } from '../auth/session.repository';
import { type ExpenseRecord, type ExpenseRepository, type NewExpense, type TripPerson } from './expense.repository';
import { ExpensesController } from './expenses.controller';
import { EXPENSE_LOGGER, type ExpenseLogEvent, type ExpenseLogIds, type ExpenseLogger } from './expense-logger';
import {
  ExpenseError,
  type ExpenseErrorCode,
  ExpensesService,
} from './expenses.service';

/** Records the calls the controller makes and returns the results set by each test. */
class FakeExpensesService {
  readonly calls: Array<{ method: string; args: unknown[] }> = [];
  listResult: ExpenseRecord[] = [];
  addResult: ExpenseRecord = expenseRecord();
  /** When set, the next call throws this error. */
  throwNext: Error | null = null;

  private record(method: string, args: unknown[]): void {
    this.calls.push({ method, args });
    if (this.throwNext !== null) {
      const error = this.throwNext;
      this.throwNext = null;
      throw error;
    }
  }

  async list(userId: string, tripId: string): Promise<ExpenseRecord[]> {
    this.record('list', [userId, tripId]);
    return this.listResult;
  }

  async add(
    userId: string,
    tripId: string,
    input: { description: string; amount: string; payer_id?: unknown; participant_ids?: unknown },
  ): Promise<ExpenseRecord> {
    this.record('add', [userId, tripId, input]);
    return this.addResult;
  }

  async remove(userId: string, tripId: string, expenseId: string): Promise<void> {
    this.record('remove', [userId, tripId, expenseId]);
  }
}

class FakeSessionRepository implements SessionRepository {
  async create(_session: NewSession): Promise<void> {
    return;
  }

  async findUserIdByTokenHash(_tokenHash: string): Promise<string | null> {
    return null;
  }
}

/** In-memory expense repository for the tests that run the real service. */
class FakeExpenseRepository implements ExpenseRepository {
  readonly created: NewExpense[] = [];
  people: TripPerson[] = [{ id: 'person-1', name: 'Sam' }];

  async findTripPeopleForOwner(_userId: string, _tripId: string): Promise<TripPerson[] | null> {
    return this.people;
  }

  async createForOwner(_userId: string, _tripId: string, expense: NewExpense): Promise<ExpenseRecord> {
    this.created.push(expense);
    return expenseRecord();
  }

  async listForOwner(): Promise<ExpenseRecord[] | null> {
    return [];
  }

  async deleteForOwner(): Promise<'removed' | 'not_found'> {
    return 'removed';
  }
}

class NoopExpenseLogger implements ExpenseLogger {
  log(_event: ExpenseLogEvent, _ids: ExpenseLogIds): void {
    return;
  }
}

function expenseRecord(overrides: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return {
    id: 'expense-1',
    tripId: 'trip-1',
    description: 'Dinner',
    amountCents: 1000,
    payer: { id: 'person-1', name: 'Sam' },
    createdAt: new Date('2026-01-01T00:00:00Z'),
    shares: [
      { personId: 'person-1', name: 'Sam', shareCents: 500 },
      { personId: 'person-2', name: 'Lee', shareCents: 500 },
    ],
    ...overrides,
  };
}

function requestWith(overrides: Partial<AuthenticatedRequest> = {}): AuthenticatedRequest {
  return { headers: {}, ...overrides };
}

function contextFor(request: AuthenticatedRequest): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function errorBody(error: unknown): { error: string } {
  expect(error).toBeInstanceOf(HttpException);
  return (error as HttpException).getResponse() as { error: string };
}

describe('ExpensesController', () => {
  const ALICE = 'user-alice';
  const TRIP = 'trip-1';

  function setup() {
    const service = new FakeExpensesService();
    const controller = new ExpensesController(service as unknown as ExpensesService);
    return { service, controller };
  }

  /** Real service over a fake repository, for the checks that depend on the service's order. */
  function setupWithRealService() {
    const repository = new FakeExpenseRepository();
    const service = new ExpensesService(repository, new NoopExpenseLogger());
    const controller = new ExpensesController(service);
    return { repository, controller };
  }

  it('F4.AC12 the controller class is guarded by SessionGuard so every expense route is guarded', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, ExpensesController) as unknown[];

    expect(guards).toEqual([SessionGuard]);
  });

  it('F4.AC12 every expense route rejects a request with no session and never reaches the handler', async () => {
    const { service, controller } = setup();
    const guard = new SessionGuard(new FakeSessionRepository());
    // Nest runs the guard before the handler, so the guard's rejection stops the handler.
    const runRoute = async (handler: () => Promise<unknown>): Promise<unknown> => {
      await guard.canActivate(contextFor(requestWith()));
      return handler();
    };
    const routes: Array<() => Promise<unknown>> = [
      () => runRoute(() => controller.list(requestWith(), TRIP)),
      () =>
        runRoute(() =>
          controller.add(requestWith(), TRIP, {
            description: 'Dinner',
            amount: '10',
            payer_id: 'person-1',
            participant_ids: ['person-1'],
          }),
        ),
      () => runRoute(() => controller.remove(requestWith(), TRIP, 'expense-1')),
    ];

    for (const route of routes) {
      await expect(route()).rejects.toBeInstanceOf(UnauthorizedException);
    }

    expect(service.calls).toEqual([]);
  });

  it('F4.R13 the controller exposes only GET, POST and DELETE routes, so no endpoint edits an expense', () => {
    const prototype = ExpensesController.prototype as unknown as Record<string, unknown>;
    const methods = Object.getOwnPropertyNames(prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => Reflect.getMetadata(METHOD_METADATA, prototype[name] as object))
      .filter((method) => method !== undefined);

    expect(methods.sort()).toEqual(
      [RequestMethod.DELETE, RequestMethod.GET, RequestMethod.POST].sort(),
    );
    expect(methods).not.toContain(RequestMethod.PUT);
    expect(methods).not.toContain(RequestMethod.PATCH);
  });

  it('F4.AC12 a request that reaches a handler without a session user gets 401', async () => {
    const { service, controller } = setup();

    await expect(controller.list(requestWith(), TRIP)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(service.calls).toEqual([]);
  });

  it('F4.AC12 list uses the session user and the trip ID from the route, and returns { expenses } in API shape', async () => {
    const { service, controller } = setup();
    service.listResult = [expenseRecord()];

    const body = await controller.list(requestWith({ userId: ALICE }), TRIP);

    expect(service.calls).toEqual([{ method: 'list', args: [ALICE, TRIP] }]);
    expect(body).toEqual({
      expenses: [
        {
          id: 'expense-1',
          description: 'Dinner',
          amount_cents: 1000,
          payer: { id: 'person-1', name: 'Sam' },
          shares: [
            { person_id: 'person-1', name: 'Sam', share_cents: 500 },
            { person_id: 'person-2', name: 'Lee', share_cents: 500 },
          ],
        },
      ],
    });
  });

  it('F4.AC12 add returns 201 body { expense } and reads only the four request fields from the body', async () => {
    const { service, controller } = setup();

    const body = {
      description: 'Dinner',
      amount: '10.00',
      payer_id: 'person-1',
      participant_ids: ['person-1', 'person-2'],
      userId: 'user-bob',
      owner_id: 'user-bob',
      trip_id: 'trip-other',
      amount_cents: 1,
    };
    const result = await controller.add(requestWith({ userId: ALICE }), TRIP, body);

    expect(service.calls).toEqual([
      {
        method: 'add',
        args: [
          ALICE,
          TRIP,
          {
            description: 'Dinner',
            amount: '10.00',
            payer_id: 'person-1',
            participant_ids: ['person-1', 'person-2'],
          },
        ],
      },
    ]);
    expect(result.expense.amount_cents).toBe(1000);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, ExpensesController.prototype.add)).toBe(
      HttpStatus.CREATED,
    );
  });

  it('F4.AC12 add passes empty or null values when the body is missing or fields are not the right type', async () => {
    const { service, controller } = setup();

    await controller.add(requestWith({ userId: ALICE }), TRIP, undefined);
    await controller.add(requestWith({ userId: ALICE }), TRIP, {
      description: 42,
      amount: '10',
      payer_id: 7,
      participant_ids: 'person-1',
    });

    expect(service.calls).toEqual([
      {
        method: 'add',
        args: [
          ALICE,
          TRIP,
          { description: '', amount: 'not a number', payer_id: null, participant_ids: null },
        ],
      },
      {
        method: 'add',
        args: [
          ALICE,
          TRIP,
          { description: '', amount: '10', payer_id: null, participant_ids: null },
        ],
      },
    ]);
  });

  it('F4.AC12 a non-string amount returns amount_invalid, and the trip and people checks still run first', async () => {
    const { repository, controller } = setupWithRealService();

    const failure = await controller
      .add(requestWith({ userId: ALICE }), TRIP, {
        description: 'Dinner',
        amount: 10,
        payer_id: 'person-1',
        participant_ids: ['person-1'],
      })
      .catch((e) => e);

    expect(errorBody(failure)).toEqual({ error: 'amount_invalid' });
    expect((failure as HttpException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(repository.created).toEqual([]);
  });

  it('F4.AC8 a trip with no people gets 409 with body { error: "no_people" } and nothing is saved', async () => {
    const { repository, controller } = setupWithRealService();
    repository.people = [];

    const failure = await controller
      .add(requestWith({ userId: ALICE }), TRIP, {
        description: 'Dinner',
        amount: '10',
        payer_id: 'person-1',
        participant_ids: ['person-1'],
      })
      .catch((e) => e);

    expect(errorBody(failure)).toEqual({ error: 'no_people' });
    expect((failure as HttpException).getStatus()).toBe(HttpStatus.CONFLICT);
    expect(repository.created).toEqual([]);
  });

  it('F4.AC12 remove uses the session user, the trip ID and the expense ID, and returns 204', async () => {
    const { service, controller } = setup();

    await controller.remove(requestWith({ userId: ALICE }), TRIP, 'expense-1');

    expect(service.calls).toEqual([{ method: 'remove', args: [ALICE, TRIP, 'expense-1'] }]);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, ExpensesController.prototype.remove)).toBe(
      HttpStatus.NO_CONTENT,
    );
  });

  it('F4.AC12 not_found from the service maps to 404 with body { error: "not_found" } on every route', async () => {
    const { service, controller } = setup();
    const body = {
      description: 'Dinner',
      amount: '10',
      payer_id: 'person-1',
      participant_ids: ['person-1'],
    };
    const calls: Array<() => Promise<unknown>> = [
      () => controller.list(requestWith({ userId: ALICE }), TRIP),
      () => controller.add(requestWith({ userId: ALICE }), TRIP, body),
      () => controller.remove(requestWith({ userId: ALICE }), TRIP, 'expense-1'),
    ];

    for (const call of calls) {
      service.throwNext = new ExpenseError('not_found');
      const failure = await call().catch((e) => e);

      expect(errorBody(failure)).toEqual({ error: 'not_found' });
      expect((failure as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
  });

  it.each<ExpenseErrorCode>([
    'description_required',
    'description_too_long',
    'amount_required',
    'amount_invalid',
    'amount_not_positive',
    'amount_too_large',
    'amount_too_many_decimals',
    'payer_required',
    'payer_not_on_trip',
    'participants_required',
    'participant_not_on_trip',
  ])(
    'F4.AC12 field error %s from the service maps to 400 with body { error }',
    async (code) => {
      const { service, controller } = setup();
      service.throwNext = new ExpenseError(code);

      const failure = await controller
        .add(requestWith({ userId: ALICE }), TRIP, {
          description: 'Dinner',
          amount: '10',
          payer_id: 'person-1',
          participant_ids: ['person-1'],
        })
        .catch((e) => e);

      expect(errorBody(failure)).toEqual({ error: code });
      expect((failure as HttpException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
    },
  );

  it('F4.AC8 no_people from the service maps to 409 with body { error: "no_people" }', async () => {
    const { service, controller } = setup();
    service.throwNext = new ExpenseError('no_people');

    const failure = await controller
      .add(requestWith({ userId: ALICE }), TRIP, {
        description: 'Dinner',
        amount: '10',
        payer_id: 'person-1',
        participant_ids: ['person-1'],
      })
      .catch((e) => e);

    expect(errorBody(failure)).toEqual({ error: 'no_people' });
    expect((failure as HttpException).getStatus()).toBe(HttpStatus.CONFLICT);
  });

  it('F4.AC12 a not_found on remove maps to 404 and never to 403', async () => {
    const { service, controller } = setup();
    service.throwNext = new ExpenseError('not_found');

    const failure = await controller
      .remove(requestWith({ userId: ALICE }), TRIP, 'expense-1')
      .catch((e) => e);

    expect((failure as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect((failure as HttpException).getStatus()).not.toBe(HttpStatus.FORBIDDEN);
  });
});

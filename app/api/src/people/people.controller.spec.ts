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
import { PeopleController } from './people.controller';
import {
  PersonError,
  type PersonSummary,
  PeopleService,
  type PersonErrorCode,
} from './people.service';

/** Records the calls the controller makes and returns the results set by each test. */
class FakePeopleService {
  readonly calls: Array<{ method: string; args: unknown[] }> = [];
  listResult: PersonSummary[] = [];
  addResult: PersonSummary = { id: 'person-1', name: 'Sam' };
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

  async list(userId: string, tripId: string): Promise<PersonSummary[]> {
    this.record('list', [userId, tripId]);
    return this.listResult;
  }

  async add(userId: string, tripId: string, name: string): Promise<PersonSummary> {
    this.record('add', [userId, tripId, name]);
    return this.addResult;
  }

  async remove(userId: string, tripId: string, personId: string): Promise<void> {
    this.record('remove', [userId, tripId, personId]);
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

describe('PeopleController', () => {
  const ALICE = 'user-alice';
  const TRIP = 'trip-1';

  function setup() {
    const service = new FakePeopleService();
    const controller = new PeopleController(service as unknown as PeopleService);
    return { service, controller };
  }

  it('F3.AC16 the controller class is guarded by SessionGuard so every people route is guarded', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, PeopleController) as unknown[];

    expect(guards).toEqual([SessionGuard]);
  });

  it('F3.AC16 every people route rejects a request with no session and never reaches the handler', async () => {
    const { service, controller } = setup();
    const guard = new SessionGuard(new FakeSessionRepository());
    // Nest runs the guard before the handler, so the guard's rejection stops the handler.
    const runRoute = async (handler: () => Promise<unknown>): Promise<unknown> => {
      await guard.canActivate(contextFor(requestWith()));
      return handler();
    };
    const routes: Array<() => Promise<unknown>> = [
      () => runRoute(() => controller.list(requestWith(), TRIP)),
      () => runRoute(() => controller.add(requestWith(), TRIP, { name: 'Sam' })),
      () => runRoute(() => controller.remove(requestWith(), TRIP, 'person-1')),
    ];

    for (const route of routes) {
      await expect(route()).rejects.toBeInstanceOf(UnauthorizedException);
    }

    expect(service.calls).toEqual([]);
  });

  it('F3.AC13 the controller exposes only GET, POST and DELETE routes, so no endpoint changes a name', () => {
    const prototype = PeopleController.prototype as unknown as Record<string, unknown>;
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

  it('F3.AC16 list uses the session user and the trip ID from the route, and returns { people }', async () => {
    const { service, controller } = setup();
    const people = [
      { id: 'person-1', name: 'Sam' },
      { id: 'person-2', name: 'Lee' },
    ];
    service.listResult = people;

    const body = await controller.list(requestWith({ userId: ALICE }), TRIP);

    expect(service.calls).toEqual([{ method: 'list', args: [ALICE, TRIP] }]);
    expect(body).toEqual({ people });
  });

  it('F3.AC16 add returns 201 body { person } and reads only the name from the body', async () => {
    const { service, controller } = setup();
    const person = { id: 'person-9', name: 'Sam' };
    service.addResult = person;
    const body = {
      name: 'Sam',
      userId: 'user-bob',
      ownerId: 'user-bob',
      tripId: 'trip-other',
    };

    const result = await controller.add(requestWith({ userId: ALICE }), TRIP, body);

    expect(service.calls).toEqual([{ method: 'add', args: [ALICE, TRIP, 'Sam'] }]);
    expect(result).toEqual({ person });
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, PeopleController.prototype.add)).toBe(
      HttpStatus.CREATED,
    );
  });

  it('F3.AC16 add passes an empty name when the body is missing or the name is not text', async () => {
    const { service, controller } = setup();

    await controller.add(requestWith({ userId: ALICE }), TRIP, undefined);
    await controller.add(requestWith({ userId: ALICE }), TRIP, { name: 42 });

    expect(service.calls).toEqual([
      { method: 'add', args: [ALICE, TRIP, ''] },
      { method: 'add', args: [ALICE, TRIP, ''] },
    ]);
  });

  it('F3.AC16 remove uses the session user, the trip ID and the person ID, and returns 204', async () => {
    const { service, controller } = setup();

    await controller.remove(requestWith({ userId: ALICE }), TRIP, 'person-1');

    expect(service.calls).toEqual([{ method: 'remove', args: [ALICE, TRIP, 'person-1'] }]);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, PeopleController.prototype.remove)).toBe(
      HttpStatus.NO_CONTENT,
    );
  });

  it('F3.AC16 a request that reaches a handler without a session user gets 401', async () => {
    const { service, controller } = setup();

    await expect(controller.list(requestWith(), TRIP)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(service.calls).toEqual([]);
  });

  it('F3.AC14 not_found from the service maps to 404 with body { error: "not_found" }', async () => {
    const { service, controller } = setup();
    service.throwNext = new PersonError('not_found');

    const failure = await controller.list(requestWith({ userId: ALICE }), TRIP).catch((e) => e);

    expect(errorBody(failure)).toEqual({ error: 'not_found' });
    expect((failure as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
  });

  it.each<[PersonErrorCode, number]>([
    ['name_required', HttpStatus.BAD_REQUEST],
    ['name_too_long', HttpStatus.BAD_REQUEST],
  ])(
    'F3.AC4 name error %s from the service maps to 400 with body { error }',
    async (code, status) => {
      const { service, controller } = setup();
      service.throwNext = new PersonError(code);

      const failure = await controller
        .add(requestWith({ userId: ALICE }), TRIP, { name: 'x' })
        .catch((e) => e);

      expect(errorBody(failure)).toEqual({ error: code });
      expect((failure as HttpException).getStatus()).toBe(status);
    },
  );

  it('F3.AC5 name_taken from the service maps to 409 with body { error: "name_taken" }', async () => {
    const { service, controller } = setup();
    service.throwNext = new PersonError('name_taken');

    const failure = await controller
      .add(requestWith({ userId: ALICE }), TRIP, { name: 'sam' })
      .catch((e) => e);

    expect(errorBody(failure)).toEqual({ error: 'name_taken' });
    expect((failure as HttpException).getStatus()).toBe(HttpStatus.CONFLICT);
  });

  it('F3.AC9 person_in_use from the service maps to 409 with body { error: "person_in_use" }', async () => {
    const { service, controller } = setup();
    service.throwNext = new PersonError('person_in_use');

    const failure = await controller
      .remove(requestWith({ userId: ALICE }), TRIP, 'person-1')
      .catch((e) => e);

    expect(errorBody(failure)).toEqual({ error: 'person_in_use' });
    expect((failure as HttpException).getStatus()).toBe(HttpStatus.CONFLICT);
  });

  it('F3.AC14 a not_found on remove maps to 404 and never to 403', async () => {
    const { service, controller } = setup();
    service.throwNext = new PersonError('not_found');

    const failure = await controller
      .remove(requestWith({ userId: ALICE }), TRIP, 'person-1')
      .catch((e) => e);

    expect((failure as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect((failure as HttpException).getStatus()).not.toBe(HttpStatus.FORBIDDEN);
  });
});

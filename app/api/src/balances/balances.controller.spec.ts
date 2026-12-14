import 'reflect-metadata';
import { ExecutionContext, HttpException, HttpStatus, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { type AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import type { NewSession, SessionRepository } from '../auth/session.repository';
import { BalancesController } from './balances.controller';
import type { BalanceLogEvent, BalanceLogIds, BalanceLogger, BalanceWarnEvent, BalanceWarnIds } from './balance-logger';
import type { BalanceRepository, BalanceSourceRecord } from './balance.repository';
import { BalancesService } from './balances.service';

const TRIP = 'trip-1';

/** Logger fake that drops events. The tests here check HTTP results, not log lines. */
class NoopBalanceLogger implements BalanceLogger {
  log(_event: BalanceLogEvent, _ids: BalanceLogIds): void {
    return;
  }

  warn(_event: BalanceWarnEvent, _ids: BalanceWarnIds): void {
    return;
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

/** In-memory balance repository. Holds one trip per owner, and returns null for anyone else. */
class FakeBalanceRepository implements BalanceRepository {
  source: BalanceSourceRecord | null = { people: [], expenses: [], payments: [] };
  readonly owners: string[] = [];

  async loadForOwner(userId: string, _tripId: string): Promise<BalanceSourceRecord | null> {
    this.owners.push(userId);
    return this.source;
  }
}

function requestWith(userId?: string): AuthenticatedRequest {
  return { headers: {}, userId };
}

function setup(): { repository: FakeBalanceRepository; controller: BalancesController } {
  const repository = new FakeBalanceRepository();
  const service = new BalancesService(repository, new NoopBalanceLogger());
  const controller = new BalancesController(service);
  return { repository, controller };
}

describe('BalancesController', () => {
  it('F5.AC9 the controller class is guarded by SessionGuard so the balances route is guarded', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, BalancesController) as unknown[];

    expect(guards).toEqual([SessionGuard]);
  });

  it('F5.AC9 the balances route rejects a request with no session and never reaches the handler', async () => {
    const { repository, controller } = setup();
    const guard = new SessionGuard(new FakeSessionRepository());
    // Nest runs the guard before the handler, so the guard's rejection stops the handler.
    const context = { switchToHttp: () => ({ getRequest: () => requestWith() }) } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(repository.owners).toEqual([]);
  });

  it('F5.AC5 a trip with people and no expenses returns every person with balance_cents 0', async () => {
    const { repository, controller } = setup();
    repository.source = {
      people: [
        { id: 'person-1', name: 'Sam' },
        { id: 'person-2', name: 'Lee' },
      ],
      expenses: [],
      payments: [],
    };

    const body = await controller.list(requestWith('user-1'), TRIP);

    expect(body).toEqual({
      balances: [
        { person_id: 'person-1', name: 'Sam', balance_cents: 0 },
        { person_id: 'person-2', name: 'Lee', balance_cents: 0 },
      ],
    });
  });

  it('F5.AC6 a trip with no people returns 200 shape with an empty balances array', async () => {
    const { repository, controller } = setup();
    repository.source = { people: [], expenses: [], payments: [] };

    const body = await controller.list(requestWith('user-1'), TRIP);

    expect(body).toEqual({ balances: [] });
  });

  it('F5.AC9 the owner comes from the session user, and a trip not owned by that user returns 404 not_found', async () => {
    const { repository, controller } = setup();
    repository.source = null;

    const error = await controller.list(requestWith('user-2'), TRIP).catch((caught: unknown) => caught);

    expect(repository.owners).toEqual(['user-2']);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect((error as HttpException).getResponse()).toEqual({ error: 'not_found' });
  });

  it('F5.AC9 a request with no userId on the request is rejected as unauthorized', async () => {
    const { controller } = setup();

    await expect(controller.list(requestWith(), TRIP)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('F5.AC9 a non-balance error passes through to the error handler unchanged', async () => {
    const failing: BalanceRepository = {
      loadForOwner: async () => {
        throw new Error('database down');
      },
    };
    const controller = new BalancesController(new BalancesService(failing, new NoopBalanceLogger()));

    await expect(controller.list(requestWith('user-1'), TRIP)).rejects.toThrow('database down');
  });
});

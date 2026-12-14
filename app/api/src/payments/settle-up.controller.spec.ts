import 'reflect-metadata';
import { ExecutionContext, HttpException, HttpStatus, RequestMethod, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { type AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import type { NewSession, SessionRepository } from '../auth/session.repository';
import type { BalanceRepository, BalanceSourceRecord } from '../balances/balance.repository';
import type { PaymentLogEvent, PaymentLogger } from './payment-logger';
import type {
  DeletePaymentResult,
  PaymentDecision,
  PaymentDraft,
  PaymentRepository,
  RecordPaymentResult,
} from './payment.repository';
import { PaymentsService } from './payments.service';
import { SettleUpController } from './settle-up.controller';

const TRIP = 'trip-1';
const OWNER = 'user-1';
const OTHER = 'user-2';

/** Logger fake that drops events. These tests check HTTP results, not log lines. */
class NoopPaymentLogger implements PaymentLogger {
  log(_event: PaymentLogEvent): void {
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

/**
 * In-memory store for the balance and payment repositories. It holds one trip owned by OWNER.
 * Every call records the user ID it was given, so tests can check the owner came from the session.
 * Other users get null or 'trip_not_found', as the Prisma queries do.
 */
class FakeTripStore implements BalanceRepository, PaymentRepository {
  /** The trip's saved data, or null when the trip is missing. */
  ledger: BalanceSourceRecord | null = {
    people: [
      { id: 'p-a', name: 'Alex' },
      { id: 'p-b', name: 'Sam' },
    ],
    // Sam pays 20.00 split equally, so Alex owes Sam 10.00. The one suggestion is p-a pays p-b 1000.
    expenses: [
      {
        payerId: 'p-b',
        amountCents: 2000,
        shares: [
          { personId: 'p-a', shareCents: 1000 },
          { personId: 'p-b', shareCents: 1000 },
        ],
      },
    ],
    payments: [],
  };
  /** IDs of payments on the trip. Deleted IDs are removed from the set. */
  readonly paymentIds = new Set<string>(['pay-1']);
  /** Every user ID a repository call received, in order. */
  readonly owners: string[] = [];
  /** Drafts inserted by recordForOwner. */
  readonly recorded: PaymentDraft[] = [];
  /** When set, the next delete call throws, as a database failure would. */
  failNextDelete = false;

  async loadForOwner(userId: string, _tripId: string): Promise<BalanceSourceRecord | null> {
    this.owners.push(userId);
    if (userId !== OWNER) {
      return null;
    }
    return this.ledger;
  }

  async recordForOwner(
    userId: string,
    _tripId: string,
    draft: PaymentDraft,
    decide: (ledger: BalanceSourceRecord) => PaymentDecision,
  ): Promise<RecordPaymentResult> {
    this.owners.push(userId);
    if (userId !== OWNER || this.ledger === null) {
      return { status: 'not_found' };
    }
    const decision = decide(this.ledger);
    if (decision === 'stale_suggestion') {
      return { status: 'stale_suggestion' };
    }
    if (decision === 'invalid_payment') {
      return { status: 'invalid_payment' };
    }
    this.recorded.push(draft);
    return {
      status: 'recorded',
      payment: {
        id: 'pay-new',
        tripId: TRIP,
        payerId: draft.payerId,
        payeeId: draft.payeeId,
        amountCents: draft.amountCents,
        createdAt: new Date(0),
      },
    };
  }

  async deleteForOwner(userId: string, _tripId: string, paymentId: string): Promise<DeletePaymentResult> {
    this.owners.push(userId);
    if (this.failNextDelete) {
      this.failNextDelete = false;
      throw new Error('database unavailable');
    }
    if (userId !== OWNER) {
      return 'trip_not_found';
    }
    if (!this.paymentIds.has(paymentId)) {
      return 'payment_not_found';
    }
    this.paymentIds.delete(paymentId);
    return 'removed';
  }
}

function requestWith(userId?: string): AuthenticatedRequest {
  return { headers: {}, userId };
}

function setup(): { store: FakeTripStore; controller: SettleUpController } {
  const store = new FakeTripStore();
  const service = new PaymentsService(store, store, new NoopPaymentLogger());
  const controller = new SettleUpController(service);
  return { store, controller };
}

/** Runs a call that should fail and returns the HttpException it threw. */
async function httpErrorOf(action: () => Promise<unknown>): Promise<HttpException> {
  const error = await action().catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(HttpException);
  return error as HttpException;
}

describe('SettleUpController', () => {
  it('F6.AC13 the controller class is guarded by SessionGuard so every payment route is guarded', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, SettleUpController) as unknown[];

    expect(guards).toEqual([SessionGuard]);
  });

  it('F6.AC13 a request with no session is rejected by the guard and never reaches a handler', async () => {
    const { store } = setup();
    const guard = new SessionGuard(new FakeSessionRepository());
    // Nest runs the guard before any handler, so the guard's rejection stops the handler.
    const context = { switchToHttp: () => ({ getRequest: () => requestWith() }) } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(store.owners).toEqual([]);
  });

  it('F6.AC13 a request with no userId on the request is rejected as unauthorized on every route', async () => {
    const { controller, store } = setup();

    await expect(controller.settleUp(requestWith(), TRIP)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      controller.record(requestWith(), TRIP, { payer_id: 'p-a', payee_id: 'p-b', amount_cents: 1000 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(controller.remove(requestWith(), TRIP, 'pay-1')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(store.owners).toEqual([]);
    expect(store.paymentIds.has('pay-1')).toBe(true);
  });

  it('F6.AC13 GET settle-up on another user trip returns 404 not_found and the owner is the session user', async () => {
    const { controller, store } = setup();

    const error = await httpErrorOf(() => controller.settleUp(requestWith(OTHER), TRIP));

    expect(store.owners).toEqual([OTHER]);
    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(error.getResponse()).toEqual({ error: 'not_found' });
  });

  it('F6.AC13 POST payments on another user trip returns 404 not_found and records nothing', async () => {
    const { controller, store } = setup();

    const error = await httpErrorOf(() =>
      controller.record(requestWith(OTHER), TRIP, { payer_id: 'p-a', payee_id: 'p-b', amount_cents: 1000 }),
    );

    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(error.getResponse()).toEqual({ error: 'not_found' });
    expect(store.recorded).toEqual([]);
  });

  it('F6.AC13 DELETE payment on another user trip returns 404 not_found and removes nothing', async () => {
    const { controller, store } = setup();

    const error = await httpErrorOf(() => controller.remove(requestWith(OTHER), TRIP, 'pay-1'));

    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(error.getResponse()).toEqual({ error: 'not_found' });
    expect(store.paymentIds.has('pay-1')).toBe(true);
  });

  it('F6.AC13 the owner comes from the session even when the POST body names another user', async () => {
    const { controller, store } = setup();

    // A variable avoids the excess-property check, so the extra owner fields reach the handler.
    const sent = {
      payer_id: 'p-a',
      payee_id: 'p-b',
      amount_cents: 1000,
      owner_id: OTHER,
      user_id: OTHER,
    };
    const body = await controller.record(requestWith(OWNER), TRIP, sent);

    expect(store.owners).toEqual([OWNER]);
    expect(store.recorded).toEqual([{ payerId: 'p-a', payeeId: 'p-b', amountCents: 1000 }]);
    expect(body.payment.amount_cents).toBe(1000);
  });

  it('F6.AC10 DELETE of a payment already deleted in another tab returns 404 payment_not_found', async () => {
    const { controller, store } = setup();

    await expect(controller.remove(requestWith(OWNER), TRIP, 'pay-1')).resolves.toBeUndefined();
    const error = await httpErrorOf(() => controller.remove(requestWith(OWNER), TRIP, 'pay-1'));

    expect(store.paymentIds.has('pay-1')).toBe(false);
    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(error.getResponse()).toEqual({ error: 'payment_not_found' });
  });

  it('F6.AC10 DELETE of a payment ID that is not on this trip returns 404 payment_not_found', async () => {
    const { controller, store } = setup();

    const error = await httpErrorOf(() => controller.remove(requestWith(OWNER), TRIP, 'pay-missing'));

    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(error.getResponse()).toEqual({ error: 'payment_not_found' });
    expect(store.paymentIds.has('pay-1')).toBe(true);
  });

  it('F6.AC6 POST payments with a missing or unknown ID returns 400 invalid_payment and records nothing', async () => {
    const { controller, store } = setup();

    const error = await httpErrorOf(() =>
      controller.record(requestWith(OWNER), TRIP, { payer_id: 'p-a', amount_cents: 1000 }),
    );

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse()).toEqual({ error: 'invalid_payment' });
    expect(store.recorded).toEqual([]);
  });

  it('F6.AC6 POST payments with payer equal to payee returns 400 invalid_payment', async () => {
    const { controller } = setup();

    const error = await httpErrorOf(() =>
      controller.record(requestWith(OWNER), TRIP, { payer_id: 'p-a', payee_id: 'p-a', amount_cents: 1000 }),
    );

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse()).toEqual({ error: 'invalid_payment' });
  });

  it('F6.AC6 POST payments with an amount that is not a positive integer returns 400 invalid_payment', async () => {
    const { controller } = setup();

    for (const amount of [0, -100, 10.5, '1000', null, undefined]) {
      const error = await httpErrorOf(() =>
        controller.record(requestWith(OWNER), TRIP, { payer_id: 'p-a', payee_id: 'p-b', amount_cents: amount }),
      );
      expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(error.getResponse()).toEqual({ error: 'invalid_payment' });
    }
  });

  it('F6.AC6 POST payments that do not match a current suggestion returns 409 stale_suggestion and records nothing', async () => {
    const { controller, store } = setup();

    const error = await httpErrorOf(() =>
      controller.record(requestWith(OWNER), TRIP, { payer_id: 'p-a', payee_id: 'p-b', amount_cents: 999 }),
    );

    expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(error.getResponse()).toEqual({ error: 'stale_suggestion' });
    expect(store.recorded).toEqual([]);
  });

  it('F6.AC6 POST payments that match the current suggestion returns 201 body with the payment', async () => {
    const { controller, store } = setup();

    const body = await controller.record(requestWith(OWNER), TRIP, {
      payer_id: 'p-a',
      payee_id: 'p-b',
      amount_cents: 1000,
    });

    expect(body).toEqual({
      payment: {
        id: 'pay-new',
        payer: { id: 'p-a', name: 'Alex' },
        payee: { id: 'p-b', name: 'Sam' },
        amount_cents: 1000,
      },
    });
    expect(store.recorded).toEqual([{ payerId: 'p-a', payeeId: 'p-b', amountCents: 1000 }]);
  });

  it('F6.AC15 a repository failure on POST payments reaches the error handler as the original error', async () => {
    const { controller, store } = setup();
    // The Prisma adapter is not reached in this unit test, so the failure is forced on the fake.
    store.recordForOwner = async (): Promise<RecordPaymentResult> => {
      throw new Error('database unavailable');
    };

    const error = await controller
      .record(requestWith(OWNER), TRIP, { payer_id: 'p-a', payee_id: 'p-b', amount_cents: 1000 })
      .catch((caught: unknown) => caught);

    expect(error).not.toBeInstanceOf(HttpException);
    expect((error as Error).message).toBe('database unavailable');
  });

  it('F6.AC13 GET settle-up returns suggestions and payments for the owner', async () => {
    const { controller } = setup();

    const body = await controller.settleUp(requestWith(OWNER), TRIP);

    expect(body).toEqual({
      suggestions: [
        {
          payer: { id: 'p-a', name: 'Alex' },
          payee: { id: 'p-b', name: 'Sam' },
          amount_cents: 1000,
        },
      ],
      payments: [],
    });
  });

  it('F6.R12 the controller has only GET, POST and DELETE routes, so payments are never edited', () => {
    const methods = ['settleUp', 'record', 'remove'].map((name) =>
      Reflect.getMetadata(METHOD_METADATA, SettleUpController.prototype[name as keyof SettleUpController]),
    );

    expect(methods).toEqual([RequestMethod.GET, RequestMethod.POST, RequestMethod.DELETE]);
  });
});

import { Inject, Injectable } from '@nestjs/common';
import { type BalanceRepository, type BalanceSourceRecord } from '../balances/balance.repository';
import { BALANCE_REPOSITORY } from '../balances/balances.service';
import { checkPaymentInput, type PaymentInput } from '../domain/payment-rules';
import { computeBalances } from '../domain/balance-rules';
import { suggestPayments, type SuggestedPayment } from '../domain/settle-rules';
import { PAYMENT_LOGGER, type PaymentLogger } from './payment-logger';
import { type PaymentDecision, type PaymentDraft, type PaymentRepository } from './payment.repository';

/** Injection token for the PaymentRepository interface. */
export const PAYMENT_REPOSITORY = Symbol('PAYMENT_REPOSITORY');

/**
 * Error codes the payments service throws. `not_found` covers a trip that is not the user's or
 * does not exist (F6.R14). `payment_not_found` covers a payment that is not on this trip (F6.R10).
 */
export type PaymentErrorCode = 'not_found' | 'payment_not_found' | 'invalid_payment' | 'stale_suggestion';

/** A failure with the error code the API returns (spec API contract). */
export class PaymentError extends Error {
  readonly code: PaymentErrorCode;

  constructor(code: PaymentErrorCode) {
    super(code);
    this.name = 'PaymentError';
    this.code = code;
  }
}

/** A person as shown in the Settle up section. */
export interface SettleUpPerson {
  id: string;
  name: string;
}

/** One suggested payment, calculated on this read and not stored (F6.R1, F6.R4). */
export interface SettleUpSuggestion {
  payer: SettleUpPerson;
  payee: SettleUpPerson;
  amountCents: number;
}

/** One recorded payment, newest added first (F6.R9). */
export interface SettleUpPayment {
  id: string;
  payer: SettleUpPerson;
  payee: SettleUpPerson;
  amountCents: number;
}

/** What the Settle up section shows for a trip (F6.R1, F6.R9). */
export interface SettleUpView {
  suggestions: SettleUpSuggestion[];
  payments: SettleUpPayment[];
}

/**
 * The suggested payments for a ledger, calculated from its current balances (F6.R1, F6.R4).
 * Pure: it reads the ledger and returns new values.
 */
function currentSuggestions(ledger: BalanceSourceRecord): SuggestedPayment[] {
  const balances = computeBalances(
    ledger.people.map((person) => ({ id: person.id })),
    ledger.expenses,
    ledger.payments,
  );
  return suggestPayments(balances);
}

/** Returns a lookup that copies a person's ID and name from the ledger. Throws on an unknown ID. */
function personLookup(ledger: BalanceSourceRecord): (personId: string) => SettleUpPerson {
  const peopleById = new Map<string, SettleUpPerson>();
  for (const person of ledger.people) {
    peopleById.set(person.id, { id: person.id, name: person.name });
  }
  // Every payment names two people from the same trip, so a missing name is a data error.
  return (personId: string): SettleUpPerson => {
    const person = peopleById.get(personId);
    if (person === undefined) {
      throw new Error(`payment names a person who is not on the trip: ${personId}`);
    }
    return { ...person };
  };
}

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(BALANCE_REPOSITORY) private readonly balances: BalanceRepository,
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(PAYMENT_LOGGER) private readonly logger: PaymentLogger,
  ) {}

  /**
   * Returns the suggested payments and the recorded payments for a trip the user owns.
   * Suggestions are calculated from the current balances on every call and never stored (F6.R4).
   * Throws PaymentError('not_found') when the trip is not the user's or does not exist.
   * With no people, both lists are empty (F6.R18). Zero balances give no suggestions (F6.R19).
   */
  async settleUp(userId: string, tripId: string): Promise<SettleUpView> {
    const ledger = await this.balances.loadForOwner(userId, tripId);
    if (ledger === null) {
      throw new PaymentError('not_found');
    }

    const personOrThrow = personLookup(ledger);
    const suggested = currentSuggestions(ledger);

    return {
      suggestions: suggested.map((suggestion) => ({
        payer: personOrThrow(suggestion.payerId),
        payee: personOrThrow(suggestion.payeeId),
        amountCents: suggestion.amountCents,
      })),
      // The repository returns payments newest added first, and the order is kept.
      payments: ledger.payments.map((payment) => ({
        id: payment.id,
        payer: personOrThrow(payment.payerId),
        payee: personOrThrow(payment.payeeId),
        amountCents: payment.amountCents,
      })),
    };
  }

  /**
   * Records a suggested payment as paid (F6.R5, F6.R6). The check and the insert run in one
   * repository transaction. Throws PaymentError: 'invalid_payment' for a bad draft or a person
   * not on the trip, 'stale_suggestion' when no current suggestion matches the draft exactly,
   * and 'not_found' for a trip that is not the user's. A repository failure is rethrown, so nothing
   * is saved and the error reaches the error handler. Logs IDs only.
   */
  async record(userId: string, tripId: string, input: PaymentInput): Promise<SettleUpPayment> {
    const checked = checkPaymentInput(input);
    if (checked === 'invalid_payment') {
      throw new PaymentError('invalid_payment');
    }
    const draft: PaymentDraft = {
      payerId: checked.payerId,
      payeeId: checked.payeeId,
      amountCents: checked.amountCents,
    };

    // decide runs inside the transaction and keeps the ledger it checked, so the names for the result come from that snapshot.
    const seen: { ledger?: BalanceSourceRecord } = {};
    const decide = (ledger: BalanceSourceRecord): PaymentDecision => {
      seen.ledger = ledger;
      const onTrip = new Set(ledger.people.map((person) => person.id));
      if (!onTrip.has(draft.payerId) || !onTrip.has(draft.payeeId)) {
        return 'invalid_payment';
      }
      const matches = currentSuggestions(ledger).some(
        (suggestion) =>
          suggestion.payerId === draft.payerId &&
          suggestion.payeeId === draft.payeeId &&
          suggestion.amountCents === draft.amountCents,
      );
      return matches ? 'ok' : 'stale_suggestion';
    };

    const result = await this.payments.recordForOwner(userId, tripId, draft, decide);
    switch (result.status) {
      case 'not_found':
        this.logger.log({ action: 'not_found', userId, tripId });
        throw new PaymentError('not_found');
      case 'stale_suggestion':
        this.logger.log({ action: 'stale', userId, tripId });
        throw new PaymentError('stale_suggestion');
      case 'invalid_payment':
        throw new PaymentError('invalid_payment');
      case 'recorded': {
        const ledger = seen.ledger;
        if (ledger === undefined) {
          throw new Error('payment recorded without a checked ledger');
        }
        const personOrThrow = personLookup(ledger);
        const payment = result.payment;
        this.logger.log({ action: 'record', userId, tripId, paymentId: payment.id });
        return {
          id: payment.id,
          payer: personOrThrow(payment.payerId),
          payee: personOrThrow(payment.payeeId),
          amountCents: payment.amountCents,
        };
      }
    }
  }

  /**
   * Deletes a recorded payment on one of the user's trips (F6.R10, F6.R14). The confirmation is
   * in the UI (F6.R11). Throws PaymentError: 'not_found' for a trip that is not the user's or does
   * not exist, and 'payment_not_found' for a payment that is not on this trip. A repository failure
   * is rethrown. Logs IDs only.
   */
  async remove(userId: string, tripId: string, paymentId: string): Promise<void> {
    const result = await this.payments.deleteForOwner(userId, tripId, paymentId);
    if (result === 'removed') {
      this.logger.log({ action: 'delete', userId, tripId, paymentId });
      return;
    }
    this.logger.log({ action: 'not_found', userId, tripId, paymentId });
    if (result === 'trip_not_found') {
      throw new PaymentError('not_found');
    }
    throw new PaymentError('payment_not_found');
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { type BalanceRepository } from '../balances/balance.repository';
import { BALANCE_REPOSITORY } from '../balances/balances.service';
import { computeBalances } from '../domain/balance-rules';
import { suggestPayments } from '../domain/settle-rules';

export type PaymentErrorCode = 'not_found';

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

@Injectable()
export class PaymentsService {
  constructor(@Inject(BALANCE_REPOSITORY) private readonly balances: BalanceRepository) {}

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

    const peopleById = new Map<string, SettleUpPerson>();
    for (const person of ledger.people) {
      peopleById.set(person.id, { id: person.id, name: person.name });
    }
    // Every payment names two people from the same trip, so a missing name is a data error.
    const personOrThrow = (personId: string): SettleUpPerson => {
      const person = peopleById.get(personId);
      if (person === undefined) {
        throw new Error(`payment names a person who is not on the trip: ${personId}`);
      }
      return { ...person };
    };

    const balances = computeBalances(
      ledger.people.map((person) => ({ id: person.id })),
      ledger.expenses,
      ledger.payments,
    );
    const suggested = suggestPayments(balances);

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
}

import { Injectable, Logger } from '@nestjs/common';

/** Injection token for the PaymentLogger port. */
export const PAYMENT_LOGGER = Symbol('PAYMENT_LOGGER');

/**
 * A payment event the service logs. It carries IDs only: no amount, no person name and no
 * session token (F6.R14, project logging rules). `paymentId` is absent when no payment exists yet.
 */
export interface PaymentLogEvent {
  action: 'record' | 'stale' | 'delete' | 'not_found';
  userId: string;
  tripId: string;
  paymentId?: string;
}

/** Port the payments service logs through. The Nest adapter is NestPaymentLogger. */
export interface PaymentLogger {
  log(event: PaymentLogEvent): void;
}

/** Writes payment events at info level through the Nest Logger. */
@Injectable()
export class NestPaymentLogger implements PaymentLogger {
  private readonly logger = new Logger('Payments');

  log(event: PaymentLogEvent): void {
    const paymentPart = event.paymentId === undefined ? '' : ` paymentId=${event.paymentId}`;
    this.logger.log(
      `payment.${event.action} userId=${event.userId} tripId=${event.tripId}${paymentPart}`,
    );
  }
}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BalancesModule } from '../balances/balances.module';
import { NestPaymentLogger, PAYMENT_LOGGER } from './payment-logger';
import { PAYMENT_REPOSITORY, PaymentsService } from './payments.service';
import { PrismaPaymentRepository } from './prisma-payment.repository';
import { SettleUpController } from './settle-up.controller';

// AuthModule gives SessionGuard and PrismaService. BalancesModule gives the balance repository.
@Module({
  imports: [AuthModule, BalancesModule],
  controllers: [SettleUpController],
  providers: [
    { provide: PAYMENT_REPOSITORY, useClass: PrismaPaymentRepository },
    { provide: PAYMENT_LOGGER, useClass: NestPaymentLogger },
    PaymentsService,
  ],
})
export class PaymentsModule {}

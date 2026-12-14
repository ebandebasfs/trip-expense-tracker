import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BalancesController } from './balances.controller';
import { BALANCE_LOGGER, NestBalanceLogger } from './balance-logger';
import { BALANCE_REPOSITORY, BalancesService } from './balances.service';
import { PrismaBalanceRepository } from './prisma-balance.repository';

// PrismaService and SessionGuard come from AuthModule, so the app keeps one PrismaService.
@Module({
  imports: [AuthModule],
  controllers: [BalancesController],
  providers: [
    { provide: BALANCE_REPOSITORY, useClass: PrismaBalanceRepository },
    { provide: BALANCE_LOGGER, useClass: NestBalanceLogger },
    BalancesService,
  ],
  // The payments module reads the same balance repository to check suggestions (F6.R13).
  exports: [BALANCE_REPOSITORY],
})
export class BalancesModule {}

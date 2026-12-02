import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EXPENSE_LOGGER, NestExpenseLogger } from './expense-logger';
import { ExpensesController } from './expenses.controller';
import { PrismaExpenseRepository } from './prisma-expense.repository';
import { EXPENSE_REPOSITORY, ExpensesService } from './expenses.service';

// PrismaService and SessionGuard come from AuthModule, so the app keeps one PrismaService.
@Module({
  imports: [AuthModule],
  controllers: [ExpensesController],
  providers: [
    { provide: EXPENSE_REPOSITORY, useClass: PrismaExpenseRepository },
    { provide: EXPENSE_LOGGER, useClass: NestExpenseLogger },
    ExpensesService,
  ],
})
export class ExpensesModule {}

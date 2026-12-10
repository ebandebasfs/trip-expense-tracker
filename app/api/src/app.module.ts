import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BalancesModule } from './balances/balances.module';
import { ExpensesModule } from './expenses/expenses.module';
import { PaymentsModule } from './payments/payments.module';
import { PeopleModule } from './people/people.module';
import { TripsModule } from './trips/trips.module';

@Module({
  imports: [AuthModule, TripsModule, PeopleModule, ExpensesModule, BalancesModule, PaymentsModule],
  controllers: [],
  providers: [],
})
export class AppModule {}

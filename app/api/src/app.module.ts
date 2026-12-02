import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { PeopleModule } from './people/people.module';
import { TripsModule } from './trips/trips.module';

@Module({
  imports: [AuthModule, TripsModule, PeopleModule],
  controllers: [],
  providers: [],
})
export class AppModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NestPeopleLogger, PEOPLE_LOGGER } from './people-logger';
import { PeopleController } from './people.controller';
import { PrismaPersonRepository } from './prisma-person.repository';
import { PERSON_REPOSITORY, PeopleService } from './people.service';

// PrismaService and SessionGuard come from AuthModule, so the app keeps one PrismaService.
@Module({
  imports: [AuthModule],
  controllers: [PeopleController],
  providers: [
    { provide: PERSON_REPOSITORY, useClass: PrismaPersonRepository },
    { provide: PEOPLE_LOGGER, useClass: NestPeopleLogger },
    PeopleService,
  ],
})
export class PeopleModule {}

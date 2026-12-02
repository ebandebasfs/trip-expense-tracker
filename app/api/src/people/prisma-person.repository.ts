import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  NameTakenError,
  type PersonRecord,
  type PersonRepository,
  type RemovePersonResult,
} from './person.repository';

/** Prisma error code for a unique constraint violation. */
const UNIQUE_CONSTRAINT_CODE = 'P2002';
/** Prisma error code for a foreign key violation. */
const FOREIGN_KEY_CODE = 'P2003';

/** The Prisma known-request error code, or undefined for any other error. */
function prismaErrorCode(error: unknown): string | undefined {
  return error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
}

const PERSON_SELECT = { id: true, tripId: true, name: true, createdAt: true } as const;

/**
 * Prisma implementation of PersonRepository.
 * Every query reaches the trip through the Person.trip relation and filters on userId
 * together with the trip ID, so another user's trip is never matched.
 * Uses parameterized calls only.
 */
@Injectable()
export class PrismaPersonRepository implements PersonRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listForOwner(userId: string, tripId: string): Promise<PersonRecord[] | null> {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, userId },
      select: { id: true },
    });
    if (!trip) {
      return null;
    }
    return this.prisma.person.findMany({
      where: { tripId, trip: { userId } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: PERSON_SELECT,
    });
  }

  async createForOwner(
    userId: string,
    tripId: string,
    name: string,
    nameKey: string,
  ): Promise<PersonRecord | null> {
    const trip = await this.prisma.trip.findFirst({
      where: { id: tripId, userId },
      select: { id: true },
    });
    if (!trip) {
      return null;
    }
    try {
      return await this.prisma.person.create({
        data: { tripId, name, nameKey },
        select: PERSON_SELECT,
      });
    } catch (error) {
      const code = prismaErrorCode(error);
      // Person has only the primary key and (tripId, nameKey) as unique constraints,
      // so any P2002 here is a duplicate name, including a racing second add.
      if (code === UNIQUE_CONSTRAINT_CODE) {
        throw new NameTakenError();
      }
      // The trip was deleted after the owner check, so the foreign key fails.
      if (code === FOREIGN_KEY_CODE) {
        return null;
      }
      throw error;
    }
  }

  async removeForOwner(
    userId: string,
    tripId: string,
    personId: string,
  ): Promise<RemovePersonResult> {
    // deleteMany does not throw when no row matches, so a malformed or foreign ID returns not_found.
    const result = await this.prisma.person.deleteMany({
      where: { id: personId, tripId, trip: { userId } },
    });
    return result.count > 0 ? 'removed' : 'not_found';
  }
}

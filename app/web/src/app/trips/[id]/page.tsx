'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AddPersonForm } from '../../../components/add-person-form';
import { PeopleList } from '../../../components/people-list';
import { Card, CardContent } from '../../../components/ui/card';
import { buttonVariants } from '../../../components/ui/button';
import {
  ApiError,
  GENERIC_ERROR_MESSAGE,
  apiClient,
  type Person,
  type Trip,
} from '../../../lib/api-client';

const TRIP_NOT_FOUND_MESSAGE = 'This trip could not be found.';
const BACK_TO_TRIPS_LABEL = 'Back to trips';

/**
 * Trip page (F2.R9, F3 spec People). Shows the trip name, then the People section: the heading, the
 * add form, and the trip's people list. A missing trip and another user's trip both get the same not-found message. A
 * logged-out visitor is sent to Log in by the route rules (F1.T11).
 */
export default function TripPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  // Null until the trip has loaded.
  const [trip, setTrip] = useState<Trip | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);

  // The trip's people, oldest added first (F3.R7, F3.R8).
  const [people, setPeople] = useState<Person[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleFailed, setPeopleFailed] = useState(false);
  // The People heading. The list moves focus here after a removal (F3.AC8).
  const peopleHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    setTrip(null);
    setNotFound(false);
    setFailed(false);

    apiClient.getTrip(id).then(
      (loaded) => {
        if (active) setTrip(loaded);
      },
      (error: unknown) => {
        if (!active) return;
        // A session-expired 401 is already redirecting to Log in, so no message is shown.
        if (error instanceof ApiError && error.sessionExpired) {
          return;
        }
        if (error instanceof ApiError && error.status === 404) {
          setNotFound(true);
          return;
        }
        setFailed(true);
      },
    );

    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    let active = true;
    setPeople([]);
    setPeopleLoading(true);
    setPeopleFailed(false);

    apiClient.listPeople(id).then(
      (loaded) => {
        if (!active) return;
        setPeople(loaded);
        setPeopleLoading(false);
      },
      (error: unknown) => {
        if (!active) return;
        // A session-expired 401 is already redirecting to Log in, so the list stays in its loading state.
        if (error instanceof ApiError && error.sessionExpired) {
          return;
        }
        setPeopleLoading(false);
        setPeopleFailed(true);
      },
    );

    return () => {
      active = false;
    };
  }, [id]);

  // A saved person goes to the bottom of the list, without a reload (F3.AC1).
  function handlePersonAdded(person: Person) {
    setPeople((current) => [...current, person]);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col space-y-6 px-4 py-10">
      <Card className="w-full">
        <CardContent className="space-y-6">
          {notFound ? (
            <p role="alert" className="text-sm text-destructive">
              {TRIP_NOT_FOUND_MESSAGE}
            </p>
          ) : failed ? (
            <p role="alert" className="text-sm text-destructive">
              {GENERIC_ERROR_MESSAGE}
            </p>
          ) : trip !== null ? (
            <h1 className="text-2xl font-semibold tracking-tight">{trip.name}</h1>
          ) : null}
          <p>
            <Link href="/trips" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              {BACK_TO_TRIPS_LABEL}
            </Link>
          </p>
        </CardContent>
      </Card>

      {trip !== null && (
        <section className="w-full space-y-4">
          <h2 ref={peopleHeadingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            People
          </h2>
          <AddPersonForm
            addPerson={(name) => apiClient.addPerson(id, name)}
            onAdded={handlePersonAdded}
          />
          {peopleFailed ? (
            <p role="alert" className="text-sm text-destructive">
              {GENERIC_ERROR_MESSAGE}
            </p>
          ) : (
            <PeopleList
              people={people}
              loading={peopleLoading}
              removePerson={(personId) => apiClient.removePerson(id, personId)}
              headingRef={peopleHeadingRef}
            />
          )}
        </section>
      )}
    </main>
  );
}

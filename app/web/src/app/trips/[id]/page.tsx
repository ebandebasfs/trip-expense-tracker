'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AddPersonForm } from '../../../components/add-person-form';
import { ExpenseForm } from '../../../components/expense-form';
import { BalancesPanel } from '../../../components/balances-panel';
import { ExpenseList } from '../../../components/expense-list';
import { PeopleList } from '../../../components/people-list';
import { SettleUpPanel } from '../../../components/settle-up-panel';
import { Card, CardContent } from '../../../components/ui/card';
import { buttonVariants } from '../../../components/ui/button';
import {
  ApiError,
  GENERIC_ERROR_MESSAGE,
  apiClient,
  type Expense,
  type Person,
  type Trip,
} from '../../../lib/api-client';

const TRIP_NOT_FOUND_MESSAGE = 'This trip could not be found.';
const BACK_TO_TRIPS_LABEL = 'Back to trips';

/** True when the server says the item is not on this trip (the list rows use the same code). */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404 && error.message === 'not_found';
}

/**
 * Trip page (F2.R9, F3 spec People, F4 spec Expenses). Shows the trip name, then the People section,
 * then the Expenses section, then the Balances section (F5 spec), then the Settle up section (F6 spec).
 * The page holds the trip's people, so
 * the expense form and the People section read the same list. A missing trip and another user's trip
 * both get the same not-found message. A logged-out visitor is sent to Log in by the route rules (F1.T11).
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

  // The trip's expenses, newest added first (F4.R7).
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expensesLoading, setExpensesLoading] = useState(true);
  const [expensesFailed, setExpensesFailed] = useState(false);
  // The Expenses heading. The list moves focus here after a delete (F4.AC10).
  const expensesHeadingRef = useRef<HTMLHeadingElement>(null);

  // Bumped after each saved change, so the Balances section reloads without a page reload (F5.R13).
  const [balanceVersion, setBalanceVersion] = useState(0);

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

  useEffect(() => {
    let active = true;
    setExpenses([]);
    setExpensesLoading(true);
    setExpensesFailed(false);

    apiClient.listExpenses(id).then(
      (loaded) => {
        if (!active) return;
        setExpenses(loaded);
        setExpensesLoading(false);
      },
      (error: unknown) => {
        if (!active) return;
        // A session-expired 401 is already redirecting to Log in, so the list stays in its loading state.
        if (error instanceof ApiError && error.sessionExpired) {
          return;
        }
        setExpensesLoading(false);
        setExpensesFailed(true);
      },
    );

    return () => {
      active = false;
    };
  }, [id]);

  // A saved person goes to the bottom of the list, without a reload (F3.AC1).
  function handlePersonAdded(person: Person) {
    setPeople((current) => [...current, person]);
    setBalanceVersion((version) => version + 1);
  }

  // A removed person's balance is dropped by the Balances reload (F5.R13).
  function handlePersonRemoved() {
    setBalanceVersion((version) => version + 1);
  }

  // A removed person leaves the page's list too, so the expense form stops offering them. A person
  // already gone from the trip (not_found) is dropped the same way.
  async function removePersonFromTrip(personId: string): Promise<void> {
    try {
      await apiClient.removePerson(id, personId);
    } catch (error) {
      if (isNotFound(error)) {
        setPeople((current) => current.filter((person) => person.id !== personId));
      }
      throw error;
    }
    setPeople((current) => current.filter((person) => person.id !== personId));
  }

  // A saved expense goes to the top of the list, without a reload (F4.AC1).
  function handleExpenseAdded(expense: Expense) {
    setExpenses((current) => [expense, ...current]);
    setBalanceVersion((version) => version + 1);
  }

  // A deleted expense is dropped from the Balances figures by a reload (F5.R13).
  function handleExpenseDeleted() {
    setBalanceVersion((version) => version + 1);
  }

  // A recorded or deleted payment changes the balances, so Settle up and Balances both reload (F6.R8).
  function handleSettleUpChanged() {
    setBalanceVersion((version) => version + 1);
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
              removePerson={removePersonFromTrip}
              headingRef={peopleHeadingRef}
              onChanged={handlePersonRemoved}
            />
          )}
        </section>
      )}

      {trip !== null && (
        <section className="w-full space-y-4">
          <h2 ref={expensesHeadingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            Expenses
          </h2>
          {/*
            The form waits for the people. The no-people message never shows while they load, and a
            failed people load already shows its message in the People section.
          */}
          {peopleLoading || peopleFailed ? null : (
            <ExpenseForm
              people={people}
              addExpense={(expense) => apiClient.addExpense(id, expense)}
              onAdded={handleExpenseAdded}
            />
          )}
          {expensesFailed ? (
            <p role="alert" className="text-sm text-destructive">
              {GENERIC_ERROR_MESSAGE}
            </p>
          ) : (
            <ExpenseList
              expenses={expenses}
              loading={expensesLoading}
              deleteExpense={(expenseId) => apiClient.deleteExpense(id, expenseId)}
              headingRef={expensesHeadingRef}
              onChanged={handleExpenseDeleted}
            />
          )}
        </section>
      )}

      {trip !== null && <BalancesPanel tripId={id} refreshKey={balanceVersion} />}

      {trip !== null && (
        <SettleUpPanel tripId={id} refreshKey={balanceVersion} onChanged={handleSettleUpChanged} />
      )}
    </main>
  );
}

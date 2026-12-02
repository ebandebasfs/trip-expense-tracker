'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, type Person } from '../lib/api-client';
import {
  PERSON_NAME_EMPTY_MESSAGE,
  PERSON_NAME_TOO_LONG_MESSAGE,
  normalizePersonName,
  validatePersonName,
} from '../lib/person-validation';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';

export const PERSON_ADDED_MESSAGE = 'Person added.';
export const PERSON_NAME_TAKEN_MESSAGE = 'Someone on this trip already has that name.';
export const ADD_PERSON_FAILED_MESSAGE = 'Could not add this person. Try again.';

export interface AddPersonFormProps {
  /** Rejects with an ApiError when the person is not saved. */
  addPerson: (name: string) => Promise<Person>;
  /** Called with the new person once it is saved. */
  onAdded: (person: Person) => void;
}

/** Maps a server error code to the message the form shows under the name field (F3.R3, F3.R4). */
function nameErrorMessage(error: ApiError): string | null {
  if (error.status === 409 && error.message === 'name_taken') {
    return PERSON_NAME_TAKEN_MESSAGE;
  }
  if (error.status === 400 && error.message === 'name_required') {
    return PERSON_NAME_EMPTY_MESSAGE;
  }
  if (error.status === 400 && error.message === 'name_too_long') {
    return PERSON_NAME_TOO_LONG_MESSAGE;
  }
  return null;
}

/**
 * Add person form (F3 spec, People). Checks the name before any request. On success it clears the
 * field and reports the new person. On failure it keeps the typed name.
 */
export function AddPersonForm({ addPerson, onAdded }: AddPersonFormProps) {
  const ids = useId();
  const nameId = `${ids}-name`;
  const errorId = `${ids}-error`;

  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Guards against a second submit in the same tick, before the disabled button renders.
  const pendingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) {
      return;
    }

    setStatus(null);
    const problem = validatePersonName(name);
    if (problem) {
      setError(problem.message);
      nameRef.current?.focus();
      return;
    }

    setError(null);
    pendingRef.current = true;
    setPending(true);
    let person: Person;
    try {
      person = await addPerson(normalizePersonName(name));
    } catch (caught) {
      pendingRef.current = false;
      setPending(false);
      // A session-expired 401 is already redirecting to Log in, so no message is shown.
      if (caught instanceof ApiError && caught.sessionExpired) {
        return;
      }
      const fieldMessage = caught instanceof ApiError ? nameErrorMessage(caught) : null;
      setError(fieldMessage ?? ADD_PERSON_FAILED_MESSAGE);
      nameRef.current?.focus();
      return;
    }

    setName('');
    setStatus(PERSON_ADDED_MESSAGE);
    pendingRef.current = false;
    setPending(false);
    // Outside the try, so an error thrown by the parent is not reported as a failed add.
    onAdded(person);
  }

  return (
    <Card className="w-full">
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor={nameId}>Person name</Label>
            <Input
              id={nameId}
              ref={nameRef}
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            />
            {error && (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={pending}>
            Add person
          </Button>

          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {status}
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

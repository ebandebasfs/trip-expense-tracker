'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { ApiError, type Person } from '../lib/api-client';
import { Button } from './ui/button';

export const LOADING_PEOPLE_MESSAGE = 'Loading people…';
export const EMPTY_PEOPLE_MESSAGE = 'No people yet. Add the people on this trip.';
export const PERSON_REMOVED_MESSAGE = 'Person removed.';
export const PERSON_IN_USE_MESSAGE =
  "This person is in an expense or payment, so they can't be removed.";
export const REMOVE_PERSON_FAILED_MESSAGE = 'Could not remove this person. Try again.';
export const PERSON_NOT_FOUND_MESSAGE = 'This person is no longer on this trip.';

export interface PeopleListProps {
  /** The trip's people, oldest added first (F3.R8). */
  people: Person[];
  /** True while the list is loading. The loading message replaces the rows. */
  loading: boolean;
  /** Rejects with an ApiError whose message is the server code when the person is not removed. */
  removePerson: (personId: string) => Promise<void>;
  /** The People heading, which the trip page renders. Focus goes here after a removal (F3.AC8). */
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Called once after a successful removal, so the Balances section reloads (F5.R13). Not called on failure. */
  onChanged?: () => void;
}

/** True when the server refused the removal because the person is in an expense or payment (F3.R10). */
function isPersonInUse(error: ApiError): boolean {
  return error.status === 409 && error.message === 'person_in_use';
}

/** True when the person was already gone from the trip. The row is removed with a message. */
function isPersonNotFound(error: ApiError): boolean {
  return error.status === 404 && error.message === 'not_found';
}

/**
 * People list with remove confirmation (F3 spec, People). The People heading is rendered by the trip
 * page, not here. Rows keep the order given. Remove opens a confirmation panel on the row. A
 * successful or not-found removal drops the row. Any other failure keeps the row and says why on it.
 */
export function PeopleList({
  people,
  loading,
  removePerson,
  headingRef,
  onChanged,
}: PeopleListProps) {
  const baseId = useId();
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowMessages, setRowMessages] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);

  // Guards against a second confirm in the same tick, before the disabled button renders.
  const busyRef = useRef(false);
  // Set when a removal drops a row, so focus moves once the list has rendered.
  const focusAfterRemoveRef = useRef(false);
  const emptyRef = useRef<HTMLParagraphElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const removeButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const visible = people.filter((person) => !removedIds.includes(person.id));

  // After a removal, focus goes to the empty message if the list is now empty, else to the heading.
  useEffect(() => {
    if (!focusAfterRemoveRef.current) {
      return;
    }
    focusAfterRemoveRef.current = false;
    if (visible.length === 0) {
      emptyRef.current?.focus();
    } else {
      headingRef.current?.focus();
    }
  });

  // The panel takes focus when it opens.
  useEffect(() => {
    if (openId !== null) {
      panelRef.current?.focus();
    }
  }, [openId]);

  function clearRowMessage(personId: string) {
    setRowMessages((current) => {
      const next = { ...current };
      delete next[personId];
      return next;
    });
  }

  function openPanel(personId: string) {
    clearRowMessage(personId);
    setOpenId(personId);
  }

  function closePanel(personId: string) {
    setOpenId(null);
    removeButtonRefs.current.get(personId)?.focus();
  }

  function dropRow(personId: string, message: string) {
    focusAfterRemoveRef.current = true;
    setRemovedIds((current) => [...current, personId]);
    setOpenId(null);
    setStatus(message);
  }

  async function confirmRemove(personId: string) {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusyId(personId);
    setStatus(null);
    clearRowMessage(personId);
    try {
      await removePerson(personId);
      onChanged?.();
      dropRow(personId, PERSON_REMOVED_MESSAGE);
    } catch (caught) {
      setOpenId(null);
      if (caught instanceof ApiError && caught.sessionExpired) {
        // A session-expired 401 is already redirecting to Log in, so no message is shown.
        return;
      }
      if (caught instanceof ApiError && isPersonNotFound(caught)) {
        dropRow(personId, PERSON_NOT_FOUND_MESSAGE);
        return;
      }
      const message =
        caught instanceof ApiError && isPersonInUse(caught)
          ? PERSON_IN_USE_MESSAGE
          : REMOVE_PERSON_FAILED_MESSAGE;
      setRowMessages((current) => ({ ...current, [personId]: message }));
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>, personId: string) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel(personId);
    }
  }

  return (
    <div className="w-full space-y-4">
      {loading ? (
        <p className="text-sm text-muted-foreground">{LOADING_PEOPLE_MESSAGE}</p>
      ) : visible.length === 0 ? (
        <p ref={emptyRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
          {EMPTY_PEOPLE_MESSAGE}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {visible.map((person) => {
            const questionId = `${baseId}-${person.id}-question`;
            const isOpen = openId === person.id;
            const isBusy = busyId === person.id;
            return (
              <li key={person.id} className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span>{person.name}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Remove ${person.name}`}
                    aria-expanded={isOpen}
                    disabled={isBusy}
                    ref={(element) => {
                      if (element) {
                        removeButtonRefs.current.set(person.id, element);
                      } else {
                        removeButtonRefs.current.delete(person.id);
                      }
                    }}
                    onClick={() => openPanel(person.id)}
                  >
                    Remove
                  </Button>
                </div>

                {isOpen && (
                  <div
                    ref={panelRef}
                    role="group"
                    aria-labelledby={questionId}
                    tabIndex={-1}
                    onKeyDown={(event) => handlePanelKeyDown(event, person.id)}
                    className="space-y-3 rounded-md border p-3 outline-none"
                  >
                    <p id={questionId} className="text-sm">
                      {`Remove ${person.name} from this trip?`}
                    </p>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => closePanel(person.id)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => confirmRemove(person.id)}
                      >
                        Remove person
                      </Button>
                    </div>
                  </div>
                )}

                <p role="status" aria-live="polite" className="text-sm text-destructive">
                  {rowMessages[person.id] ?? ''}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {status}
      </p>
    </div>
  );
}

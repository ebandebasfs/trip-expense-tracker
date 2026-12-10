'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { ApiError, type Expense } from '../lib/api-client';
import { formatCents } from '../lib/money';
import { Button } from './ui/button';

export const LOADING_EXPENSES_MESSAGE = 'Loading expenses…';
export const EMPTY_EXPENSES_MESSAGE = 'No expenses yet. Add the first one above.';
export const EXPENSE_DELETED_MESSAGE = 'Expense deleted.';
export const EXPENSE_NOT_FOUND_MESSAGE = 'This expense is no longer on this trip.';
export const DELETE_EXPENSE_FAILED_MESSAGE = 'Could not delete this expense. Try again.';

export interface ExpenseListProps {
  /** The trip's expenses, newest added first (F4.R7). Rows keep the order given. */
  expenses: Expense[];
  /** True while the list is loading. The loading message replaces the rows. */
  loading: boolean;
  /** Rejects with an ApiError whose message is the server code when the expense is not deleted. */
  deleteExpense: (expenseId: string) => Promise<void>;
  /** The Expenses heading, which the trip page renders. Focus goes here after a delete (F4.AC10). */
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Called once after a confirmed delete, so the Balances section reloads (F5.R13). Not called on failure. */
  onChanged?: () => void;
}

/** True when the expense was already gone from the trip. The row is removed with a message (F4.AC11). */
function isExpenseNotFound(error: ApiError): boolean {
  return error.status === 404 && error.message === 'not_found';
}

/** Payer and share count line, for example "Paid by Ana · shared by 2 people" (F4.R7). */
function payerLine(expense: Expense): string {
  const count = expense.shares.length;
  const people = count === 1 ? '1 person' : `${count} people`;
  return `Paid by ${expense.payer.name} · shared by ${people}`;
}

/** Share line, for example "Shares: Ana 12.50, Ben 12.50" (F4.R7). */
function sharesLine(expense: Expense): string {
  const parts = expense.shares.map((share) => `${share.name} ${formatCents(share.share_cents)}`);
  return `Shares: ${parts.join(', ')}`;
}

/**
 * Expense list with delete confirmation (F4 spec, Expenses). The Expenses heading is rendered by the
 * trip page, not here. Rows keep the order given. Delete opens a confirmation panel on the row. A
 * successful or not-found delete drops the row. Any other failure keeps the row and says why on it.
 */
export function ExpenseList({
  expenses,
  loading,
  deleteExpense,
  headingRef,
  onChanged,
}: ExpenseListProps) {
  const baseId = useId();
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowMessages, setRowMessages] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);

  // Guards against a second confirm in the same tick, before the disabled button renders.
  const busyRef = useRef(false);
  // Set when a delete drops a row, so focus moves once the list has rendered.
  const focusAfterDeleteRef = useRef(false);
  const emptyRef = useRef<HTMLParagraphElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const deleteButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const visible = expenses.filter((expense) => !removedIds.includes(expense.id));

  // After a delete, focus goes to the empty message if the list is now empty, else to the heading.
  useEffect(() => {
    if (!focusAfterDeleteRef.current) {
      return;
    }
    focusAfterDeleteRef.current = false;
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

  function clearRowMessage(expenseId: string) {
    setRowMessages((current) => {
      const next = { ...current };
      delete next[expenseId];
      return next;
    });
  }

  function openPanel(expenseId: string) {
    clearRowMessage(expenseId);
    setOpenId(expenseId);
  }

  function closePanel(expenseId: string) {
    setOpenId(null);
    deleteButtonRefs.current.get(expenseId)?.focus();
  }

  function dropRow(expenseId: string, message: string) {
    focusAfterDeleteRef.current = true;
    setRemovedIds((current) => [...current, expenseId]);
    setOpenId(null);
    setStatus(message);
  }

  async function confirmDelete(expenseId: string) {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusyId(expenseId);
    setStatus(null);
    clearRowMessage(expenseId);
    try {
      await deleteExpense(expenseId);
      onChanged?.();
      dropRow(expenseId, EXPENSE_DELETED_MESSAGE);
    } catch (caught) {
      setOpenId(null);
      if (caught instanceof ApiError && caught.sessionExpired) {
        // A session-expired 401 is already redirecting to Log in, so no message is shown.
        return;
      }
      if (caught instanceof ApiError && isExpenseNotFound(caught)) {
        dropRow(expenseId, EXPENSE_NOT_FOUND_MESSAGE);
        return;
      }
      setRowMessages((current) => ({ ...current, [expenseId]: DELETE_EXPENSE_FAILED_MESSAGE }));
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>, expenseId: string) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel(expenseId);
    }
  }

  return (
    <div className="w-full space-y-4">
      {loading ? (
        <p className="text-sm text-muted-foreground">{LOADING_EXPENSES_MESSAGE}</p>
      ) : visible.length === 0 ? (
        <p ref={emptyRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
          {EMPTY_EXPENSES_MESSAGE}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {visible.map((expense) => {
            const questionId = `${baseId}-${expense.id}-question`;
            const isOpen = openId === expense.id;
            const isBusy = busyId === expense.id;
            return (
              <li key={expense.id} className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="font-medium">{expense.description}</p>
                    <p className="text-sm">{formatCents(expense.amount_cents)}</p>
                    <p className="text-sm text-muted-foreground">{payerLine(expense)}</p>
                    <p className="text-sm text-muted-foreground">{sharesLine(expense)}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Delete ${expense.description}`}
                    aria-expanded={isOpen}
                    disabled={isBusy}
                    ref={(element) => {
                      if (element) {
                        deleteButtonRefs.current.set(expense.id, element);
                      } else {
                        deleteButtonRefs.current.delete(expense.id);
                      }
                    }}
                    onClick={() => openPanel(expense.id)}
                  >
                    Delete
                  </Button>
                </div>

                {isOpen && (
                  <div
                    ref={panelRef}
                    role="group"
                    aria-labelledby={questionId}
                    tabIndex={-1}
                    onKeyDown={(event) => handlePanelKeyDown(event, expense.id)}
                    className="space-y-3 rounded-md border p-3 outline-none"
                  >
                    <p id={questionId} className="text-sm">
                      {`Delete "${expense.description}"? This cannot be undone.`}
                    </p>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => closePanel(expense.id)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => confirmDelete(expense.id)}
                      >
                        Delete expense
                      </Button>
                    </div>
                  </div>
                )}

                <p role="status" aria-live="polite" className="text-sm text-destructive">
                  {rowMessages[expense.id] ?? ''}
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

'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import {
  ApiError,
  type Expense,
  type NewExpense,
  type Person,
} from '../lib/api-client';
import {
  AMOUNT_INVALID_MESSAGE,
  AMOUNT_NOT_POSITIVE_MESSAGE,
  AMOUNT_REQUIRED_MESSAGE,
  AMOUNT_TOO_LARGE_MESSAGE,
  AMOUNT_TOO_MANY_DECIMALS_MESSAGE,
  DESCRIPTION_REQUIRED_MESSAGE,
  DESCRIPTION_TOO_LONG_MESSAGE,
  normalizeExpenseDescription,
  validateExpenseAmount,
  validateExpenseDescription,
} from '../lib/expense-validation';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';

export const NO_PEOPLE_MESSAGE = 'Add people to this trip before adding an expense.';
export const PAYER_REQUIRED_MESSAGE = 'Choose who paid.';
export const PARTICIPANTS_REQUIRED_MESSAGE = 'Choose at least one person to share this expense.';
export const EXPENSE_ADDED_MESSAGE = 'Expense added.';
export const EXPENSE_ADD_FAILED_MESSAGE = 'Could not add this expense. Try again.';

/** Messages under each field, keyed by the field that shows them. */
interface FieldErrors {
  description?: string;
  amount?: string;
  payer?: string;
  shares?: string;
}

/** Server codes that have their own copy, mapped to the field they belong to (States & errors). */
const SERVER_FIELD_ERRORS: Record<string, { field: keyof FieldErrors; message: string }> = {
  description_required: { field: 'description', message: DESCRIPTION_REQUIRED_MESSAGE },
  description_too_long: { field: 'description', message: DESCRIPTION_TOO_LONG_MESSAGE },
  amount_required: { field: 'amount', message: AMOUNT_REQUIRED_MESSAGE },
  amount_invalid: { field: 'amount', message: AMOUNT_INVALID_MESSAGE },
  amount_not_positive: { field: 'amount', message: AMOUNT_NOT_POSITIVE_MESSAGE },
  amount_too_large: { field: 'amount', message: AMOUNT_TOO_LARGE_MESSAGE },
  amount_too_many_decimals: { field: 'amount', message: AMOUNT_TOO_MANY_DECIMALS_MESSAGE },
  payer_required: { field: 'payer', message: PAYER_REQUIRED_MESSAGE },
  participants_required: { field: 'shares', message: PARTICIPANTS_REQUIRED_MESSAGE },
};

export interface ExpenseFormProps {
  /** The people on the trip. Empty means the form is replaced by a message (F4.AC8). */
  people: Person[];
  /** Rejects with an ApiError when the expense is not saved. */
  addExpense: (expense: NewExpense) => Promise<Expense>;
  /** Called with the saved expense once it is saved. */
  onAdded: (expense: Expense) => void;
}

/**
 * Add expense form (F4 spec, Expenses). Every person starts checked (F4.R5). It checks the fields
 * before any request. On success it clears the fields, resets the checkboxes and reports the
 * expense. On failure it keeps the typed values.
 */
export function ExpenseForm({ people, addExpense, onAdded }: ExpenseFormProps) {
  const ids = useId();
  const descriptionId = `${ids}-description`;
  const descriptionErrorId = `${ids}-description-error`;
  const amountId = `${ids}-amount`;
  const amountErrorId = `${ids}-amount-error`;
  const payerId = `${ids}-payer`;
  const payerErrorId = `${ids}-payer-error`;
  const sharesErrorId = `${ids}-shares-error`;

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [payer, setPayer] = useState('');
  // Unticked people only, so a person added while the form is open starts checked (F4.AC5).
  const [unsharedIds, setUnsharedIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Guards against a second submit in the same tick, before the disabled button renders.
  const pendingRef = useRef(false);

  if (people.length === 0) {
    return (
      <Card className="w-full">
        <CardContent>
          <p className="text-sm text-muted-foreground">{NO_PEOPLE_MESSAGE}</p>
        </CardContent>
      </Card>
    );
  }

  // Everyone on the trip is checked unless they were unticked. Unticked IDs for people who
  // have left the trip are ignored.
  const checkedIds = people
    .map((person) => person.id)
    .filter((id) => !unsharedIds.includes(id));

  function toggleShare(personId: string, checked: boolean) {
    setUnsharedIds((current) => {
      const others = current.filter((id) => id !== personId);
      return checked ? others : [...others, personId];
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) {
      return;
    }

    setStatus(null);
    setFormError(null);

    const nextErrors: FieldErrors = {};
    const descriptionProblem = validateExpenseDescription(description);
    if (descriptionProblem) {
      nextErrors.description = descriptionProblem.message;
    }
    const amountProblem = validateExpenseAmount(amount);
    if (amountProblem) {
      nextErrors.amount = amountProblem.message;
    }
    if (payer === '') {
      nextErrors.payer = PAYER_REQUIRED_MESSAGE;
    }
    if (checkedIds.length === 0) {
      nextErrors.shares = PARTICIPANTS_REQUIRED_MESSAGE;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    pendingRef.current = true;
    setPending(true);
    let expense: Expense;
    try {
      expense = await addExpense({
        description: normalizeExpenseDescription(description),
        amount,
        payer_id: payer,
        participant_ids: checkedIds,
      });
    } catch (caught) {
      pendingRef.current = false;
      setPending(false);
      // A session-expired 401 is already redirecting to Log in, so no message is shown.
      if (caught instanceof ApiError && caught.sessionExpired) {
        return;
      }
      const mapped =
        caught instanceof ApiError && caught.status === 400
          ? SERVER_FIELD_ERRORS[caught.message]
          : undefined;
      if (mapped) {
        setErrors({ [mapped.field]: mapped.message });
      } else {
        // Codes with no copy of their own (payer_not_on_trip, participant_not_on_trip), and
        // network or server failures, all show the same message. The typed values stay.
        setFormError(EXPENSE_ADD_FAILED_MESSAGE);
      }
      return;
    }

    setDescription('');
    setAmount('');
    setPayer('');
    setUnsharedIds([]);
    setErrors({});
    setStatus(EXPENSE_ADDED_MESSAGE);
    pendingRef.current = false;
    setPending(false);
    onAdded(expense);
  }

  return (
    <Card className="w-full">
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor={descriptionId}>Description</Label>
            <Input
              id={descriptionId}
              name="description"
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={errors.description ? descriptionErrorId : undefined}
            />
            {errors.description && (
              <p id={descriptionErrorId} role="alert" className="text-sm text-destructive">
                {errors.description}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor={amountId}>Amount</Label>
            <Input
              id={amountId}
              name="amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={errors.amount ? amountErrorId : undefined}
            />
            {errors.amount && (
              <p id={amountErrorId} role="alert" className="text-sm text-destructive">
                {errors.amount}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor={payerId}>Paid by</Label>
            <select
              id={payerId}
              name="payer"
              value={payer}
              onChange={(event) => setPayer(event.target.value)}
              aria-invalid={errors.payer ? true : undefined}
              aria-describedby={errors.payer ? payerErrorId : undefined}
              className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            >
              <option value="" />
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
            {errors.payer && (
              <p id={payerErrorId} role="alert" className="text-sm text-destructive">
                {errors.payer}
              </p>
            )}
          </div>

          <fieldset
            className="space-y-2"
            aria-describedby={errors.shares ? sharesErrorId : undefined}
          >
            <legend className="text-sm font-medium">Shared by</legend>
            {people.map((person) => (
              <label key={person.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="shares"
                  value={person.id}
                  checked={checkedIds.includes(person.id)}
                  onChange={(event) => toggleShare(person.id, event.target.checked)}
                />
                {person.name}
              </label>
            ))}
            {errors.shares && (
              <p id={sharesErrorId} role="alert" className="text-sm text-destructive">
                {errors.shares}
              </p>
            )}
          </fieldset>

          <Button type="submit" className="w-full" disabled={pending}>
            Add expense
          </Button>

          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}

          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {status}
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

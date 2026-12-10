'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, apiClient, type Payment, type SuggestedPayment } from '../lib/api-client';
import { suggestionText } from '../lib/payment-text';
import { PaymentsList } from './payments-list';
import { Button } from './ui/button';

export const SETTLE_UP_HEADING = 'Settle up';
export const SETTLE_UP_COPY =
  'Payments happen outside the app. Marking one as paid only records it here.';
export const LOADING_PAYMENTS_MESSAGE = 'Loading payments…';
export const LOAD_PAYMENTS_FAILED_MESSAGE = 'Could not load payments. Try again.';
export const SUGGESTIONS_HEADING = 'Suggested payments';
export const EVEN_MESSAGE = 'Everyone is even. No payments are needed.';
export const NO_PEOPLE_MESSAGE = 'Add people to this trip to settle up.';
export const PAYMENT_RECORDED_MESSAGE = 'Payment recorded.';
export const STALE_SUGGESTION_MESSAGE =
  'These balances have changed. Refresh to see the latest suggestions.';
export const RECORD_PAYMENT_FAILED_MESSAGE = 'Could not record this payment. Try again.';

export interface SettleUpPanelProps {
  /** The trip whose suggestions and payments are shown (F6.R2, F6.R9). */
  tripId: string;
  /** Changing this value reloads the suggestions. Balance changes bump it (F6.R4). */
  refreshKey: number;
  /** Called after a payment is recorded, or a delete succeeds, so Balances reloads too (F6.R8). */
  onChanged?: () => void;
}

/** What the panel shows after a successful load. */
interface SettleUpState {
  suggestions: SuggestedPayment[];
  payments: Payment[];
  /** False when the trip has no people. Then the section shows no suggestions and no payments (F6.R18). */
  hasPeople: boolean;
}

/** Where focus goes after an action succeeds. */
type FocusTarget = 'settle' | 'payments' | null;

/**
 * Settle up section on the trip page (F6 spec, Settle up). Shows the suggested payments with a
 * Mark as paid button on each, and the Payments made list. The first load shows a loading message.
 * A refresh keeps the current rows until the new ones arrive. A failed load clears the rows and
 * offers Try again. A stale suggestion records nothing, reloads the suggestions and Balances (F6.R8).
 */
export function SettleUpPanel({ tripId, refreshKey, onChanged }: SettleUpPanelProps) {
  const headingId = useId();
  const statusId = useId();
  // Null until the first successful load, and cleared by a failed load so no stale rows show.
  const [state, setState] = useState<SettleUpState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget>(null);
  // Guards against a second Mark as paid in the same tick, before the disabled button renders.
  const busyRef = useRef(false);
  // Each load takes a number. Only the newest load may update the panel, so an old response cannot win.
  const latestLoadRef = useRef(0);
  const settleHeadingRef = useRef<HTMLHeadingElement>(null);
  const paymentsHeadingRef = useRef<HTMLHeadingElement>(null);

  function load() {
    const loadId = ++latestLoadRef.current;
    Promise.all([apiClient.getSettleUp(tripId), apiClient.listPeople(tripId)]).then(
      ([settleUp, people]) => {
        if (loadId !== latestLoadRef.current) {
          return;
        }
        setState({
          suggestions: settleUp.suggestions,
          payments: settleUp.payments,
          hasPeople: people.length > 0,
        });
        setFailed(false);
      },
      () => {
        if (loadId !== latestLoadRef.current) {
          return;
        }
        setState(null);
        setFailed(true);
      },
    );
  }

  useEffect(() => {
    load();
    return () => {
      // Any response still in flight is ignored after the trip or the refresh key changes.
      latestLoadRef.current++;
    };
    // The effect runs again only when the trip or the refresh key changes.
  }, [tripId, refreshKey]);

  // Moves focus after a successful action. Runs after the render that shows the new state.
  useEffect(() => {
    if (focusTarget === null) {
      return;
    }
    const target =
      focusTarget === 'payments' ? paymentsHeadingRef.current : settleHeadingRef.current;
    target?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  async function markAsPaid(index: number, suggestion: SuggestedPayment) {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusyIndex(index);
    setStatus(null);
    try {
      await apiClient.recordPayment(tripId, {
        payer_id: suggestion.payer.id,
        payee_id: suggestion.payee.id,
        amount_cents: suggestion.amount_cents,
      });
      setStatus(PAYMENT_RECORDED_MESSAGE);
      setFocusTarget('payments');
      load();
      onChanged?.();
    } catch (caught) {
      if (caught instanceof ApiError && caught.sessionExpired) {
        // A session-expired 401 is already redirecting to Log in, so no message is shown.
        return;
      }
      if (caught instanceof ApiError && caught.message === 'stale_suggestion') {
        // Nothing was recorded. The suggestions and Balances reload to the current figures (F6.R8).
        setStatus(STALE_SUGGESTION_MESSAGE);
        load();
        onChanged?.();
        return;
      }
      setStatus(RECORD_PAYMENT_FAILED_MESSAGE);
    } finally {
      busyRef.current = false;
      setBusyIndex(null);
    }
  }

  function paymentDeleted() {
    setFocusTarget('settle');
    load();
    onChanged?.();
  }

  const suggestionsHeadingId = `${headingId}-suggestions`;

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={statusId}
      className="w-full space-y-4"
    >
      <h2
        id={headingId}
        ref={settleHeadingRef}
        tabIndex={-1}
        className="text-lg font-semibold outline-none"
      >
        {SETTLE_UP_HEADING}
      </h2>
      <p className="text-sm text-muted-foreground">{SETTLE_UP_COPY}</p>

      {failed ? (
        // The button stays mounted during a retry, so focus stays on it when the retry fails again.
        <div className="space-y-3">
          <p className="text-sm text-destructive">{LOAD_PAYMENTS_FAILED_MESSAGE}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => load()}>
            Try again
          </Button>
        </div>
      ) : state === null ? (
        <p className="text-sm text-muted-foreground">{LOADING_PAYMENTS_MESSAGE}</p>
      ) : !state.hasPeople ? (
        <p className="text-sm text-muted-foreground">{NO_PEOPLE_MESSAGE}</p>
      ) : (
        <>
          {state.suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{EVEN_MESSAGE}</p>
          ) : (
            <div className="w-full space-y-4">
              <h3 id={suggestionsHeadingId} className="text-base font-medium">
                {SUGGESTIONS_HEADING}
              </h3>
              <ul aria-labelledby={suggestionsHeadingId} className="divide-y rounded-lg border">
                {state.suggestions.map((suggestion, index) => {
                  const rowText = suggestionText(
                    suggestion.payer.name,
                    suggestion.payee.name,
                    suggestion.amount_cents,
                  );
                  return (
                    <li
                      key={`${suggestion.payer.id}-${suggestion.payee.id}-${index}`}
                      className="flex items-start justify-between gap-2 p-3"
                    >
                      <p className="text-sm">{rowText}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Mark as paid: ${rowText}`}
                        disabled={busyIndex === index}
                        onClick={() => markAsPaid(index, suggestion)}
                      >
                        Mark as paid
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <PaymentsList
            payments={state.payments}
            deletePayment={(paymentId) => apiClient.deletePayment(tripId, paymentId)}
            headingRef={paymentsHeadingRef}
            onChanged={paymentDeleted}
          />
        </>
      )}

      <p id={statusId} role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {status}
      </p>
    </section>
  );
}

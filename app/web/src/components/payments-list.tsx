'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ApiError, type Payment } from '../lib/api-client';
import { paymentText } from '../lib/payment-text';
import { Button } from './ui/button';

export const PAYMENTS_HEADING = 'Payments made';
export const EMPTY_PAYMENTS_MESSAGE = 'No payments yet.';
export const PAYMENT_DELETED_MESSAGE = 'Payment deleted.';
export const PAYMENT_NOT_FOUND_MESSAGE = 'This payment is no longer on this trip.';
export const DELETE_PAYMENT_FAILED_MESSAGE = 'Could not delete this payment. Try again.';
export const DELETE_PAYMENT_QUESTION =
  'Delete this payment? The balances will change as if it had not been paid.';

export interface PaymentsListProps {
  /** The trip's recorded payments, newest added first (F6.R9). Rows keep the order given. */
  payments: Payment[];
  /** Rejects with an ApiError whose message is the server code when the payment is not deleted. */
  deletePayment: (paymentId: string) => Promise<void>;
  /** The Payments made subheading. The section passes it in so it can move focus here (F6.AC5). */
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Called after a confirmed delete, and after a payment_not_found response, so Balances reloads (F6.R10). Not called on other failures. */
  onChanged?: () => void;
}

/** True when the payment was already gone from the trip. The row is removed with a message (F6.AC10). */
function isPaymentNotFound(error: ApiError): boolean {
  return error.status === 404 && error.message === 'payment_not_found';
}

/**
 * Payments made list with delete confirmation (F6.R9, F6.R10, F6.R11). Rows keep the order given.
 * Delete opens a confirmation panel on the row. Cancel sends no request. A confirmed delete or a
 * payment_not_found response drops the row. Any other failure keeps the row and says why on it.
 */
export function PaymentsList({ payments, deletePayment, headingRef, onChanged }: PaymentsListProps) {
  const baseId = useId();
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowMessages, setRowMessages] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);

  // Guards against a second confirm in the same tick, before the disabled button renders.
  const busyRef = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const deleteButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const visible = payments.filter((payment) => !removedIds.includes(payment.id));

  // The panel takes focus when it opens.
  useEffect(() => {
    if (openId !== null) {
      panelRef.current?.focus();
    }
  }, [openId]);

  function clearRowMessage(paymentId: string) {
    setRowMessages((current) => {
      const next = { ...current };
      delete next[paymentId];
      return next;
    });
  }

  function openPanel(paymentId: string) {
    clearRowMessage(paymentId);
    setOpenId(paymentId);
  }

  function closePanel(paymentId: string) {
    setOpenId(null);
    deleteButtonRefs.current.get(paymentId)?.focus();
  }

  function dropRow(paymentId: string, message: string) {
    setRemovedIds((current) => [...current, paymentId]);
    setOpenId(null);
    setStatus(message);
  }

  async function confirmDelete(paymentId: string) {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusyId(paymentId);
    setStatus(null);
    clearRowMessage(paymentId);
    try {
      await deletePayment(paymentId);
      onChanged?.();
      dropRow(paymentId, PAYMENT_DELETED_MESSAGE);
    } catch (caught) {
      setOpenId(null);
      if (caught instanceof ApiError && caught.sessionExpired) {
        // A session-expired 401 is already redirecting to Log in, so no message is shown.
        return;
      }
      if (caught instanceof ApiError && isPaymentNotFound(caught)) {
        onChanged?.();
        dropRow(paymentId, PAYMENT_NOT_FOUND_MESSAGE);
        return;
      }
      setRowMessages((current) => ({ ...current, [paymentId]: DELETE_PAYMENT_FAILED_MESSAGE }));
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>, paymentId: string) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel(paymentId);
    }
  }

  return (
    <div className="w-full space-y-4">
      <h3 ref={headingRef} tabIndex={-1} className="text-base font-medium outline-none">
        {PAYMENTS_HEADING}
      </h3>

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY_PAYMENTS_MESSAGE}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {visible.map((payment) => {
            const rowText = paymentText(payment.payer.name, payment.payee.name, payment.amount_cents);
            const questionId = `${baseId}-${payment.id}-question`;
            const isOpen = openId === payment.id;
            const isBusy = busyId === payment.id;
            return (
              <li key={payment.id} className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm">{rowText}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Delete payment: ${rowText}`}
                    aria-expanded={isOpen}
                    disabled={isBusy}
                    ref={(element) => {
                      if (element) {
                        deleteButtonRefs.current.set(payment.id, element);
                      } else {
                        deleteButtonRefs.current.delete(payment.id);
                      }
                    }}
                    onClick={() => openPanel(payment.id)}
                  >
                    Delete payment
                  </Button>
                </div>

                {isOpen && (
                  <div
                    ref={panelRef}
                    role="group"
                    aria-labelledby={questionId}
                    tabIndex={-1}
                    onKeyDown={(event) => handlePanelKeyDown(event, payment.id)}
                    className="space-y-3 rounded-md border p-3 outline-none"
                  >
                    <p id={questionId} className="text-sm">
                      {DELETE_PAYMENT_QUESTION}
                    </p>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => closePanel(payment.id)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => confirmDelete(payment.id)}
                      >
                        Delete payment
                      </Button>
                    </div>
                  </div>
                )}

                <p role="status" aria-live="polite" className="text-sm text-destructive">
                  {rowMessages[payment.id] ?? ''}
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

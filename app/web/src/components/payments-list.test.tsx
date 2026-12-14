import { createRef } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type Payment } from '../lib/api-client';
import { PaymentsList, type PaymentsListProps } from './payments-list';

const PAYMENTS: Payment[] = [
  {
    id: 'pay2',
    payer: { id: 'p2', name: 'Sam' },
    payee: { id: 'p1', name: 'Alex' },
    amount_cents: 1000,
  },
  {
    id: 'pay1',
    payer: { id: 'p1', name: 'Alex' },
    payee: { id: 'p2', name: 'Sam' },
    amount_cents: 2550,
  },
];

const DELETED_MESSAGE = 'Payment deleted.';
const NOT_FOUND_MESSAGE = 'This payment is no longer on this trip.';
const FAILED_MESSAGE = 'Could not delete this payment. Try again.';
const EMPTY_MESSAGE = 'No payments yet.';
const QUESTION = 'Delete this payment? The balances will change as if it had not been paid.';

// The Payments made subheading is rendered by the list and gets its ref from the section. The harness passes one in.
function renderList(overrides: Partial<PaymentsListProps> = {}) {
  const deletePayment =
    overrides.deletePayment ?? jest.fn((_paymentId: string) => Promise.resolve());
  const headingRef = overrides.headingRef ?? createRef<HTMLHeadingElement>();
  render(
    <PaymentsList
      payments={overrides.payments ?? PAYMENTS}
      deletePayment={deletePayment}
      headingRef={headingRef}
      onChanged={overrides.onChanged}
    />,
  );
  return { deletePayment, headingRef };
}

function rowFor(rowText: string): HTMLElement {
  return screen.getByText(rowText).closest('li') as HTMLElement;
}

function clickDelete(rowText: string) {
  fireEvent.click(screen.getByRole('button', { name: `Delete payment: ${rowText}` }));
}

function confirmDelete(rowText: string) {
  fireEvent.click(within(panelFor(rowText)).getByRole('button', { name: 'Delete payment' }));
}

function panelFor(rowText: string): HTMLElement {
  return within(rowFor(rowText)).getByRole('group', { name: QUESTION });
}

describe('PaymentsList', () => {
  it('F6.AC5 shows the Payments made heading and each payment as "{payer} paid {payee} {amount}", in the order given', () => {
    renderList();

    expect(screen.getByRole('heading', { name: 'Payments made' })).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Sam paid Alex 10.00');
    expect(rows[1].textContent).toContain('Alex paid Sam 25.50');
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Delete payment: Sam paid Alex 10.00', 'Delete payment: Alex paid Sam 25.50']);
  });

  it('F6.AC5 with a payment, a newly recorded row shows "Alex paid Sam 10.00" under Payments made', () => {
    renderList({
      payments: [
        {
          id: 'pay9',
          payer: { id: 'p1', name: 'Alex' },
          payee: { id: 'p2', name: 'Sam' },
          amount_cents: 1000,
        },
      ],
    });

    const heading = screen.getByRole('heading', { name: 'Payments made' });
    expect(heading).toBeTruthy();
    expect(rowFor('Alex paid Sam 10.00').textContent).toContain('Alex paid Sam 10.00');
  });

  it('F6.AC9 with no payments shows "No payments yet." and no rows', () => {
    renderList({ payments: [] });

    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('F6.AC9 the heading ref is attached to the Payments made subheading', () => {
    const { headingRef } = renderList();

    expect(headingRef.current).toBe(screen.getByRole('heading', { name: 'Payments made' }));
  });

  it('F6.AC9 Delete payment opens a panel on that row with the question, Cancel first, then Delete payment, and the panel takes focus', () => {
    renderList();

    clickDelete('Alex paid Sam 25.50');

    const panel = panelFor('Alex paid Sam 25.50');
    expect(panel.textContent).toContain(QUESTION);
    const buttons = within(panel).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Cancel', 'Delete payment']);
    expect(document.activeElement).toBe(panel);
  });

  it('F6.AC9 Cancel closes the panel, sends no request and keeps the row unchanged', () => {
    const { deletePayment } = renderList();

    clickDelete('Alex paid Sam 25.50');
    fireEvent.click(within(panelFor('Alex paid Sam 25.50')).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(deletePayment).not.toHaveBeenCalled();
    expect(rowFor('Alex paid Sam 25.50').textContent).toContain('Alex paid Sam 25.50');
  });

  it('F6.AC9 Escape closes the panel, sends no request and keeps the row listed', () => {
    const { deletePayment } = renderList();

    clickDelete('Alex paid Sam 25.50');
    fireEvent.keyDown(panelFor('Alex paid Sam 25.50'), { key: 'Escape' });

    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(deletePayment).not.toHaveBeenCalled();
    expect(rowFor('Alex paid Sam 25.50')).toBeTruthy();
  });

  it('F6.AC9 a confirmed delete removes the row and shows "Payment deleted." in a polite live region', async () => {
    const { deletePayment } = renderList();

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(screen.getByText(DELETED_MESSAGE)).toBeTruthy());
    expect(deletePayment).toHaveBeenCalledWith('pay1');
    expect(screen.queryByText('Alex paid Sam 25.50')).toBeNull();
    expect(screen.getByText('Sam paid Alex 10.00')).toBeTruthy();
    expect(screen.getByText(DELETED_MESSAGE).getAttribute('aria-live')).toBe('polite');
  });

  it('F6.AC9 a confirmed delete calls onChanged once', async () => {
    const onChanged = jest.fn();
    renderList({ onChanged });

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(screen.getByText(DELETED_MESSAGE)).toBeTruthy());
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('F6.AC10 a payment_not_found response removes the row and shows "This payment is no longer on this trip."', async () => {
    const deletePayment = jest.fn(() =>
      Promise.reject(new ApiError('payment_not_found', 404, null)),
    );
    renderList({ deletePayment });

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(screen.getByText(NOT_FOUND_MESSAGE)).toBeTruthy());
    expect(screen.queryByText('Alex paid Sam 25.50')).toBeNull();
    expect(screen.getByText('Sam paid Alex 10.00')).toBeTruthy();
    expect(screen.getByText(NOT_FOUND_MESSAGE).getAttribute('aria-live')).toBe('polite');
  });

  it('F6.AC10 a payment_not_found response calls onChanged so Balances reloads', async () => {
    const onChanged = jest.fn();
    const deletePayment = jest.fn(() =>
      Promise.reject(new ApiError('payment_not_found', 404, null)),
    );
    renderList({ deletePayment, onChanged });

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(screen.getByText(NOT_FOUND_MESSAGE)).toBeTruthy());
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('F6.AC10 a not_found response (trip not theirs) keeps the row and shows the generic failure message', async () => {
    const onChanged = jest.fn();
    const deletePayment = jest.fn(() => Promise.reject(new ApiError('not_found', 404, null)));
    renderList({ deletePayment, onChanged });

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(screen.getByText(FAILED_MESSAGE)).toBeTruthy());
    expect(rowFor('Alex paid Sam 25.50')).toBeTruthy();
    expect(screen.queryByText(NOT_FOUND_MESSAGE)).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('F6.AC9 any other failure keeps the row and shows "Could not delete this payment. Try again." on it', async () => {
    const onChanged = jest.fn();
    const deletePayment = jest.fn(() => Promise.reject(new ApiError('Server error', 500, null)));
    renderList({ deletePayment, onChanged });

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(screen.getByText(FAILED_MESSAGE)).toBeTruthy());
    expect(rowFor('Alex paid Sam 25.50')).toBeTruthy();
    expect(screen.queryByText(NOT_FOUND_MESSAGE)).toBeNull();
    expect(screen.queryByText(DELETED_MESSAGE)).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('F6.AC9 a session-expired 401 shows no message and keeps the row, since the visitor is sent to Log in', async () => {
    const deletePayment = jest.fn(() => Promise.reject(new ApiError('', 401, null, true)));
    renderList({ deletePayment });

    clickDelete('Alex paid Sam 25.50');
    confirmDelete('Alex paid Sam 25.50');

    await waitFor(() => expect(deletePayment).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('group', { name: QUESTION })).toBeNull());
    expect(rowFor('Alex paid Sam 25.50')).toBeTruthy();
    expect(screen.queryByText(FAILED_MESSAGE)).toBeNull();
    expect(screen.queryByText(NOT_FOUND_MESSAGE)).toBeNull();
  });
});

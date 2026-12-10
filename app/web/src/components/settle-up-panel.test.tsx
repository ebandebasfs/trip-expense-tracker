import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  ApiError,
  apiClient,
  GENERIC_ERROR_MESSAGE,
  type Person,
  type SettleUp,
} from '../lib/api-client';
import { SettleUpPanel } from './settle-up-panel';

const PEOPLE: Person[] = [
  { id: 'p1', name: 'Alex' },
  { id: 'p2', name: 'Sam' },
];

const ALEX_PAYS_SAM: SettleUp = {
  suggestions: [
    { payer: { id: 'p1', name: 'Alex' }, payee: { id: 'p2', name: 'Sam' }, amount_cents: 1000 },
  ],
  payments: [],
};

const AFTER_PAYING: SettleUp = {
  suggestions: [],
  payments: [
    {
      id: 'pay1',
      payer: { id: 'p1', name: 'Alex' },
      payee: { id: 'p2', name: 'Sam' },
      amount_cents: 1000,
    },
  ],
};

const EVEN: SettleUp = { suggestions: [], payments: [] };

const LOADING = 'Loading payments…';
const LOAD_FAILED = 'Could not load payments. Try again.';
const RECORDED = 'Payment recorded.';
const STALE = 'These balances have changed. Refresh to see the latest suggestions.';
const RECORD_FAILED = 'Could not record this payment. Try again.';
const EVEN_MESSAGE = 'Everyone is even. No payments are needed.';
const NO_PEOPLE = 'Add people to this trip to settle up.';
const QUESTION = 'Delete this payment? The balances will change as if it had not been paid.';

/** A promise the test settles by hand, so the test controls when a response arrives. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPanel(refreshKey = 0, onChanged = jest.fn()) {
  const view = render(
    <SettleUpPanel tripId="trip-1" refreshKey={refreshKey} onChanged={onChanged} />,
  );
  return { ...view, onChanged };
}

function markAsPaidButton(rowText: string): HTMLElement {
  return screen.getByRole('button', { name: `Mark as paid: ${rowText}` });
}

describe('SettleUpPanel', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('F6.AC5 shows the Settle up heading, the copy and the loading message until the first response', async () => {
    const response = deferred<SettleUp>();
    jest.spyOn(apiClient, 'getSettleUp').mockReturnValue(response.promise);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);

    renderPanel();

    expect(screen.getByRole('heading', { name: 'Settle up' })).toBeTruthy();
    expect(
      screen.getByText('Payments happen outside the app. Marking one as paid only records it here.'),
    ).toBeTruthy();
    expect(screen.getByText(LOADING)).toBeTruthy();

    await act(async () => response.resolve(ALEX_PAYS_SAM));
    expect(screen.queryByText(LOADING)).toBeNull();
  });

  it('F6.AC5 each suggestion reads "{payer} pays {payee} {amount}" with a Mark as paid button named for its row', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(ALEX_PAYS_SAM);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);

    renderPanel();

    expect(await screen.findByText('Alex pays Sam 10.00')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Suggested payments' })).toBeTruthy();
    expect(markAsPaidButton('Alex pays Sam 10.00').textContent).toBe('Mark as paid');
  });

  it('F6.AC5 Mark as paid records the payment, shows "Payment recorded.", shows it under Payments made, moves focus there and calls onChanged', async () => {
    jest
      .spyOn(apiClient, 'getSettleUp')
      .mockResolvedValueOnce(ALEX_PAYS_SAM)
      .mockResolvedValue(AFTER_PAYING);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);
    const recordPayment = jest
      .spyOn(apiClient, 'recordPayment')
      .mockResolvedValue(AFTER_PAYING.payments[0]);

    const { onChanged } = renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as paid: Alex pays Sam 10.00' }));

    expect(recordPayment).toHaveBeenCalledWith('trip-1', {
      payer_id: 'p1',
      payee_id: 'p2',
      amount_cents: 1000,
    });
    expect(await screen.findByText(RECORDED)).toBeTruthy();
    expect(await screen.findByText('Alex paid Sam 10.00')).toBeTruthy();
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Payments made' })),
    );
  });

  it('F6.AC6 a stale suggestion records nothing, shows the changed-balances message, reloads the suggestions and calls onChanged', async () => {
    const reloaded: SettleUp = {
      suggestions: [
        { payer: { id: 'p1', name: 'Alex' }, payee: { id: 'p2', name: 'Sam' }, amount_cents: 400 },
      ],
      payments: [],
    };
    const getSettleUp = jest
      .spyOn(apiClient, 'getSettleUp')
      .mockResolvedValueOnce(ALEX_PAYS_SAM)
      .mockResolvedValue(reloaded);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);
    const recordPayment = jest
      .spyOn(apiClient, 'recordPayment')
      .mockRejectedValue(new ApiError('stale_suggestion', 409, null));

    const { onChanged } = renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as paid: Alex pays Sam 10.00' }));

    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(recordPayment).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(RECORDED)).toBeNull();
    expect(await screen.findByText('Alex pays Sam 4.00')).toBeTruthy();
    expect(screen.queryByText('Alex pays Sam 10.00')).toBeNull();
    expect(getSettleUp).toHaveBeenCalledTimes(2);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('F6.R8 a stale suggestion never records a payment, even when the suggestion looks valid', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(ALEX_PAYS_SAM);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);
    jest
      .spyOn(apiClient, 'recordPayment')
      .mockRejectedValue(new ApiError('stale_suggestion', 409, null));

    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as paid: Alex pays Sam 10.00' }));

    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(screen.queryByText(RECORDED)).toBeNull();
    expect(screen.queryByText('Alex paid Sam 10.00')).toBeNull();
  });

  it('F6.AC15 a server or network failure shows "Could not record this payment. Try again." and the suggestion stays', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(ALEX_PAYS_SAM);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);
    jest
      .spyOn(apiClient, 'recordPayment')
      .mockRejectedValue(new ApiError(GENERIC_ERROR_MESSAGE, 500, null));

    const { onChanged } = renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as paid: Alex pays Sam 10.00' }));

    expect(await screen.findByText(RECORD_FAILED)).toBeTruthy();
    expect(markAsPaidButton('Alex pays Sam 10.00')).toBeTruthy();
    expect(screen.queryByText(RECORDED)).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('F6.R19 with every balance at zero, shows "Everyone is even. No payments are needed." and no suggestions', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(EVEN);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);

    renderPanel();

    expect(await screen.findByText(EVEN_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Suggested payments' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Mark as paid/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Payments made' })).toBeTruthy();
  });

  it('F6.AC11 with every balance at zero, shows "Everyone is even. No payments are needed." and no suggestions', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(EVEN);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);

    renderPanel();

    expect(await screen.findByText(EVEN_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Mark as paid/ })).toBeNull();
  });

  it('F6.R18 with no people, shows "Add people to this trip to settle up." and no suggestions or payments', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(EVEN);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue([]);

    renderPanel();

    expect(await screen.findByText(NO_PEOPLE)).toBeTruthy();
    expect(screen.queryByText(EVEN_MESSAGE)).toBeNull();
    expect(screen.queryByRole('button', { name: /Mark as paid/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Payments made' })).toBeNull();
  });

  it('F6.AC12 with no people, shows "Add people to this trip to settle up." and no suggestions or payments', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(EVEN);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue([]);

    renderPanel();

    expect(await screen.findByText(NO_PEOPLE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Mark as paid/ })).toBeNull();
    expect(screen.queryByText('No payments yet.')).toBeNull();
  });

  it('F6.AC5 a failed load shows "Could not load payments. Try again." and Try again reloads the section', async () => {
    jest
      .spyOn(apiClient, 'getSettleUp')
      .mockRejectedValueOnce(new ApiError(GENERIC_ERROR_MESSAGE, 500, null))
      .mockResolvedValue(ALEX_PAYS_SAM);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);

    renderPanel();

    expect(await screen.findByText(LOAD_FAILED)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Alex pays Sam 10.00')).toBeTruthy();
    expect(screen.queryByText(LOAD_FAILED)).toBeNull();
  });

  it('F6.AC18 a refresh keeps the current rows until the new suggestions arrive', async () => {
    const getSettleUp = jest.spyOn(apiClient, 'getSettleUp').mockResolvedValueOnce(ALEX_PAYS_SAM);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);

    const { rerender, onChanged } = renderPanel(0);
    expect(await screen.findByText('Alex pays Sam 10.00')).toBeTruthy();

    const response = deferred<SettleUp>();
    getSettleUp.mockReturnValueOnce(response.promise);
    rerender(<SettleUpPanel tripId="trip-1" refreshKey={1} onChanged={onChanged} />);

    expect(getSettleUp).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Alex pays Sam 10.00')).toBeTruthy();
    expect(screen.queryByText(LOADING)).toBeNull();

    await act(async () => response.resolve(EVEN));
    expect(await screen.findByText(EVEN_MESSAGE)).toBeTruthy();
    expect(screen.queryByText('Alex pays Sam 10.00')).toBeNull();
  });

  it('F6.AC9 after a successful delete, calls onChanged and moves focus to the Settle up heading', async () => {
    jest.spyOn(apiClient, 'getSettleUp').mockResolvedValue(AFTER_PAYING);
    jest.spyOn(apiClient, 'listPeople').mockResolvedValue(PEOPLE);
    const deletePayment = jest.spyOn(apiClient, 'deletePayment').mockResolvedValue(undefined);

    const { onChanged } = renderPanel();

    const rowText = 'Alex paid Sam 10.00';
    fireEvent.click(await screen.findByRole('button', { name: `Delete payment: ${rowText}` }));
    const panel = screen.getByRole('group', { name: QUESTION });
    fireEvent.click(within(panel).getByRole('button', { name: 'Delete payment' }));

    expect(await screen.findByText('Payment deleted.')).toBeTruthy();
    expect(deletePayment).toHaveBeenCalledWith('trip-1', 'pay1');
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Settle up' })),
    );
  });
});

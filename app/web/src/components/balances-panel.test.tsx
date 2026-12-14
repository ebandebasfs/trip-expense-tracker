import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError, apiClient, type Balance } from '../lib/api-client';
import { BalancesPanel } from './balances-panel';

const BALANCES: Balance[] = [
  { person_id: 'p1', name: 'Sam', balance_cents: 5000 },
  { person_id: 'p2', name: 'Alex', balance_cents: -1000 },
  { person_id: 'p3', name: 'Jo', balance_cents: 0 },
];

const LOADING = 'Loading balances…';
const EMPTY = 'Add people to this trip to see balances.';
const FAILED = 'Could not load balances. Try again.';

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

function renderPanel(refreshKey = 0) {
  return render(<BalancesPanel tripId="trip-1" refreshKey={refreshKey} />);
}

function rows(): HTMLElement[] {
  return screen.queryAllByRole('listitem');
}

function tryAgainButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Try again' });
}

describe('BalancesPanel', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('F5.AC4 shows a visible Balances heading and the loading message until the first response', async () => {
    const response = deferred<Balance[]>();
    jest.spyOn(apiClient, 'listBalances').mockReturnValue(response.promise);

    renderPanel();

    expect(screen.getByRole('heading', { name: 'Balances' })).toBeTruthy();
    expect(screen.getByText(LOADING)).toBeTruthy();
    expect(rows()).toHaveLength(0);

    await act(async () => response.resolve(BALANCES));
    expect(screen.queryByText(LOADING)).toBeNull();
  });

  it('F5.AC4 each row reads the name first with the balance in words, and shows only that', async () => {
    jest.spyOn(apiClient, 'listBalances').mockResolvedValue(BALANCES);

    renderPanel();

    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows().map((row) => row.textContent)).toEqual([
      'Sam is owed 50.00',
      'Alex owes 10.00',
      'Jo is even',
    ]);
  });

  it('F5.AC4 balances are requested for the trip with the given tripId', async () => {
    const listBalances = jest.spyOn(apiClient, 'listBalances').mockResolvedValue(BALANCES);

    renderPanel();

    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(listBalances).toHaveBeenCalledWith('trip-1');
  });

  it('F5.AC6 a trip with no people shows the empty message and no rows', async () => {
    jest.spyOn(apiClient, 'listBalances').mockResolvedValue([]);

    renderPanel();

    await waitFor(() => expect(screen.getByText(EMPTY)).toBeTruthy());
    expect(rows()).toHaveLength(0);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('F5.AC7 a changed refreshKey reloads and keeps the old rows until the new ones arrive', async () => {
    const listBalances = jest
      .spyOn(apiClient, 'listBalances')
      .mockResolvedValueOnce(BALANCES);
    const second = deferred<Balance[]>();
    listBalances.mockReturnValueOnce(second.promise);

    const { rerender } = renderPanel(0);
    await waitFor(() => expect(rows()).toHaveLength(3));

    rerender(<BalancesPanel tripId="trip-1" refreshKey={1} />);

    expect(listBalances).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(rows().map((row) => row.textContent)).toEqual([
      'Sam is owed 50.00',
      'Alex owes 10.00',
      'Jo is even',
    ]);

    // A new person shows as "is even" and a removed person is gone once the new figures arrive.
    await act(async () =>
      second.resolve([
        { person_id: 'p1', name: 'Sam', balance_cents: 5000 },
        { person_id: 'p4', name: 'Kim', balance_cents: 0 },
      ]),
    );
    expect(rows().map((row) => row.textContent)).toEqual(['Sam is owed 50.00', 'Kim is even']);
  });

  it('F5.AC7 a refresh does not move focus', async () => {
    const listBalances = jest.spyOn(apiClient, 'listBalances').mockResolvedValueOnce(BALANCES);
    const refresh = deferred<Balance[]>();
    listBalances.mockReturnValueOnce(refresh.promise);

    const { rerender } = renderPanel(0);
    await waitFor(() => expect(rows()).toHaveLength(3));

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();

    rerender(<BalancesPanel tripId="trip-1" refreshKey={1} />);
    await act(async () => refresh.resolve(BALANCES));

    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it('F5.AC8 a failed load shows the error message and Try again, with no rows', async () => {
    jest.spyOn(apiClient, 'listBalances').mockRejectedValue(new ApiError('not_found', 404, null));

    renderPanel();

    await waitFor(() => expect(screen.getByText(FAILED)).toBeTruthy());
    expect(tryAgainButton()).toBeTruthy();
    expect(rows()).toHaveLength(0);
    expect(screen.queryByText(LOADING)).toBeNull();
  });

  it('F5.AC8 a failed refresh clears the rows and shows the error message and Try again', async () => {
    const listBalances = jest.spyOn(apiClient, 'listBalances').mockResolvedValueOnce(BALANCES);
    listBalances.mockRejectedValueOnce(new ApiError('Something went wrong. Try again.', 500, null));

    const { rerender } = renderPanel(0);
    await waitFor(() => expect(rows()).toHaveLength(3));

    rerender(<BalancesPanel tripId="trip-1" refreshKey={1} />);

    await waitFor(() => expect(screen.getByText(FAILED)).toBeTruthy());
    expect(rows()).toHaveLength(0);
    expect(screen.queryByText('Sam is owed 50.00')).toBeNull();
  });

  it('F5.AC8 focus stays on Try again after a failed retry, and a successful retry shows the rows', async () => {
    const listBalances = jest
      .spyOn(apiClient, 'listBalances')
      .mockRejectedValueOnce(new ApiError('not_found', 404, null));
    listBalances.mockRejectedValueOnce(new ApiError('not_found', 404, null));
    listBalances.mockResolvedValueOnce(BALANCES);

    renderPanel();
    await waitFor(() => expect(screen.getByText(FAILED)).toBeTruthy());

    const button = tryAgainButton();
    button.focus();
    fireEvent.click(button);

    await waitFor(() => expect(listBalances).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.activeElement).toBe(tryAgainButton()));
    expect(tryAgainButton()).toBe(button);
    expect(rows()).toHaveLength(0);

    fireEvent.click(button);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

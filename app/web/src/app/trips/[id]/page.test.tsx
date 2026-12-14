import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  ApiError,
  GENERIC_ERROR_MESSAGE,
  apiClient,
  type Expense,
  type Person,
  type Trip,
} from '../../../lib/api-client';
import TripPage from './page';

jest.mock('next/navigation', () => ({
  useParams: () => ({ id: mockTripId }),
}));

// Changed by a test before render to choose the trip ID in the route.
let mockTripId = 'trip-1';

jest.mock('../../../lib/api-client', () => {
  const actual = jest.requireActual('../../../lib/api-client');
  return {
    ...actual,
    apiClient: {
      getTrip: jest.fn(),
      listPeople: jest.fn(),
      addPerson: jest.fn(),
      removePerson: jest.fn(),
      listExpenses: jest.fn(),
      addExpense: jest.fn(),
      deleteExpense: jest.fn(),
      listBalances: jest.fn(),
      getSettleUp: jest.fn(),
      recordPayment: jest.fn(),
      deletePayment: jest.fn(),
    },
  };
});

const client = apiClient as unknown as {
  getTrip: jest.Mock;
  listPeople: jest.Mock;
  addPerson: jest.Mock;
  removePerson: jest.Mock;
  listExpenses: jest.Mock;
  addExpense: jest.Mock;
  deleteExpense: jest.Mock;
  listBalances: jest.Mock;
  getSettleUp: jest.Mock;
  recordPayment: jest.Mock;
  deletePayment: jest.Mock;
};

const LISBON: Trip = { id: 'trip-1', name: 'Lisbon', createdAt: '2026-11-25T10:00:00.000Z' };

beforeEach(() => {
  jest.resetAllMocks();
  mockTripId = 'trip-1';
  client.listPeople.mockResolvedValue([]);
  client.listExpenses.mockResolvedValue([]);
  client.listBalances.mockResolvedValue([]);
  client.getSettleUp.mockResolvedValue({ suggestions: [], payments: [] });
});

/** The name of each row in the people list, in the order shown. */
function listedNames(): (string | null | undefined)[] {
  return screen.getAllByRole('listitem').map((row) => row.querySelector('span')?.textContent);
}

/** The rows of the expense list, in the order shown. Expense rows have a Delete button, people rows do not. */
function expenseRows(): HTMLElement[] {
  return screen
    .getAllByRole('listitem')
    .filter((row) => within(row).queryByRole('button', { name: /^Delete / }) !== null);
}

describe('TripPage', () => {
  it('F2.R9 shows the trip name and a Back to trips link, and loads the trip by its ID', async () => {
    client.getTrip.mockResolvedValue(LISBON);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Lisbon' })).toBeTruthy());
    expect(client.getTrip).toHaveBeenCalledWith('trip-1');
    expect(screen.getByRole('link', { name: 'Back to trips' }).getAttribute('href')).toBe('/trips');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('F2.AC11 a trip that is missing or belongs to another user shows the not-found message and a Back to trips link', async () => {
    mockTripId = 'trip-of-user-a';
    client.getTrip.mockRejectedValue(new ApiError('not_found', 404, null));

    render(<TripPage />);

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('This trip could not be found.'),
    );
    expect(client.getTrip).toHaveBeenCalledWith('trip-of-user-a');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to trips' }).getAttribute('href')).toBe('/trips');
  });

  it('F2.AC11 a session-expired 401 shows no message, since the client is sending the visitor to Log in', async () => {
    client.getTrip.mockRejectedValue(new ApiError('', 401, null, true));

    render(<TripPage />);

    await waitFor(() => expect(client.getTrip).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('This trip could not be found.')).toBeNull();
  });

  it('F2.AC11 any other failure shows the generic message, not the not-found message', async () => {
    client.getTrip.mockRejectedValue(new ApiError(GENERIC_ERROR_MESSAGE, 500, null));

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(GENERIC_ERROR_MESSAGE));
    expect(screen.queryByText('This trip could not be found.')).toBeNull();
  });

  it('F3.AC1 adding a person saves them on this trip and puts them at the bottom of the people list, without a reload', async () => {
    const ANA: Person = { id: 'p1', name: 'Ana' };
    const SAM: Person = { id: 'p2', name: 'Sam' };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([ANA]);
    client.addPerson.mockResolvedValue(SAM);

    render(<TripPage />);

    await waitFor(() => expect(listedNames()).toEqual(['Ana']));
    fireEvent.change(screen.getByLabelText('Person name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));

    await waitFor(() => expect(listedNames()).toEqual(['Ana', 'Sam']));
    expect(client.addPerson).toHaveBeenCalledWith('trip-1', 'Sam');
    expect(screen.getByText('Person added.')).toBeTruthy();
    expect((screen.getByLabelText('Person name') as HTMLInputElement).value).toBe('');
  });

  it('F3.AC11 the People section reads top to bottom: the People heading, the Add person form, then the people list', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([{ id: 'p1', name: 'Ana' }]);

    render(<TripPage />);

    await waitFor(() => expect(listedNames()).toEqual(['Ana']));
    const heading = screen.getByRole('heading', { name: 'People' });
    const nameField = screen.getByLabelText('Person name');
    const firstRow = screen.getAllByRole('listitem')[0];
    expect(heading.compareDocumentPosition(nameField) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(nameField.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('F3.AC8 after a confirmed removal on the trip page the focus moves to the People heading', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
    ]);
    client.removePerson.mockResolvedValue(undefined);

    render(<TripPage />);

    await waitFor(() => expect(listedNames()).toEqual(['Ana', 'Ben']));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove person' }));

    await waitFor(() => expect(screen.getByText('Person removed.')).toBeTruthy());
    expect(client.removePerson).toHaveBeenCalledWith('trip-1', 'p1');
    expect(listedNames()).toEqual(['Ben']);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'People' }));
  });

  it('F3.AC11 when the people fail to load the People heading stays and the generic message shows in its place', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockRejectedValue(new ApiError(GENERIC_ERROR_MESSAGE, 500, null));

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(GENERIC_ERROR_MESSAGE));
    expect(screen.getByRole('heading', { name: 'People' })).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(screen.getByLabelText('Person name')).toBeTruthy();
  });

  it('F3.AC11 the people list shows names only, oldest added first, and loads the people of this trip', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
      { id: 'p3', name: 'Cleo' },
    ]);

    render(<TripPage />);

    await waitFor(() => expect(listedNames()).toEqual(['Ana', 'Ben', 'Cleo']));
    expect(client.listPeople).toHaveBeenCalledWith('trip-1');
    expect(screen.getByRole('heading', { name: 'People' })).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    rows.forEach((row) => {
      expect(within(row).getByRole('button', { name: /^Remove / })).toBeTruthy();
    });
    expect(screen.queryByText('No people yet. Add the people on this trip.')).toBeNull();
  });

  it('F4.AC1 adding an expense saves it, puts it at the top of the list without a reload, clears the form and shows Expense added.', async () => {
    const ANA: Person = { id: 'p1', name: 'Ana' };
    const SAM: Person = { id: 'p2', name: 'Sam' };
    const OLD: Expense = {
      id: 'e1',
      description: 'Taxi',
      amount_cents: 800,
      payer: { id: 'p1', name: 'Ana' },
      shares: [{ person_id: 'p1', name: 'Ana', share_cents: 800 }],
    };
    const NEW: Expense = {
      id: 'e2',
      description: 'Dinner',
      amount_cents: 1250,
      payer: { id: 'p2', name: 'Sam' },
      shares: [
        { person_id: 'p1', name: 'Ana', share_cents: 625 },
        { person_id: 'p2', name: 'Sam', share_cents: 625 },
      ],
    };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([ANA, SAM]);
    client.listExpenses.mockResolvedValue([OLD]);
    client.addExpense.mockResolvedValue(NEW);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete Taxi' })).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Dinner' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Paid by'), { target: { value: 'p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(screen.getByText('Expense added.')).toBeTruthy());
    expect(client.addExpense).toHaveBeenCalledWith('trip-1', {
      description: 'Dinner',
      amount: '12.50',
      payer_id: 'p2',
      participant_ids: ['p1', 'p2'],
    });
    const rows = expenseRows();
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Dinner')).toBeTruthy();
    expect(within(rows[1]).getByText('Taxi')).toBeTruthy();
    expect((screen.getByLabelText('Description') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('');
  });

  it('F4.AC8 a trip with no people shows the no-people message in place of the add form, and the Expenses heading', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([]);

    render(<TripPage />);

    await waitFor(() =>
      expect(
        screen.getByText('Add people to this trip before adding an expense.'),
      ).toBeTruthy(),
    );
    expect(screen.getByRole('heading', { name: 'Expenses' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    expect(client.addExpense).not.toHaveBeenCalled();
  });

  it('F4.AC9 lists every expense newest added first, with description, amount, payer and share line', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
    ]);
    client.listExpenses.mockResolvedValue([
      {
        id: 'e2',
        description: 'Dinner',
        amount_cents: 1250,
        payer: { id: 'p2', name: 'Ben' },
        shares: [
          { person_id: 'p1', name: 'Ana', share_cents: 625 },
          { person_id: 'p2', name: 'Ben', share_cents: 625 },
        ],
      },
      {
        id: 'e1',
        description: 'Taxi',
        amount_cents: 800,
        payer: { id: 'p1', name: 'Ana' },
        shares: [{ person_id: 'p1', name: 'Ana', share_cents: 800 }],
      },
    ]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete Dinner' })).toBeTruthy());
    expect(client.listExpenses).toHaveBeenCalledWith('trip-1');
    const rows = expenseRows();
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Dinner');
    expect(rows[0].textContent).toContain('12.50');
    expect(rows[0].textContent).toContain('Paid by Ben · shared by 2 people');
    expect(rows[0].textContent).toContain('Shares: Ana 6.25, Ben 6.25');
    expect(rows[1].textContent).toContain('Taxi');
    expect(rows[1].textContent).toContain('Paid by Ana · shared by 1 person');
    expect(screen.queryByText('No expenses yet. Add the first one above.')).toBeNull();
  });

  it('F4.AC9 a trip with no expenses shows the empty message under the Expenses heading', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([{ id: 'p1', name: 'Ana' }]);
    client.listExpenses.mockResolvedValue([]);

    render(<TripPage />);

    await waitFor(() =>
      expect(screen.getByText('No expenses yet. Add the first one above.')).toBeTruthy(),
    );
    expect(screen.getByRole('heading', { name: 'Expenses' })).toBeTruthy();
  });

  it('F4.R10 a person removed from the trip is no longer offered in the expense form', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
    ]);
    client.removePerson.mockResolvedValue(undefined);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Ben' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove person' }));

    await waitFor(() => expect(screen.getByText('Person removed.')).toBeTruthy());
    const payer = screen.getByLabelText('Paid by') as HTMLSelectElement;
    const values = Array.from(payer.options).map((option) => option.value);
    expect(values).toEqual(['', 'p1']);
  });

  it('F5.AC7 the Balances section sits below the Expenses section and loads the balances of this trip', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([{ id: 'p1', name: 'Ana' }]);
    client.listBalances.mockResolvedValue([{ person_id: 'p1', name: 'Ana', balance_cents: 0 }]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Ana is even')).toBeTruthy());
    expect(client.listBalances).toHaveBeenCalledWith('trip-1');
    const expensesHeading = screen.getByRole('heading', { name: 'Expenses' });
    const balancesHeading = screen.getByRole('heading', { name: 'Balances' });
    expect(
      expensesHeading.compareDocumentPosition(balancesHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('F5.AC7 adding an expense reloads the Balances section without a page reload', async () => {
    const ANA: Person = { id: 'p1', name: 'Ana' };
    const SAM: Person = { id: 'p2', name: 'Sam' };
    const DINNER: Expense = {
      id: 'e1',
      description: 'Dinner',
      amount_cents: 1250,
      payer: { id: 'p2', name: 'Sam' },
      shares: [
        { person_id: 'p1', name: 'Ana', share_cents: 625 },
        { person_id: 'p2', name: 'Sam', share_cents: 625 },
      ],
    };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([ANA, SAM]);
    client.addExpense.mockResolvedValue(DINNER);
    client.listBalances
      .mockResolvedValueOnce([
        { person_id: 'p1', name: 'Ana', balance_cents: 0 },
        { person_id: 'p2', name: 'Sam', balance_cents: 0 },
      ])
      .mockResolvedValueOnce([
        { person_id: 'p1', name: 'Ana', balance_cents: -625 },
        { person_id: 'p2', name: 'Sam', balance_cents: 625 },
      ]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Ana is even')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Dinner' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Paid by'), { target: { value: 'p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(screen.getByText('Ana owes 6.25')).toBeTruthy());
    expect(screen.getByText('Sam is owed 6.25')).toBeTruthy();
    expect(client.listBalances).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Ana is even')).toBeNull();
  });

  it('F5.AC7 deleting an expense reloads the Balances section without a page reload', async () => {
    const TAXI: Expense = {
      id: 'e1',
      description: 'Taxi',
      amount_cents: 800,
      payer: { id: 'p1', name: 'Ana' },
      shares: [{ person_id: 'p1', name: 'Ana', share_cents: 800 }],
    };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([{ id: 'p1', name: 'Ana' }]);
    client.listExpenses.mockResolvedValue([TAXI]);
    client.deleteExpense.mockResolvedValue(undefined);
    client.listBalances
      .mockResolvedValueOnce([{ person_id: 'p1', name: 'Ana', balance_cents: 800 }])
      .mockResolvedValueOnce([{ person_id: 'p1', name: 'Ana', balance_cents: 0 }]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Ana is owed 8.00')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Delete Taxi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete expense' }));

    await waitFor(() => expect(screen.getByText('Ana is even')).toBeTruthy());
    expect(screen.queryByText('Ana is owed 8.00')).toBeNull();
    expect(client.listBalances).toHaveBeenCalledTimes(2);
  });

  it('F5.AC7 adding a person reloads the Balances section, and the new person shows as "is even"', async () => {
    const ANA: Person = { id: 'p1', name: 'Ana' };
    const SAM: Person = { id: 'p2', name: 'Sam' };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([ANA]);
    client.addPerson.mockResolvedValue(SAM);
    client.listBalances
      .mockResolvedValueOnce([{ person_id: 'p1', name: 'Ana', balance_cents: 0 }])
      .mockResolvedValueOnce([
        { person_id: 'p1', name: 'Ana', balance_cents: 0 },
        { person_id: 'p2', name: 'Sam', balance_cents: 0 },
      ]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Ana is even')).toBeTruthy());
    expect(screen.queryByText('Sam is even')).toBeNull();
    fireEvent.change(screen.getByLabelText('Person name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));

    await waitFor(() => expect(screen.getByText('Sam is even')).toBeTruthy());
    expect(client.listBalances).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Person added.')).toBeTruthy();
  });

  it('F5.AC7 removing a person reloads the Balances section, and the removed person no longer appears', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
    ]);
    client.removePerson.mockResolvedValue(undefined);
    client.listBalances
      .mockResolvedValueOnce([
        { person_id: 'p1', name: 'Ana', balance_cents: 0 },
        { person_id: 'p2', name: 'Ben', balance_cents: 0 },
      ])
      .mockResolvedValueOnce([{ person_id: 'p1', name: 'Ana', balance_cents: 0 }]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Ben is even')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove person' }));

    await waitFor(() => expect(screen.queryByText('Ben is even')).toBeNull());
    expect(screen.getByText('Ana is even')).toBeTruthy();
    expect(client.listBalances).toHaveBeenCalledTimes(2);
  });

  it('F5.AC7 a failed delete does not reload the Balances section', async () => {
    const TAXI: Expense = {
      id: 'e1',
      description: 'Taxi',
      amount_cents: 800,
      payer: { id: 'p1', name: 'Ana' },
      shares: [{ person_id: 'p1', name: 'Ana', share_cents: 800 }],
    };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([{ id: 'p1', name: 'Ana' }]);
    client.listExpenses.mockResolvedValue([TAXI]);
    client.deleteExpense.mockRejectedValue(new ApiError(GENERIC_ERROR_MESSAGE, 500, null));
    client.listBalances.mockResolvedValue([{ person_id: 'p1', name: 'Ana', balance_cents: 800 }]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Ana is owed 8.00')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Delete Taxi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete expense' }));

    await waitFor(() => expect(client.deleteExpense).toHaveBeenCalledTimes(1));
    expect(client.listBalances).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Ana is owed 8.00')).toBeTruthy();
  });

  it('F6.AC18 the Settle up section sits below the Balances section and loads the suggestions of this trip', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([{ id: 'p1', name: 'Ana' }]);

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Everyone is even. No payments are needed.')).toBeTruthy());
    expect(client.getSettleUp).toHaveBeenCalledWith('trip-1');
    const balancesHeading = screen.getByRole('heading', { name: 'Balances' });
    const settleUpHeading = screen.getByRole('heading', { name: 'Settle up' });
    expect(
      balancesHeading.compareDocumentPosition(settleUpHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('F6.AC18 adding an expense reloads the Settle up suggestions without a page reload and with no message', async () => {
    const ANA: Person = { id: 'p1', name: 'Ana' };
    const SAM: Person = { id: 'p2', name: 'Sam' };
    const DINNER: Expense = {
      id: 'e1',
      description: 'Dinner',
      amount_cents: 1250,
      payer: { id: 'p2', name: 'Sam' },
      shares: [
        { person_id: 'p1', name: 'Ana', share_cents: 625 },
        { person_id: 'p2', name: 'Sam', share_cents: 625 },
      ],
    };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([ANA, SAM]);
    client.addExpense.mockResolvedValue(DINNER);
    client.getSettleUp
      .mockResolvedValueOnce({ suggestions: [], payments: [] })
      .mockResolvedValueOnce({
        suggestions: [{ payer: { id: 'p1', name: 'Ana' }, payee: { id: 'p2', name: 'Sam' }, amount_cents: 625 }],
        payments: [],
      });

    render(<TripPage />);

    await waitFor(() => expect(screen.getByText('Everyone is even. No payments are needed.')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Dinner' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Paid by'), { target: { value: 'p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^Mark as paid/ })).toHaveLength(1),
    );
    expect(client.getSettleUp).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Everyone is even. No payments are needed.')).toBeNull();
    expect(screen.queryByText(/Refresh to see/)).toBeNull();
  });

  it('F6.AC18 deleting an expense reloads the Settle up suggestions without a page reload and with no message', async () => {
    const TAXI: Expense = {
      id: 'e1',
      description: 'Taxi',
      amount_cents: 800,
      payer: { id: 'p1', name: 'Ana' },
      shares: [{ person_id: 'p1', name: 'Ana', share_cents: 800 }],
    };
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
    ]);
    client.listExpenses.mockResolvedValue([TAXI]);
    client.deleteExpense.mockResolvedValue(undefined);
    client.getSettleUp
      .mockResolvedValueOnce({
        suggestions: [{ payer: { id: 'p2', name: 'Ben' }, payee: { id: 'p1', name: 'Ana' }, amount_cents: 400 }],
        payments: [],
      })
      .mockResolvedValueOnce({ suggestions: [], payments: [] });

    render(<TripPage />);

    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Mark as paid/ })).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Taxi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete expense' }));

    await waitFor(() => expect(screen.getByText('Everyone is even. No payments are needed.')).toBeTruthy());
    expect(client.getSettleUp).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: /^Mark as paid/ })).toBeNull();
    expect(screen.queryByText(/Refresh to see/)).toBeNull();
  });

  it('F6.AC18 recording a payment reloads Settle up and Balances together', async () => {
    client.getTrip.mockResolvedValue(LISBON);
    client.listPeople.mockResolvedValue([
      { id: 'p1', name: 'Ana' },
      { id: 'p2', name: 'Ben' },
    ]);
    client.recordPayment.mockResolvedValue({
      id: 'pay1',
      payer: { id: 'p2', name: 'Ben' },
      payee: { id: 'p1', name: 'Ana' },
      amount_cents: 400,
    });
    client.listBalances
      .mockResolvedValueOnce([
        { person_id: 'p1', name: 'Ana', balance_cents: 400 },
        { person_id: 'p2', name: 'Ben', balance_cents: -400 },
      ])
      .mockResolvedValueOnce([
        { person_id: 'p1', name: 'Ana', balance_cents: 0 },
        { person_id: 'p2', name: 'Ben', balance_cents: 0 },
      ]);
    client.getSettleUp
      .mockResolvedValueOnce({
        suggestions: [{ payer: { id: 'p2', name: 'Ben' }, payee: { id: 'p1', name: 'Ana' }, amount_cents: 400 }],
        payments: [],
      })
      .mockResolvedValue({ suggestions: [], payments: [] });

    render(<TripPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: /^Mark as paid/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /^Mark as paid/ }));

    await waitFor(() => expect(screen.getByText('Everyone is even. No payments are needed.')).toBeTruthy());
    expect(client.recordPayment).toHaveBeenCalledWith('trip-1', {
      payer_id: 'p2',
      payee_id: 'p1',
      amount_cents: 400,
    });
    expect(screen.getByText('Payment recorded.')).toBeTruthy();
    expect(client.listBalances).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.getByText('Ana is even')).toBeTruthy());
  });
});

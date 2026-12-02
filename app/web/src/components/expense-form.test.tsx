import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError, type Expense, type NewExpense, type Person } from '../lib/api-client';
import { ExpenseForm, type ExpenseFormProps } from './expense-form';

const SAM: Person = { id: 'p1', name: 'Sam' };
const ALEX: Person = { id: 'p2', name: 'Alex' };
const PEOPLE = [SAM, ALEX];

const SAVED: Expense = {
  id: 'e1',
  description: 'Lunch',
  amount_cents: 1250,
  payer: { id: 'p1', name: 'Sam' },
  shares: [
    { person_id: 'p1', name: 'Sam', share_cents: 625 },
    { person_id: 'p2', name: 'Alex', share_cents: 625 },
  ],
};

const ADD_FAILED = 'Could not add this expense. Try again.';

function renderForm(overrides: Partial<ExpenseFormProps> = {}) {
  const addExpense = (overrides.addExpense ??
    jest.fn((_expense: NewExpense) => Promise.resolve(SAVED))) as jest.Mock;
  const onAdded = overrides.onAdded ?? jest.fn();
  const people = overrides.people ?? PEOPLE;
  const { rerender } = render(
    <ExpenseForm people={people} addExpense={addExpense} onAdded={onAdded} />,
  );
  return {
    addExpense,
    onAdded,
    rerender: (nextPeople: Person[]) =>
      rerender(<ExpenseForm people={nextPeople} addExpense={addExpense} onAdded={onAdded} />),
    description: () => screen.getByLabelText('Description') as HTMLInputElement,
    amount: () => screen.getByLabelText('Amount') as HTMLInputElement,
    payer: () => screen.getByLabelText('Paid by') as HTMLSelectElement,
    share: (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement,
    submit: () => fireEvent.click(screen.getByRole('button', { name: 'Add expense' })),
  };
}

/** Fills every field with a valid expense: Lunch, 12.50, Sam paid, both shared. */
function fillValid(form: ReturnType<typeof renderForm>) {
  fireEvent.change(form.description(), { target: { value: 'Lunch' } });
  fireEvent.change(form.amount(), { target: { value: '12.50' } });
  fireEvent.change(form.payer(), { target: { value: 'p1' } });
}

describe('ExpenseForm', () => {
  it('F4.AC1 shows labelled Description, Amount and Paid by fields and an Add expense button', () => {
    const form = renderForm();

    expect(form.description().type).toBe('text');
    expect(form.amount().type).toBe('text');
    expect(form.payer().tagName).toBe('SELECT');
    expect(screen.getByRole('group', { name: 'Shared by' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
  });

  it('F4.AC1 the payer select starts with an empty first option and lists each person', () => {
    const form = renderForm();

    const options = Array.from(form.payer().options);
    expect(options[0].value).toBe('');
    expect(options[0].textContent).toBe('');
    expect(options.slice(1).map((option) => option.value)).toEqual(['p1', 'p2']);
  });

  it('F4.AC1 a valid expense is sent, the fields are cleared, "Expense added." is announced and onAdded gets the expense', async () => {
    const form = renderForm();
    fillValid(form);
    form.submit();

    await waitFor(() => expect(form.onAdded).toHaveBeenCalledWith(SAVED));
    expect(form.addExpense).toHaveBeenCalledWith({
      description: 'Lunch',
      amount: '12.50',
      payer_id: 'p1',
      participant_ids: ['p1', 'p2'],
    });
    expect(form.description().value).toBe('');
    expect(form.amount().value).toBe('');
    expect(form.payer().value).toBe('');
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Expense added.');
  });

  it('F4.AC2 sends the description without leading and trailing spaces', async () => {
    const form = renderForm();
    fireEvent.change(form.description(), { target: { value: '  Lunch  ' } });
    fireEvent.change(form.amount(), { target: { value: '12' } });
    fireEvent.change(form.payer(), { target: { value: 'p1' } });
    form.submit();

    await waitFor(() => expect(form.addExpense).toHaveBeenCalledTimes(1));
    expect(form.addExpense.mock.calls[0][0].description).toBe('Lunch');
  });

  it.each([
    ['', 'Enter a description.'],
    ['   ', 'Enter a description.'],
    ['a'.repeat(101), 'Descriptions can be up to 100 characters.'],
  ])(
    'F4.AC2 description %j shows "%s" under the field and sends no request',
    (value, message) => {
      const form = renderForm();
      fireEvent.change(form.description(), { target: { value } });
      fireEvent.change(form.amount(), { target: { value: '12' } });
      fireEvent.change(form.payer(), { target: { value: 'p1' } });
      form.submit();

      const error = screen.getByText(message);
      expect(form.description().getAttribute('aria-describedby')).toBe(error.id);
      expect(form.addExpense).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['', 'Enter an amount.'],
    ['abc', 'Enter an amount like 12.50.'],
    ['1,000.00', 'Enter an amount like 12.50.'],
    ['0', 'The amount must be more than zero.'],
    ['-5', 'The amount must be more than zero.'],
    ['1000000.01', 'The amount can be up to 1,000,000.00.'],
    ['1.234', 'Use at most two decimal places, like 12.50.'],
  ])(
    'F4.AC3 amount %j shows "%s" under the field and sends no request',
    (value, message) => {
      const form = renderForm();
      fireEvent.change(form.description(), { target: { value: 'Lunch' } });
      fireEvent.change(form.amount(), { target: { value } });
      fireEvent.change(form.payer(), { target: { value: 'p1' } });
      form.submit();

      const error = screen.getByText(message);
      expect(form.amount().getAttribute('aria-describedby')).toBe(error.id);
      expect(form.addExpense).not.toHaveBeenCalled();
    },
  );

  it('F4.AC3 an amount with a valid form is sent as typed text', async () => {
    const form = renderForm();
    fireEvent.change(form.description(), { target: { value: 'Lunch' } });
    fireEvent.change(form.amount(), { target: { value: '.5' } });
    fireEvent.change(form.payer(), { target: { value: 'p1' } });
    form.submit();

    await waitFor(() => expect(form.addExpense).toHaveBeenCalledTimes(1));
    expect(form.addExpense.mock.calls[0][0].amount).toBe('.5');
  });

  it('F4.AC4 no payer shows "Choose who paid." under the select and sends no request', () => {
    const form = renderForm();
    fireEvent.change(form.description(), { target: { value: 'Lunch' } });
    fireEvent.change(form.amount(), { target: { value: '12.50' } });
    form.submit();

    const error = screen.getByText('Choose who paid.');
    expect(form.payer().getAttribute('aria-describedby')).toBe(error.id);
    expect(form.addExpense).not.toHaveBeenCalled();
  });

  it('F4.AC5 every person is checked when the form opens', () => {
    const form = renderForm();

    expect(form.share('Sam').checked).toBe(true);
    expect(form.share('Alex').checked).toBe(true);
  });

  it('F4.AC5 with no one checked, "Choose at least one person to share this expense." shows under the group and no request is sent', () => {
    const form = renderForm();
    fillValid(form);
    fireEvent.click(form.share('Sam'));
    fireEvent.click(form.share('Alex'));
    form.submit();

    const error = screen.getByText('Choose at least one person to share this expense.');
    expect(screen.getByRole('group', { name: 'Shared by' }).getAttribute('aria-describedby')).toBe(
      error.id,
    );
    expect(form.addExpense).not.toHaveBeenCalled();
  });

  it('F4.AC5 unticking one person sends only the people still checked', async () => {
    const form = renderForm();
    fillValid(form);
    fireEvent.click(form.share('Alex'));
    form.submit();

    await waitFor(() => expect(form.addExpense).toHaveBeenCalledTimes(1));
    expect(form.addExpense.mock.calls[0][0].participant_ids).toEqual(['p1']);
  });

  it('F4.AC5 after a success every checkbox is checked again', async () => {
    const form = renderForm();
    fillValid(form);
    fireEvent.click(form.share('Alex'));
    form.submit();

    await waitFor(() => expect(form.onAdded).toHaveBeenCalledTimes(1));
    expect(form.share('Sam').checked).toBe(true);
    expect(form.share('Alex').checked).toBe(true);
  });

  it('F4.AC5 a person added while the form is open is checked and sent with the expense', async () => {
    const CAROL: Person = { id: 'p3', name: 'Carol' };
    const form = renderForm();
    fillValid(form);
    form.rerender([SAM, ALEX, CAROL]);

    expect(form.share('Carol').checked).toBe(true);
    form.submit();

    await waitFor(() => expect(form.addExpense).toHaveBeenCalledTimes(1));
    expect(form.addExpense.mock.calls[0][0].participant_ids).toEqual(['p1', 'p2', 'p3']);
  });

  it('F4.AC5 a person who was unticked stays unticked when someone else is added', async () => {
    const CAROL: Person = { id: 'p3', name: 'Carol' };
    const form = renderForm();
    fillValid(form);
    fireEvent.click(form.share('Alex'));
    form.rerender([SAM, ALEX, CAROL]);

    expect(form.share('Alex').checked).toBe(false);
    expect(form.share('Sam').checked).toBe(true);
    expect(form.share('Carol').checked).toBe(true);
    form.submit();

    await waitFor(() => expect(form.addExpense).toHaveBeenCalledTimes(1));
    expect(form.addExpense.mock.calls[0][0].participant_ids).toEqual(['p1', 'p3']);
  });

  it('F4.AC2 the description error is announced with role alert', () => {
    const form = renderForm();
    fireEvent.change(form.description(), { target: { value: '   ' } });
    fireEvent.change(form.amount(), { target: { value: '12' } });
    fireEvent.change(form.payer(), { target: { value: 'p1' } });
    form.submit();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Enter a description.');
    expect(alert.id).toBe(form.description().getAttribute('aria-describedby'));
  });

  it('F4.AC8 with no people the form is replaced by "Add people to this trip before adding an expense."', () => {
    const form = renderForm({ people: [] });

    expect(screen.getByText('Add people to this trip before adding an expense.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    expect(screen.queryByLabelText('Description')).toBeNull();
    expect(form.addExpense).not.toHaveBeenCalled();
  });

  it('F4.AC14 a network failure shows "Could not add this expense. Try again." and keeps the typed values', async () => {
    const addExpense = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const form = renderForm({ addExpense });
    fillValid(form);
    form.submit();

    expect(await screen.findByText(ADD_FAILED)).toBeTruthy();
    expect(form.description().value).toBe('Lunch');
    expect(form.amount().value).toBe('12.50');
    expect(form.payer().value).toBe('p1');
    expect(form.onAdded).not.toHaveBeenCalled();
  });

  it('F4.AC14 a server failure with no copy of its own shows "Could not add this expense. Try again." and keeps the typed values', async () => {
    const addExpense = jest.fn(() =>
      Promise.reject(new ApiError('payer_not_on_trip', 400, null)),
    );
    const form = renderForm({ addExpense });
    fillValid(form);
    form.submit();

    expect(await screen.findByText(ADD_FAILED)).toBeTruthy();
    expect(form.description().value).toBe('Lunch');
    expect(form.amount().value).toBe('12.50');
    expect(form.payer().value).toBe('p1');
  });

  it('F4.AC14 a participant_not_on_trip response shows "Could not add this expense. Try again."', async () => {
    const addExpense = jest.fn(() =>
      Promise.reject(new ApiError('participant_not_on_trip', 400, null)),
    );
    const form = renderForm({ addExpense });
    fillValid(form);
    form.submit();

    expect(await screen.findByText(ADD_FAILED)).toBeTruthy();
  });

  it('F4.AC14 the button is disabled while the request is in flight', async () => {
    let finish: (expense: Expense) => void = () => undefined;
    const addExpense = jest.fn(
      () =>
        new Promise<Expense>((resolve) => {
          finish = resolve;
        }),
    );
    const form = renderForm({ addExpense });
    fillValid(form);
    form.submit();

    const button = screen.getByRole('button', { name: 'Add expense' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    await act(async () => {
      finish(SAVED);
    });
    expect(button.disabled).toBe(false);
  });
});

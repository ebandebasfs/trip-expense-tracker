import { createRef } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type Expense } from '../lib/api-client';
import { ExpenseList, type ExpenseListProps } from './expense-list';

const EXPENSES: Expense[] = [
  {
    id: 'e2',
    description: 'Dinner',
    amount_cents: 2500,
    payer: { id: 'p1', name: 'Ana' },
    shares: [
      { person_id: 'p1', name: 'Ana', share_cents: 1250 },
      { person_id: 'p2', name: 'Ben', share_cents: 1250 },
    ],
  },
  {
    id: 'e1',
    description: 'Taxi',
    amount_cents: 905,
    payer: { id: 'p2', name: 'Ben' },
    shares: [{ person_id: 'p2', name: 'Ben', share_cents: 905 }],
  },
];

const DELETED_MESSAGE = 'Expense deleted.';
const NOT_FOUND_MESSAGE = 'This expense is no longer on this trip.';
const FAILED_MESSAGE = 'Could not delete this expense. Try again.';
const EMPTY_MESSAGE = 'No expenses yet. Add the first one above.';

// The trip page renders the Expenses heading. The harness does the same, and passes its ref in.
function renderList(overrides: Partial<ExpenseListProps> = {}) {
  const deleteExpense = overrides.deleteExpense ?? jest.fn((_expenseId: string) => Promise.resolve());
  const headingRef = createRef<HTMLHeadingElement>();
  render(
    <>
      <h2 ref={headingRef} tabIndex={-1}>
        Expenses
      </h2>
      <ExpenseList
        expenses={overrides.expenses ?? EXPENSES}
        loading={overrides.loading ?? false}
        deleteExpense={deleteExpense}
        headingRef={headingRef}
        onChanged={overrides.onChanged}
      />
    </>,
  );
  return { deleteExpense, headingRef };
}

function rowFor(description: string): HTMLElement {
  return screen.getByText(description).closest('li') as HTMLElement;
}

function clickDelete(description: string) {
  fireEvent.click(screen.getByRole('button', { name: `Delete ${description}` }));
}

function confirmDelete() {
  fireEvent.click(screen.getByRole('button', { name: 'Delete expense' }));
}

function panelFor(description: string): HTMLElement {
  return screen.getByRole('group', { name: `Delete "${description}"? This cannot be undone.` });
}

describe('ExpenseList', () => {
  it('F4.AC9 rows appear in the order given, each with description, amount, payer, share line and a Delete button', () => {
    renderList();

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Dinner');
    expect(rows[0].textContent).toContain('25.00');
    expect(rows[0].textContent).toContain('Paid by Ana · shared by 2 people');
    expect(rows[0].textContent).toContain('Shares: Ana 12.50, Ben 12.50');
    expect(rows[1].textContent).toContain('Taxi');
    expect(rows[1].textContent).toContain('9.05');
    expect(rows[1].textContent).toContain('Paid by Ben · shared by 1 person');
    expect(rows[1].textContent).toContain('Shares: Ben 9.05');
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Delete Dinner', 'Delete Taxi']);
  });

  it('F4.AC9 shows the loading message while the expenses load', () => {
    renderList({ expenses: [], loading: true });

    expect(screen.getByText('Loading expenses…')).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull();
  });

  it('F4.AC9 with no expenses shows "No expenses yet. Add the first one above."', () => {
    renderList({ expenses: [] });

    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('F4.AC10 Delete opens a panel with the description sentence, Cancel first, then Delete expense, and the panel takes focus', () => {
    renderList();

    clickDelete('Dinner');

    const panel = panelFor('Dinner');
    expect(panel.textContent).toContain('Delete "Dinner"? This cannot be undone.');
    const buttons = within(panel).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Cancel', 'Delete expense']);
    expect(document.activeElement).toBe(panel);
  });

  it('F4.AC10 Cancel closes the panel, sends no request and keeps the row unchanged', () => {
    const { deleteExpense } = renderList();

    clickDelete('Dinner');
    fireEvent.click(within(panelFor('Dinner')).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('group', { name: /Delete "Dinner"/ })).toBeNull();
    expect(deleteExpense).not.toHaveBeenCalled();
    expect(rowFor('Dinner').textContent).toContain('Shares: Ana 12.50, Ben 12.50');
  });

  it('F4.AC10 Escape closes the panel, sends no request and keeps the row listed', () => {
    const { deleteExpense } = renderList();

    clickDelete('Dinner');
    fireEvent.keyDown(panelFor('Dinner'), { key: 'Escape' });

    expect(screen.queryByRole('group', { name: /Delete "Dinner"/ })).toBeNull();
    expect(deleteExpense).not.toHaveBeenCalled();
    expect(rowFor('Dinner')).toBeTruthy();
  });

  it('F4.AC10 a confirmed delete removes the row and shows "Expense deleted." in a polite live region', async () => {
    const { deleteExpense } = renderList();

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(DELETED_MESSAGE)).toBeTruthy());
    expect(deleteExpense).toHaveBeenCalledWith('e2');
    expect(screen.queryByText('Dinner')).toBeNull();
    expect(screen.getByText('Taxi')).toBeTruthy();
    expect(screen.getByText(DELETED_MESSAGE).getAttribute('aria-live')).toBe('polite');
  });

  it('F4.AC10 after a confirmed delete the focus moves to the Expenses heading passed in as headingRef', async () => {
    const { headingRef } = renderList();

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(DELETED_MESSAGE)).toBeTruthy());
    expect(document.activeElement).toBe(headingRef.current);
  });

  it('F4.AC10 after deleting the last expense the focus moves to the empty message', async () => {
    renderList({ expenses: [EXPENSES[1]] });

    clickDelete('Taxi');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByText(EMPTY_MESSAGE));
  });

  it('F4.AC11 a not_found response removes the row and shows "This expense is no longer on this trip."', async () => {
    const deleteExpense = jest.fn(() =>
      Promise.reject(new ApiError('not_found', 404, null)),
    );
    renderList({ deleteExpense });

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(NOT_FOUND_MESSAGE)).toBeTruthy());
    expect(screen.queryByText('Dinner')).toBeNull();
    expect(screen.getByText('Taxi')).toBeTruthy();
  });

  it('F4.AC11 any other failure keeps the row and shows "Could not delete this expense. Try again."', async () => {
    const deleteExpense = jest.fn(() =>
      Promise.reject(new ApiError('Server error', 500, null)),
    );
    renderList({ deleteExpense });

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(FAILED_MESSAGE)).toBeTruthy());
    expect(rowFor('Dinner')).toBeTruthy();
    expect(screen.queryByText(NOT_FOUND_MESSAGE)).toBeNull();
    expect(screen.queryByText(DELETED_MESSAGE)).toBeNull();
  });

  it('F5.AC7 a confirmed delete calls onChanged once', async () => {
    const onChanged = jest.fn();
    renderList({ onChanged });

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(DELETED_MESSAGE)).toBeTruthy());
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('F5.AC7 a failed delete does not call onChanged', async () => {
    const onChanged = jest.fn();
    const deleteExpense = jest.fn(() => Promise.reject(new ApiError('Server error', 500, null)));
    renderList({ deleteExpense, onChanged });

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(FAILED_MESSAGE)).toBeTruthy());
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('F5.AC7 a not_found delete does not call onChanged, since this user did not delete the expense', async () => {
    const onChanged = jest.fn();
    const deleteExpense = jest.fn(() => Promise.reject(new ApiError('not_found', 404, null)));
    renderList({ deleteExpense, onChanged });

    clickDelete('Dinner');
    confirmDelete();

    await waitFor(() => expect(screen.getByText(NOT_FOUND_MESSAGE)).toBeTruthy());
    expect(onChanged).not.toHaveBeenCalled();
  });
});

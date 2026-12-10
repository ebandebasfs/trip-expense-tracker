import { createRef } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type Person } from '../lib/api-client';
import { PeopleList, type PeopleListProps } from './people-list';

const PEOPLE: Person[] = [
  { id: 'p1', name: 'Ana' },
  { id: 'p2', name: 'Ben' },
  { id: 'p3', name: 'Cy' },
];

const REMOVED_MESSAGE = 'Person removed.';
const IN_USE_MESSAGE = "This person is in an expense or payment, so they can't be removed.";
const FAILED_MESSAGE = 'Could not remove this person. Try again.';
const NOT_FOUND_MESSAGE = 'This person is no longer on this trip.';
const EMPTY_MESSAGE = 'No people yet. Add the people on this trip.';

// The trip page renders the People heading. The harness does the same, and passes its ref in.
function renderList(overrides: Partial<PeopleListProps> = {}) {
  const removePerson = overrides.removePerson ?? jest.fn((_personId: string) => Promise.resolve());
  const headingRef = createRef<HTMLHeadingElement>();
  render(
    <>
      <h2 ref={headingRef} tabIndex={-1}>
        People
      </h2>
      <PeopleList
        people={overrides.people ?? PEOPLE}
        loading={overrides.loading ?? false}
        removePerson={removePerson}
        headingRef={headingRef}
        onChanged={overrides.onChanged}
      />
    </>,
  );
  return { removePerson };
}

function rowFor(name: string): HTMLElement {
  return screen.getByText(name).closest('li') as HTMLElement;
}

function clickRemove(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Remove ${name}` }));
}

function confirmRemove() {
  fireEvent.click(screen.getByRole('button', { name: 'Remove person' }));
}

function panelFor(name: string): HTMLElement {
  return screen.getByRole('group', { name: `Remove ${name} from this trip?` });
}

describe('PeopleList', () => {
  it('F3.AC11 rows appear in the order given, each showing the name only with a Remove button', () => {
    renderList();

    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('span')?.textContent)).toEqual(['Ana', 'Ben', 'Cy']);
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Remove Ana', 'Remove Ben', 'Remove Cy']);
  });

  it('F3.AC11 shows the loading message while the people load', () => {
    renderList({ people: [], loading: true });

    expect(screen.getByText('Loading people…')).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull();
  });

  it('F3.AC11 shows the empty message when there are no people', () => {
    renderList({ people: [] });

    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('F3.AC7 Remove opens a panel with Cancel first, then Remove person, and the panel takes focus', () => {
    renderList();

    clickRemove('Ana');

    const panel = panelFor('Ana');
    const buttons = within(panel).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Cancel', 'Remove person']);
    expect(document.activeElement).toBe(panel);
  });

  it('F3.AC7 Cancel closes the panel, sends no request and keeps the person listed', () => {
    const { removePerson } = renderList();

    clickRemove('Ana');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('group', { name: 'Remove Ana from this trip?' })).toBeNull();
    expect(removePerson).not.toHaveBeenCalled();
    expect(rowFor('Ana')).toBeTruthy();
  });

  it('F3.AC7 Escape closes the panel, sends no request and keeps the person listed', () => {
    const { removePerson } = renderList();

    clickRemove('Ana');
    fireEvent.keyDown(panelFor('Ana'), { key: 'Escape' });

    expect(screen.queryByRole('group', { name: 'Remove Ana from this trip?' })).toBeNull();
    expect(removePerson).not.toHaveBeenCalled();
    expect(rowFor('Ana')).toBeTruthy();
  });

  it('F3.AC8 a confirmed removal removes the row and shows "Person removed."', async () => {
    const { removePerson } = renderList();

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(screen.getByText(REMOVED_MESSAGE)).toBeTruthy());
    expect(removePerson).toHaveBeenCalledWith('p1');
    expect(screen.queryByText('Ana')).toBeNull();
    expect(screen.getByText('Ben')).toBeTruthy();
  });

  it('F3.AC8 after a removal the focus moves to the People heading passed in as headingRef', async () => {
    renderList();

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(screen.getByText(REMOVED_MESSAGE)).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'People' }));
  });

  it('F3.AC8 the list renders no heading of its own, since the trip page renders the People heading', () => {
    render(
      <PeopleList
        people={PEOPLE}
        loading={false}
        removePerson={jest.fn((_personId: string) => Promise.resolve())}
        headingRef={createRef<HTMLHeadingElement>()}
      />,
    );

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('F3.AC8 after removing the last person the focus moves to the empty message', async () => {
    renderList({ people: [{ id: 'p1', name: 'Ana' }] });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByText(EMPTY_MESSAGE));
  });

  it('F3.AC8 a second confirm while the removal is in flight sends one request', () => {
    const removePerson = jest.fn((_personId: string) => new Promise<void>(() => {}));
    renderList({ removePerson });

    clickRemove('Ana');
    confirmRemove();
    confirmRemove();

    expect(removePerson).toHaveBeenCalledTimes(1);
  });

  it('F3.AC8 a person who is no longer on the trip is removed from the list with a message', async () => {
    const removePerson = jest.fn((_personId: string) =>
      Promise.reject(new ApiError('not_found', 404, null)),
    );
    renderList({ removePerson });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(screen.getByText(NOT_FOUND_MESSAGE)).toBeTruthy());
    expect(screen.queryByText('Ana')).toBeNull();
    expect(screen.getByText('Ben')).toBeTruthy();
  });

  it('F3.AC9 a person in an expense is not removed and the row shows the blocked message', async () => {
    const removePerson = jest.fn((_personId: string) =>
      Promise.reject(new ApiError('person_in_use', 409, null)),
    );
    renderList({ removePerson });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(within(rowFor('Ana')).getByText(IN_USE_MESSAGE)).toBeTruthy());
    expect(rowFor('Ana')).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
  });

  it('F3.AC10 a person in a payment is not removed and stays listed', async () => {
    const removePerson = jest.fn((_personId: string) =>
      Promise.reject(new ApiError('person_in_use', 409, null)),
    );
    renderList({ removePerson });

    clickRemove('Ben');
    confirmRemove();

    await waitFor(() => expect(within(rowFor('Ben')).getByText(IN_USE_MESSAGE)).toBeTruthy());
    expect(screen.getByText('Ben')).toBeTruthy();
    expect(screen.queryByText(REMOVED_MESSAGE)).toBeNull();
  });

  it('F3.AC9 any other failure shows the generic message on the row and keeps the row', async () => {
    const removePerson = jest.fn((_personId: string) =>
      Promise.reject(new ApiError('Something went wrong. Try again.', 500, null)),
    );
    renderList({ removePerson });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(within(rowFor('Ana')).getByText(FAILED_MESSAGE)).toBeTruthy());
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.queryByText(REMOVED_MESSAGE)).toBeNull();
  });

  it('F5.AC7 a successful removal calls onChanged once', async () => {
    const onChanged = jest.fn();
    renderList({ onChanged });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(screen.getByText(REMOVED_MESSAGE)).toBeTruthy());
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('F5.AC7 a failed removal does not call onChanged', async () => {
    const onChanged = jest.fn();
    const removePerson = jest.fn((_personId: string) =>
      Promise.reject(new ApiError('Something went wrong. Try again.', 500, null)),
    );
    renderList({ removePerson, onChanged });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(within(rowFor('Ana')).getByText(FAILED_MESSAGE)).toBeTruthy());
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('F3.AC8 an expired session shows no message and keeps the row', async () => {
    const removePerson = jest.fn((_personId: string) =>
      Promise.reject(new ApiError('', 401, null, true)),
    );
    renderList({ removePerson });

    clickRemove('Ana');
    confirmRemove();

    await waitFor(() => expect(removePerson).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.queryByText(FAILED_MESSAGE)).toBeNull();
    expect(screen.queryByText(REMOVED_MESSAGE)).toBeNull();
  });
});

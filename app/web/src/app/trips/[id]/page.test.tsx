import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  ApiError,
  GENERIC_ERROR_MESSAGE,
  apiClient,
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
    },
  };
});

const client = apiClient as unknown as {
  getTrip: jest.Mock;
  listPeople: jest.Mock;
  addPerson: jest.Mock;
  removePerson: jest.Mock;
};

const LISBON: Trip = { id: 'trip-1', name: 'Lisbon', createdAt: '2026-11-25T10:00:00.000Z' };

beforeEach(() => {
  jest.resetAllMocks();
  mockTripId = 'trip-1';
  client.listPeople.mockResolvedValue([]);
});

/** The name of each row in the people list, in the order shown. */
function listedNames(): (string | null | undefined)[] {
  return screen.getAllByRole('listitem').map((row) => row.querySelector('span')?.textContent);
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
});

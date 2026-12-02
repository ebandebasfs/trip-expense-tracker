import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError, type Person } from '../lib/api-client';
import { AddPersonForm, type AddPersonFormProps } from './add-person-form';

const PERSON: Person = { id: 'p1', name: 'Sam' };
const ADD_FAILED = 'Could not add this person. Try again.';
const NAME_TAKEN = 'Someone on this trip already has that name.';

function renderForm(overrides: Partial<AddPersonFormProps> = {}) {
  const addPerson = overrides.addPerson ?? jest.fn((_name: string) => Promise.resolve(PERSON));
  const onAdded = overrides.onAdded ?? jest.fn();
  render(<AddPersonForm addPerson={addPerson} onAdded={onAdded} />);
  return {
    addPerson,
    onAdded,
    input: screen.getByLabelText('Person name') as HTMLInputElement,
    submit: () => fireEvent.click(screen.getByRole('button', { name: 'Add person' })),
  };
}

describe('AddPersonForm', () => {
  it('F3.AC1 shows a labelled name field and an Add person button', () => {
    const { input } = renderForm();

    expect(input.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Add person' })).toBeTruthy();
  });

  it('F3.AC1 a valid name is sent, the field is cleared, "Person added." is announced and onAdded gets the person', async () => {
    const { addPerson, onAdded, input, submit } = renderForm();

    fireEvent.change(input, { target: { value: 'Sam' } });
    submit();

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(PERSON));
    expect(addPerson).toHaveBeenCalledWith('Sam');
    expect(input.value).toBe('');
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Person added.');
  });

  it('F3.AC1 an error thrown by onAdded after a saved add does not show the failure message', async () => {
    // A thrown onAdded rejects the submit handler's promise. Jest fails any test that leaves it
    // unhandled, so the test calls the handler itself and awaits that promise. The handler comes
    // from React's props on the rendered form, which is test-only plumbing.
    const onAdded = jest.fn((_person: Person) => {
      throw new Error('parent failed');
    });
    const { addPerson, input } = renderForm({ onAdded });

    fireEvent.change(input, { target: { value: 'Sam' } });
    const form = document.querySelector('form') as HTMLFormElement;
    const propsKey = Object.keys(form).find((key) => key.startsWith('__reactProps$')) as string;
    const props = (form as unknown as Record<string, { onSubmit: (event: unknown) => Promise<void> }>)[
      propsKey
    ];

    await act(async () => {
      await expect(props.onSubmit({ preventDefault: () => undefined })).rejects.toThrow(
        'parent failed',
      );
    });

    expect(onAdded).toHaveBeenCalledWith(PERSON);
    expect(addPerson).toHaveBeenCalledWith('Sam');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(ADD_FAILED)).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Person added.');
    expect(input.value).toBe('');
  });

  it('F3.AC1 the name is trimmed before it is sent', async () => {
    const { addPerson, input, submit } = renderForm();

    fireEvent.change(input, { target: { value: '  Sam  ' } });
    submit();

    await waitFor(() => expect(addPerson).toHaveBeenCalledWith('Sam'));
  });

  it('F3.AC1 a failed add shows the failure message and keeps the typed name', async () => {
    const addPerson = jest.fn((_name: string) =>
      Promise.reject(new ApiError('Something went wrong. Try again.', 500, null)),
    );
    const { onAdded, input, submit } = renderForm({ addPerson });

    fireEvent.change(input, { target: { value: 'Sam' } });
    submit();

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(ADD_FAILED));
    expect(input.value).toBe('Sam');
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('F3.AC1 a session-expired failure shows no message and keeps the typed name', async () => {
    const addPerson = jest.fn((_name: string) => Promise.reject(new ApiError('', 401, null, true)));
    const { input, submit } = renderForm({ addPerson });

    fireEvent.change(input, { target: { value: 'Sam' } });
    submit();

    await waitFor(() => expect(addPerson).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input.value).toBe('Sam');
  });

  it('F3.AC1 the button is disabled while the request is in flight and a second submit sends nothing', async () => {
    let resolveAdd: (person: Person) => void = () => undefined;
    const addPerson = jest.fn(
      (_name: string) => new Promise<Person>((resolve) => { resolveAdd = resolve; }),
    );
    const { onAdded, input, submit } = renderForm({ addPerson });

    fireEvent.change(input, { target: { value: 'Sam' } });
    submit();

    const button = screen.getByRole('button', { name: 'Add person' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    submit();
    expect(addPerson).toHaveBeenCalledTimes(1);

    resolveAdd(PERSON);
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(PERSON));
    expect((screen.getByRole('button', { name: 'Add person' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('F3.AC3 an empty name shows "Enter a name." under the field, linked by aria-describedby, and sends no request', () => {
    const { addPerson, input, submit } = renderForm();

    submit();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Enter a name.');
    expect(input.getAttribute('aria-describedby')).toBe(alert.id);
    expect(addPerson).not.toHaveBeenCalled();
  });

  it('F3.AC3 a name of only spaces is treated as empty and sends no request', () => {
    const { addPerson, input, submit } = renderForm();

    fireEvent.change(input, { target: { value: '     ' } });
    submit();

    expect(screen.getByRole('alert').textContent).toBe('Enter a name.');
    expect(addPerson).not.toHaveBeenCalled();
  });

  it('F3.AC4 a name of 101 characters shows "Names can be up to 100 characters." and sends no request', () => {
    const { addPerson, input, submit } = renderForm();

    fireEvent.change(input, { target: { value: 'a'.repeat(101) } });
    submit();

    expect(screen.getByRole('alert').textContent).toBe('Names can be up to 100 characters.');
    expect(addPerson).not.toHaveBeenCalled();
  });

  it('F3.AC4 a name of exactly 100 characters is sent and saved', async () => {
    const name = 'a'.repeat(100);
    const addPerson = jest.fn((_name: string) => Promise.resolve({ id: 'p2', name }));
    const { onAdded, input, submit } = renderForm({ addPerson });

    fireEvent.change(input, { target: { value: name } });
    submit();

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(addPerson).toHaveBeenCalledWith(name);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('F3.AC5 a name already on the trip shows "Someone on this trip already has that name." and keeps the typed name', async () => {
    const addPerson = jest.fn((_name: string) =>
      Promise.reject(new ApiError('name_taken', 409, null)),
    );
    const { onAdded, input, submit } = renderForm({ addPerson });

    fireEvent.change(input, { target: { value: ' SAM ' } });
    submit();

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(NAME_TAKEN));
    expect(addPerson).toHaveBeenCalledWith('SAM');
    expect(screen.getByRole('alert').id).toBe(input.getAttribute('aria-describedby'));
    expect(input.value).toBe(' SAM ');
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

import { ApiError, GENERIC_ERROR_MESSAGE, createApiClient } from './api-client';

/** A minimal stand-in for fetch's Response. Only the fields the client reads are set. */
function fakeResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) {
        throw new SyntaxError('Unexpected end of JSON input');
      }
      return body;
    },
  } as unknown as Response;
}

function setup(...responses: Array<Response | Error>) {
  const fetchImpl = jest.fn();
  for (const response of responses) {
    if (response instanceof Error) {
      fetchImpl.mockRejectedValueOnce(response);
    } else {
      fetchImpl.mockResolvedValueOnce(response);
    }
  }
  const redirectToLogin = jest.fn();
  const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, redirectToLogin });
  return { client, fetchImpl, redirectToLogin };
}

describe('api-client', () => {
  it('F1.AC7 login posts the credentials same-origin to /api/login and returns the user', async () => {
    const user = { id: 'u1', email: 'name@example.com' };
    const { client, fetchImpl } = setup(fakeResponse(200, user));

    await expect(client.login('name@example.com', 'a-valid-password')).resolves.toEqual(user);

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'name@example.com', password: 'a-valid-password' }),
      }),
    );
  });

  it('F1.AC7 register posts to /api/register same-origin', async () => {
    const user = { id: 'u1', email: 'name@example.com' };
    const { client, fetchImpl } = setup(fakeResponse(201, user));

    await expect(client.register('name@example.com', 'a-valid-password')).resolves.toEqual(user);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/register');
    expect(fetchImpl.mock.calls[0][1]).toEqual(expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('F1.AC10 me gets /api/me same-origin and returns the user', async () => {
    const user = { id: 'u1', email: 'name@example.com' };
    const { client, fetchImpl } = setup(fakeResponse(200, user));

    await expect(client.me()).resolves.toEqual(user);

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', body: undefined }),
    );
  });

  it('F1.AC10 me with no session sends the visitor to Log in with no message', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(401));

    await expect(client.me()).rejects.toMatchObject({ status: 401, sessionExpired: true, message: '' });
    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it('F1.AC7 logout and account deletion accept a 204 with no body', async () => {
    const { client, fetchImpl } = setup(fakeResponse(204), fakeResponse(204));

    await expect(client.logout()).resolves.toBeUndefined();
    await expect(client.deleteAccount('a-valid-password')).resolves.toBeUndefined();
    expect(fetchImpl.mock.calls[1][0]).toBe('/api/account');
    expect(fetchImpl.mock.calls[1][1]).toEqual(expect.objectContaining({ method: 'DELETE' }));
  });

  it('F1.AC10 a 401 from a trip request with no session sends the visitor to Log in with no message', async () => {
    const { client, redirectToLogin } = setup(
      fakeResponse(401, { message: 'Unauthorized', error: 'Unauthorized', statusCode: 401 }),
    );

    const failure = await client.request('GET', '/trips').catch((error: unknown) => error);

    expect(redirectToLogin).toHaveBeenCalledTimes(1);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 401, sessionExpired: true, message: '' });
  });

  it('F1.R10 and F1.AC10 a rejected trip request returns no trip data', async () => {
    const tripData = { id: 'trip-1', name: 'Lisbon' };
    const { client } = setup(fakeResponse(401, { message: 'Unauthorized', statusCode: 401 }));

    const result = await client.request('GET', '/trips/trip-1').then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );

    expect(result).not.toHaveProperty('value');
    expect(result).toHaveProperty('error');
    expect(JSON.stringify(result)).not.toContain(tripData.name);
  });

  it('F1.AC10 a 401 with the API error shape (wrong login) shows its message and does not redirect', async () => {
    const { client, redirectToLogin } = setup(
      fakeResponse(401, { error: 'Email or password is incorrect.', field: null }),
    );

    await expect(client.login('name@example.com', 'wrong-password')).rejects.toMatchObject({
      status: 401,
      message: 'Email or password is incorrect.',
      field: null,
      sessionExpired: false,
    });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F1.AC4 a 400 email error from the server wins and names the email field', async () => {
    const { client } = setup(
      fakeResponse(400, { error: 'This email is already registered.', field: 'email' }),
    );

    await expect(client.register('name@example.com', 'a-valid-password')).rejects.toMatchObject({
      status: 400,
      message: 'This email is already registered.',
      field: 'email',
    });
  });

  it('F1.AC5 a 400 password error from the server wins and names the password field', async () => {
    const { client } = setup(
      fakeResponse(400, { error: 'Password must be at least 8 characters.', field: 'password' }),
    );

    await expect(client.register('name@example.com', 'short')).rejects.toMatchObject({
      status: 400,
      message: 'Password must be at least 8 characters.',
      field: 'password',
    });
  });

  it('F2.AC1 createTrip posts the name same-origin to /api/trips and returns the new trip', async () => {
    const trip = { id: 'trip-1', name: 'Lisbon', createdAt: '2026-11-25T10:00:00.000Z' };
    const { client, fetchImpl } = setup(fakeResponse(201, { trip }));

    const created = await client.createTrip('Lisbon');
    expect(created).toEqual(trip);
    expect(created).not.toHaveProperty('trip');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Lisbon' }),
      }),
    );
  });

  it('F2.AC3 a 400 name_required error reaches the form with the name field', async () => {
    const { client } = setup(fakeResponse(400, { error: 'name_required', field: 'name' }));

    await expect(client.createTrip('   ')).rejects.toMatchObject({
      status: 400,
      message: 'name_required',
      field: 'name',
    });
  });

  it('F2.AC4 a 400 name_too_long error reaches the form with the name field', async () => {
    const { client } = setup(fakeResponse(400, { error: 'name_too_long', field: 'name' }));

    await expect(client.createTrip('a'.repeat(101))).rejects.toMatchObject({
      status: 400,
      message: 'name_too_long',
      field: 'name',
    });
  });

  it('F2.AC6 listTrips gets /api/trips same-origin and returns the list', async () => {
    const trips = [{ id: 'trip-2', name: 'Porto', createdAt: '2026-11-25T11:00:00.000Z' }];
    const { client, fetchImpl } = setup(fakeResponse(200, { trips }));

    const listed = await client.listTrips();
    expect(listed).toEqual(trips);
    expect(listed).not.toHaveProperty('trips');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', body: undefined }),
    );
  });

  it('F2.AC6 listTrips with no session sends the visitor to Log in with no message', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(401, { message: 'Unauthorized', statusCode: 401 }));

    await expect(client.listTrips()).rejects.toMatchObject({
      status: 401,
      sessionExpired: true,
      message: '',
    });
    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it('F2.AC9 deleteTrip sends DELETE to /api/trips/:id same-origin and accepts a 204', async () => {
    const { client, fetchImpl } = setup(fakeResponse(204));

    await expect(client.deleteTrip('trip-1')).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1',
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    );
  });

  it('F2.AC9 a failed deleteTrip rejects with the server error code', async () => {
    const { client } = setup(fakeResponse(404, { error: 'not_found', field: null }));

    await expect(client.deleteTrip('trip-1')).rejects.toMatchObject({
      status: 404,
      message: 'not_found',
      field: null,
    });
  });

  it('F2.AC11 getTrip gets /api/trips/:id same-origin and returns the trip', async () => {
    const trip = { id: 'trip-1', name: 'Lisbon', createdAt: '2026-11-25T10:00:00.000Z' };
    const { client, fetchImpl } = setup(fakeResponse(200, { trip }));

    const fetched = await client.getTrip('trip-1');
    expect(fetched).toEqual(trip);
    expect(fetched).not.toHaveProperty('trip');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
    );
  });

  it('F2.AC11 getTrip for another user\'s trip rejects with not_found and no trip data', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(404, { error: 'not_found', field: null }));

    const failure = await client.getTrip('trip-of-user-a').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 404, message: 'not_found', field: null, sessionExpired: false });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F2.AC11 deleteTrip for another user\'s trip rejects with not_found', async () => {
    const { client } = setup(fakeResponse(404, { error: 'not_found', field: null }));

    await expect(client.deleteTrip('trip-of-user-a')).rejects.toMatchObject({
      status: 404,
      message: 'not_found',
    });
  });

  it('F1.AC7 a 500 with a non-JSON body shows the generic message with no detail', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(500));

    await expect(client.logout()).rejects.toMatchObject({
      status: 500,
      message: GENERIC_ERROR_MESSAGE,
      field: null,
    });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F1.AC7 a network failure shows the generic message', async () => {
    const { client } = setup(new TypeError('Failed to fetch'));

    await expect(client.login('name@example.com', 'a-valid-password')).rejects.toMatchObject({
      status: 0,
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it('F3.AC11 listPeople gets /api/trips/:id/people same-origin and returns the people in server order', async () => {
    const people = [
      { id: 'p1', name: 'Sam' },
      { id: 'p2', name: 'Ana' },
    ];
    const { client, fetchImpl } = setup(fakeResponse(200, { people }));

    const listed = await client.listPeople('trip-1');
    expect(listed).toEqual(people);
    expect(listed).not.toHaveProperty('people');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/people',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', body: undefined }),
    );
  });

  it('F3.AC1 addPerson posts the name same-origin to /api/trips/:id/people and returns the new person', async () => {
    const person = { id: 'p1', name: 'Sam' };
    const { client, fetchImpl } = setup(fakeResponse(201, { person }));

    const added = await client.addPerson('trip-1', 'Sam');
    expect(added).toEqual(person);
    expect(added).not.toHaveProperty('person');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/people',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Sam' }),
      }),
    );
  });

  it('F3.AC3 a 400 name_required from addPerson rejects with the server code', async () => {
    const { client } = setup(fakeResponse(400, { error: 'name_required' }));

    await expect(client.addPerson('trip-1', '   ')).rejects.toMatchObject({
      status: 400,
      message: 'name_required',
      field: null,
    });
  });

  it('F3.AC4 a 400 name_too_long from addPerson rejects with the server code', async () => {
    const { client } = setup(fakeResponse(400, { error: 'name_too_long' }));

    await expect(client.addPerson('trip-1', 'a'.repeat(101))).rejects.toMatchObject({
      status: 400,
      message: 'name_too_long',
    });
  });

  it('F3.AC5 a 409 name_taken from addPerson rejects with the server code', async () => {
    const { client } = setup(fakeResponse(409, { error: 'name_taken' }));

    await expect(client.addPerson('trip-1', 'sam')).rejects.toMatchObject({
      status: 409,
      message: 'name_taken',
    });
  });

  it('F3.AC8 removePerson sends DELETE to /api/trips/:id/people/:personId same-origin and accepts a 204', async () => {
    const { client, fetchImpl } = setup(fakeResponse(204));

    await expect(client.removePerson('trip-1', 'p1')).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/people/p1',
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    );
  });

  it('F3.AC9 a 409 person_in_use from removePerson rejects with the server code', async () => {
    const { client } = setup(fakeResponse(409, { error: 'person_in_use' }));

    await expect(client.removePerson('trip-1', 'p1')).rejects.toMatchObject({
      status: 409,
      message: 'person_in_use',
    });
  });

  it('F3.AC14 a 404 not_found from a people request rejects with the server code and no data', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(404, { error: 'not_found' }));

    await expect(client.listPeople('trip-of-user-a')).rejects.toMatchObject({
      status: 404,
      message: 'not_found',
    });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F3.AC16 a 401 from a people request with no session sends the visitor to Log in with no message', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(401, { message: 'Unauthorized', statusCode: 401 }));

    await expect(client.addPerson('trip-1', 'Sam')).rejects.toMatchObject({
      status: 401,
      sessionExpired: true,
      message: '',
    });
    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it('F3.AC4 a framework error message that is not a code is not shown; the generic message is used', async () => {
    const { client } = setup(fakeResponse(400, { message: 'Bad Request', error: 'Bad Request', statusCode: 400 }));

    await expect(client.addPerson('trip-1', 'Sam')).rejects.toMatchObject({
      status: 400,
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it('F4.AC16 listExpenses gets /api/trips/:id/expenses same-origin and returns the expenses with integer cents', async () => {
    const expenses = [
      {
        id: 'e2',
        description: 'Taxi',
        amount_cents: 9000,
        payer: { id: 'p1', name: 'Sam' },
        shares: [
          { person_id: 'p2', name: 'Alex', share_cents: 4500 },
          { person_id: 'p3', name: 'Jo', share_cents: 4500 },
        ],
      },
      {
        id: 'e1',
        description: 'Lunch',
        amount_cents: 1000,
        payer: { id: 'p2', name: 'Alex' },
        shares: [{ person_id: 'p2', name: 'Alex', share_cents: 1000 }],
      },
    ];
    const { client, fetchImpl } = setup(fakeResponse(200, { expenses }));

    const listed = await client.listExpenses('trip-1');
    expect(listed).toEqual(expenses);
    expect(listed).not.toHaveProperty('expenses');
    for (const expense of listed) {
      expect(Number.isInteger(expense.amount_cents)).toBe(true);
      for (const share of expense.shares) {
        expect(Number.isInteger(share.share_cents)).toBe(true);
      }
    }

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/expenses',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', body: undefined }),
    );
  });

  it('F4.AC13 a 401 from listExpenses with no session sends the visitor to Log in with no message', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(401, { message: 'Unauthorized', statusCode: 401 }));

    await expect(client.listExpenses('trip-1')).rejects.toMatchObject({
      status: 401,
      sessionExpired: true,
      message: '',
    });
    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it('F4.AC1 addExpense posts the description, amount text, payer and participants same-origin and returns the expense', async () => {
    const expense = {
      id: 'e1',
      description: 'Lunch',
      amount_cents: 1250,
      payer: { id: 'p1', name: 'Sam' },
      shares: [{ person_id: 'p1', name: 'Sam', share_cents: 1250 }],
    };
    const { client, fetchImpl } = setup(fakeResponse(201, { expense }));

    const added = await client.addExpense('trip-1', {
      description: 'Lunch',
      amount: '12.50',
      payer_id: 'p1',
      participant_ids: ['p1'],
    });
    expect(added).toEqual(expense);
    expect(added).not.toHaveProperty('expense');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/expenses',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: 'Lunch',
          amount: '12.50',
          payer_id: 'p1',
          participant_ids: ['p1'],
        }),
      }),
    );
  });

  it('F4.AC2 a 400 description_required from addExpense rejects with the server code', async () => {
    const { client } = setup(fakeResponse(400, { error: 'description_required' }));

    await expect(
      client.addExpense('trip-1', { description: '  ', amount: '1', payer_id: 'p1', participant_ids: ['p1'] }),
    ).rejects.toMatchObject({ status: 400, message: 'description_required', field: null });
  });

  it('F4.AC3 a 400 amount_too_many_decimals from addExpense rejects with the server code', async () => {
    const { client } = setup(fakeResponse(400, { error: 'amount_too_many_decimals' }));

    await expect(
      client.addExpense('trip-1', { description: 'Lunch', amount: '12.345', payer_id: 'p1', participant_ids: ['p1'] }),
    ).rejects.toMatchObject({ status: 400, message: 'amount_too_many_decimals' });
  });

  it('F4.AC10 deleteExpense sends DELETE to /api/trips/:id/expenses/:expenseId same-origin and accepts a 204', async () => {
    const { client, fetchImpl } = setup(fakeResponse(204));

    await expect(client.deleteExpense('trip-1', 'e1')).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/expenses/e1',
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    );
  });

  it('F4.AC11 a 404 not_found from deleteExpense rejects with the server code', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(404, { error: 'not_found' }));

    await expect(client.deleteExpense('trip-1', 'e9')).rejects.toMatchObject({
      status: 404,
      message: 'not_found',
    });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F5.AC8 listBalances gets /api/trips/:id/balances same-origin and returns the balances in server order', async () => {
    const balances = [
      { person_id: 'p1', name: 'Sam', balance_cents: 5000 },
      { person_id: 'p2', name: 'Alex', balance_cents: -1000 },
    ];
    const { client, fetchImpl } = setup(fakeResponse(200, { balances }));

    const listed = await client.listBalances('trip-1');
    expect(listed).toEqual(balances);
    expect(listed).not.toHaveProperty('balances');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/balances',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', body: undefined }),
    );
  });

  it('F5.AC8 a failed listBalances rejects with the server error code and returns no balances', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(404, { error: 'not_found' }));

    const failure = await client.listBalances('trip-of-user-a').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 404, message: 'not_found', field: null });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F6.AC5 getSettleUp gets /api/trips/:id/settle-up same-origin and returns suggestions and payments', async () => {
    const settleUp = {
      suggestions: [{ payer: { id: 'p2', name: 'Alex' }, payee: { id: 'p1', name: 'Sam' }, amount_cents: 1000 }],
      payments: [{ id: 'pay1', payer: { id: 'p3', name: 'Jo' }, payee: { id: 'p1', name: 'Sam' }, amount_cents: 500 }],
    };
    const { client, fetchImpl } = setup(fakeResponse(200, settleUp));

    await expect(client.getSettleUp('trip-1')).resolves.toEqual(settleUp);

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/settle-up',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', body: undefined }),
    );
  });

  it('F6.AC5 recordPayment posts the payer, payee and cents same-origin and returns the payment', async () => {
    const payment = { id: 'pay1', payer: { id: 'p2', name: 'Alex' }, payee: { id: 'p1', name: 'Sam' }, amount_cents: 1000 };
    const { client, fetchImpl } = setup(fakeResponse(201, { payment }));

    const recorded = await client.recordPayment('trip-1', { payer_id: 'p2', payee_id: 'p1', amount_cents: 1000 });
    expect(recorded).toEqual(payment);
    expect(recorded).not.toHaveProperty('payment');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/payments',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payer_id: 'p2', payee_id: 'p1', amount_cents: 1000 }),
      }),
    );
  });

  it('F6.AC6 a 409 stale_suggestion from recordPayment rejects with the server code and records nothing', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(409, { error: 'stale_suggestion' }));

    await expect(
      client.recordPayment('trip-1', { payer_id: 'p2', payee_id: 'p1', amount_cents: 1000 }),
    ).rejects.toMatchObject({ status: 409, message: 'stale_suggestion', field: null });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it('F6.AC10 deletePayment sends DELETE to /api/trips/:id/payments/:paymentId same-origin and accepts a 204', async () => {
    const { client, fetchImpl } = setup(fakeResponse(204));

    await expect(client.deletePayment('trip-1', 'pay1')).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/trips/trip-1/payments/pay1',
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    );
  });

  it('F6.AC10 a 404 payment_not_found from deletePayment rejects with the server code', async () => {
    const { client, redirectToLogin } = setup(fakeResponse(404, { error: 'payment_not_found' }));

    await expect(client.deletePayment('trip-1', 'pay9')).rejects.toMatchObject({
      status: 404,
      message: 'payment_not_found',
    });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });
});

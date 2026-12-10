// Browser client for the API (F1 spec, API). Calls go to /api/*, which Next rewrites to the API,
// so the session cookie stays same-origin. Errors use the API shape { error, field }.

import { LOGIN_PATH } from './route-rules';
import type { ValidationField } from './validation';

export const API_PREFIX = '/api';

/** Shown for network errors and unexpected responses. It never carries details. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Try again.';

export interface AuthUser {
  id: string;
  email: string;
}

/** A trip as the list and trip page see it (F2.R6, F2.R9). */
export interface Trip {
  id: string;
  name: string;
  createdAt: string;
}

/** A person on a trip (F3.R1). */
export interface Person {
  id: string;
  name: string;
}

/** One participant's share of an expense. Amounts are whole cents (F4.AC16). */
export interface ExpenseShare {
  person_id: string;
  name: string;
  share_cents: number;
}

/** An expense as the list and add responses send it (F4.R7). Amounts are whole cents (F4.AC16). */
export interface Expense {
  id: string;
  description: string;
  amount_cents: number;
  payer: { id: string; name: string };
  shares: ExpenseShare[];
}

/** One person's balance on a trip, in the order people were added (F5.R7). Positive means owed (F5.R1). */
export interface Balance {
  person_id: string;
  name: string;
  balance_cents: number;
}

/** A suggested payment from the settle-up read, in calculated order (F6.R2). Amounts are whole cents (F6.R4). */
export interface SuggestedPayment {
  payer: Person;
  payee: Person;
  amount_cents: number;
}

/** A recorded payment, newest added first (F6.R9). Amounts are whole cents (F6.R4). */
export interface Payment {
  id: string;
  payer: Person;
  payee: Person;
  amount_cents: number;
}

/** The settle-up read: suggestions and recorded payments (F6.R2, F6.R9). */
export interface SettleUp {
  suggestions: SuggestedPayment[];
  payments: Payment[];
}

/** Body of a record-payment request. Amounts are whole cents (F6.R4). */
export interface NewPayment {
  payer_id: string;
  payee_id: string;
  amount_cents: number;
}

/** Body of an add request. The amount is text so the server can check its exact form (F4.R3). */
export interface NewExpense {
  description: string;
  amount: string;
  payer_id: string;
  participant_ids: string[];
}

/** A failed call. `sessionExpired` means the visitor was sent to Log in with no message. */
export class ApiError extends Error {
  readonly status: number;
  readonly field: ValidationField;
  readonly sessionExpired: boolean;

  constructor(message: string, status: number, field: ValidationField, sessionExpired = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
    this.sessionExpired = sessionExpired;
  }
}

export interface ApiClientOptions {
  /** Defaults to the global fetch. Tests pass a fake. */
  fetchImpl?: typeof fetch;
  /** Defaults to a full page load of /login. */
  redirectToLogin?: () => void;
}

export type HttpMethod = 'GET' | 'POST' | 'DELETE';

/** Body of an error from the API. A bare 401 from the session guard has no `field`. */
interface AuthFailureBody {
  error: string;
  field: ValidationField;
}

function browserRedirectToLogin(): void {
  window.location.assign(LOGIN_PATH);
}

/**
 * Body of an error with only a code, such as the people endpoints send: { "error": "name_taken" }.
 * Codes are lowercase words joined by underscores, so a framework message like "Bad Request" is not shown.
 */
function isErrorCodeBody(value: unknown): value is { error: string } {
  if (typeof value !== 'object' || value === null || !('error' in value)) {
    return false;
  }
  const { error } = value as { error?: unknown };
  return typeof error === 'string' && /^[a-z_]+$/.test(error);
}

function isAuthFailureBody(value: unknown): value is AuthFailureBody {
  if (typeof value !== 'object' || value === null || !('field' in value)) {
    return false;
  }
  const { error, field } = value as { error?: unknown; field?: unknown };
  return (
    typeof error === 'string' &&
    (field === null || field === 'email' || field === 'password' || field === 'name')
  );
}

async function readJsonOrNull(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    // Not JSON. The caller falls back to the generic message.
    return null;
  }
}

export function createApiClient(options: ApiClientOptions = {}) {
  const redirectToLogin = options.redirectToLogin ?? browserRedirectToLogin;

  /**
   * Sends one request and returns the response when it succeeds.
   * - A 401 with the API error shape (wrong credentials) shows its message.
   * - Any other 401 (no valid session) redirects to Log in with no message.
   * - Anything else becomes an ApiError with the API message, or the generic one.
   */
  async function send(method: HttpMethod, path: string, body?: unknown): Promise<Response> {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    let response: Response;
    try {
      response = await fetchImpl(`${API_PREFIX}${path}`, {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(GENERIC_ERROR_MESSAGE, 0, null);
    }

    if (response.ok) {
      return response;
    }

    const errorBody = await readJsonOrNull(response);
    if (isAuthFailureBody(errorBody)) {
      throw new ApiError(errorBody.error, response.status, errorBody.field);
    }
    if (response.status === 401) {
      redirectToLogin();
      throw new ApiError('', 401, null, true);
    }
    if (isErrorCodeBody(errorBody)) {
      throw new ApiError(errorBody.error, response.status, null);
    }
    throw new ApiError(GENERIC_ERROR_MESSAGE, response.status, null);
  }

  /** Reads a JSON success body. A body that does not parse is an unexpected response. */
  async function readSuccessJson<T>(response: Response): Promise<T> {
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError(GENERIC_ERROR_MESSAGE, response.status, null);
    }
  }

  return {
    /** For trip endpoints (F2 onward). Returns the parsed body, or undefined for 204. */
    async request<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
      const response = await send(method, path, body);
      if (response.status === 204) {
        return undefined as T;
      }
      return readSuccessJson<T>(response);
    },

    /** Creates the account and starts a session (F1.R1, R6). */
    async register(email: string, password: string): Promise<AuthUser> {
      return readSuccessJson<AuthUser>(await send('POST', '/register', { email, password }));
    },

    /** Checks the credentials and starts a session (F1.R7, R8). */
    async login(email: string, password: string): Promise<AuthUser> {
      return readSuccessJson<AuthUser>(await send('POST', '/login', { email, password }));
    },

    /** Returns the logged-in user. A 401 with no session sends the visitor to Log in (F1.AC10). */
    async me(): Promise<AuthUser> {
      return readSuccessJson<AuthUser>(await send('GET', '/me'));
    },

    /** Ends the session (F1.R9). */
    async logout(): Promise<void> {
      await send('POST', '/logout');
    },

    /** Deletes the account after the password check (F1.R11). */
    async deleteAccount(password: string): Promise<void> {
      await send('DELETE', '/account', { password });
    },

    /** Lists the visitor's trips, newest first (F2.AC6). A 401 with no session redirects to Log in. */
    async listTrips(): Promise<Trip[]> {
      const body = await readSuccessJson<{ trips: Trip[] }>(await send('GET', '/trips'));
      return body.trips;
    },

    /** Creates a trip for the logged-in user (F2.AC1). A bad name rejects with field "name". */
    async createTrip(name: string): Promise<Trip> {
      const body = await readSuccessJson<{ trip: Trip }>(await send('POST', '/trips', { name }));
      return body.trip;
    },

    /** Gets one of the visitor's trips. Another user's trip is 404 not_found (F2.AC11). */
    async getTrip(id: string): Promise<Trip> {
      const body = await readSuccessJson<{ trip: Trip }>(
        await send('GET', `/trips/${encodeURIComponent(id)}`),
      );
      return body.trip;
    },

    /** Deletes one of the visitor's trips (F2.AC9). Another user's trip is 404 not_found (F2.AC11). */
    async deleteTrip(id: string): Promise<void> {
      await send('DELETE', `/trips/${encodeURIComponent(id)}`);
    },

    /** Lists a trip's people, oldest added first (F3.R1). A failure rejects with the server code. */
    async listPeople(tripId: string): Promise<Person[]> {
      const body = await readSuccessJson<{ people: Person[] }>(
        await send('GET', `/trips/${encodeURIComponent(tripId)}/people`),
      );
      return body.people;
    },

    /** Adds a person to a trip. Errors reject with the server code, e.g. name_required or name_taken. */
    async addPerson(tripId: string, name: string): Promise<Person> {
      const body = await readSuccessJson<{ person: Person }>(
        await send('POST', `/trips/${encodeURIComponent(tripId)}/people`, { name }),
      );
      return body.person;
    },

    /** Removes a person from a trip. A person in use rejects with person_in_use. */
    async removePerson(tripId: string, personId: string): Promise<void> {
      await send(
        'DELETE',
        `/trips/${encodeURIComponent(tripId)}/people/${encodeURIComponent(personId)}`,
      );
    },

    /** Lists a trip's expenses, newest added first (F4.R7). A 401 with no session redirects to Log in (F4.AC13). */
    async listExpenses(tripId: string): Promise<Expense[]> {
      const body = await readSuccessJson<{ expenses: Expense[] }>(
        await send('GET', `/trips/${encodeURIComponent(tripId)}/expenses`),
      );
      return body.expenses;
    },

    /** Adds an expense to a trip (F4.AC1). Errors reject with the server code, e.g. amount_invalid. */
    async addExpense(tripId: string, expense: NewExpense): Promise<Expense> {
      const body = await readSuccessJson<{ expense: Expense }>(
        await send('POST', `/trips/${encodeURIComponent(tripId)}/expenses`, expense),
      );
      return body.expense;
    },

    /** Deletes an expense after the user confirmed (F4.R8). An expense not on the trip rejects with not_found. */
    async deleteExpense(tripId: string, expenseId: string): Promise<void> {
      await send(
        'DELETE',
        `/trips/${encodeURIComponent(tripId)}/expenses/${encodeURIComponent(expenseId)}`,
      );
    },

    /** Lists a trip's balances in the order people were added (F5.R7). A failure rejects with the server code, e.g. not_found. */
    async listBalances(tripId: string): Promise<Balance[]> {
      const body = await readSuccessJson<{ balances: Balance[] }>(
        await send('GET', `/trips/${encodeURIComponent(tripId)}/balances`),
      );
      return body.balances;
    },

    /** Reads a trip's settle-up suggestions and recorded payments (F6.R2, F6.R9). A failure rejects with the server code, e.g. not_found. */
    async getSettleUp(tripId: string): Promise<SettleUp> {
      return readSuccessJson<SettleUp>(
        await send('GET', `/trips/${encodeURIComponent(tripId)}/settle-up`),
      );
    },

    /** Records a payment for a suggestion (F6.AC5). A suggestion that no longer matches rejects with stale_suggestion (F6.AC6). */
    async recordPayment(tripId: string, payment: NewPayment): Promise<Payment> {
      const body = await readSuccessJson<{ payment: Payment }>(
        await send('POST', `/trips/${encodeURIComponent(tripId)}/payments`, payment),
      );
      return body.payment;
    },

    /** Deletes a recorded payment after the user confirmed (F6.R14). A payment not on the trip rejects with payment_not_found (F6.AC10). */
    async deletePayment(tripId: string, paymentId: string): Promise<void> {
      await send(
        'DELETE',
        `/trips/${encodeURIComponent(tripId)}/payments/${encodeURIComponent(paymentId)}`,
      );
    },
  };
}

export const apiClient = createApiClient();

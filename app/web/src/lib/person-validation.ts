// Client-side checks for fast feedback (F3 spec, person names). They mirror the API rules for
// person names. The server result always wins.

import type { ValidationError } from './validation';

export const PERSON_NAME_EMPTY_MESSAGE = 'Enter a name.';
export const PERSON_NAME_TOO_LONG_MESSAGE = 'Names can be up to 100 characters.';

export const PERSON_NAME_MAX_LENGTH = 100;

/** Trims leading and trailing spaces, as the API does before it checks or saves the name (F3.R2). */
export function normalizePersonName(name: string): string {
  return name.trim();
}

/**
 * First problem with a person name (F3.R3), or null. The name is trimmed first.
 * Length counts Unicode code points, not UTF-16 units.
 */
export function validatePersonName(name: string): ValidationError | null {
  const normalized = normalizePersonName(name);
  if (normalized.length === 0) {
    return { field: 'name', message: PERSON_NAME_EMPTY_MESSAGE };
  }
  if ([...normalized].length > PERSON_NAME_MAX_LENGTH) {
    return { field: 'name', message: PERSON_NAME_TOO_LONG_MESSAGE };
  }
  return null;
}

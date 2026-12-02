export const PERSON_NAME_MAX_LENGTH = 100;

export type PersonNameError = 'name_required' | 'name_too_long';

/** Trims leading and trailing spaces before a person name is checked or saved (F3.R2). */
export function normalizePersonName(name: string): string {
  return name.trim();
}

/**
 * Checks a person name (F3.R3). Callers pass the raw name.
 * The name is trimmed first. Length counts Unicode code points.
 * Returns the error code, or null when the name is accepted.
 */
export function checkPersonName(name: string): PersonNameError | null {
  const trimmed = normalizePersonName(name);
  if (trimmed.length === 0) {
    return 'name_required';
  }
  if ([...trimmed].length > PERSON_NAME_MAX_LENGTH) {
    return 'name_too_long';
  }
  return null;
}

/**
 * Returns the key used for the duplicate check and the unique column (F3.R4).
 * The trimmed name in lower case. The stored name keeps its typed case.
 */
export function personNameKey(name: string): string {
  return normalizePersonName(name).toLowerCase();
}

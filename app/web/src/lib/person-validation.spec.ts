import {
  PERSON_NAME_EMPTY_MESSAGE,
  PERSON_NAME_TOO_LONG_MESSAGE,
  normalizePersonName,
  validatePersonName,
} from './person-validation';

describe('person-validation', () => {
  it('F3.R3 a name of "Ana" passes the client check', () => {
    expect(validatePersonName('Ana')).toBeNull();
  });

  it('F3.R2 trims leading and trailing spaces before the name is checked and saved', () => {
    expect(normalizePersonName('  Ana  ')).toBe('Ana');
    expect(validatePersonName('  Ana  ')).toBeNull();
  });

  it('F3.AC3 an empty name shows "Enter a name." on the name field', () => {
    expect(validatePersonName('')).toEqual({ field: 'name', message: 'Enter a name.' });
    expect(PERSON_NAME_EMPTY_MESSAGE).toBe('Enter a name.');
  });

  it('F3.AC3 a name of only spaces shows "Enter a name."', () => {
    expect(validatePersonName('   ')).toEqual({ field: 'name', message: 'Enter a name.' });
  });

  it('F3.AC4 a name of 101 characters shows the limit message', () => {
    expect(validatePersonName('a'.repeat(101))).toEqual({
      field: 'name',
      message: 'Names can be up to 100 characters.',
    });
    expect(PERSON_NAME_TOO_LONG_MESSAGE).toBe('Names can be up to 100 characters.');
  });

  it('F3.AC4 a name of exactly 100 characters passes', () => {
    expect(validatePersonName('a'.repeat(100))).toBeNull();
  });

  it('F3.R3 counts characters, not UTF-16 units, so 100 emoji pass and 101 fail', () => {
    expect(validatePersonName('😀'.repeat(100))).toBeNull();
    expect(validatePersonName('😀'.repeat(101))).toEqual({
      field: 'name',
      message: 'Names can be up to 100 characters.',
    });
  });

  it('F3.R3 the length is checked after trimming, so padding does not count', () => {
    expect(validatePersonName(`  ${'a'.repeat(100)}  `)).toBeNull();
  });
});

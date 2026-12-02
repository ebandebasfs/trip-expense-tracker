import {
  AMOUNT_INVALID_MESSAGE,
  AMOUNT_NOT_POSITIVE_MESSAGE,
  AMOUNT_REQUIRED_MESSAGE,
  AMOUNT_TOO_LARGE_MESSAGE,
  AMOUNT_TOO_MANY_DECIMALS_MESSAGE,
  DESCRIPTION_REQUIRED_MESSAGE,
  DESCRIPTION_TOO_LONG_MESSAGE,
  normalizeExpenseDescription,
  parseExpenseAmount,
  validateExpenseAmount,
  validateExpenseDescription,
} from './expense-validation';

describe('expense-validation', () => {
  describe('description', () => {
    it('F4.AC2 trims leading and trailing spaces before the description is checked and saved', () => {
      expect(normalizeExpenseDescription('  Lunch  ')).toBe('Lunch');
      expect(validateExpenseDescription('  Lunch  ')).toBeNull();
    });

    it('F4.AC2 an empty description shows "Enter a description."', () => {
      expect(validateExpenseDescription('')).toEqual({
        field: 'description',
        code: 'description_required',
        message: 'Enter a description.',
      });
      expect(DESCRIPTION_REQUIRED_MESSAGE).toBe('Enter a description.');
    });

    it('F4.AC2 a description of only spaces shows "Enter a description."', () => {
      expect(validateExpenseDescription('   ')).toEqual({
        field: 'description',
        code: 'description_required',
        message: 'Enter a description.',
      });
    });

    it('F4.AC2 a description of 101 characters shows the limit message', () => {
      expect(validateExpenseDescription('a'.repeat(101))).toEqual({
        field: 'description',
        code: 'description_too_long',
        message: 'Descriptions can be up to 100 characters.',
      });
      expect(DESCRIPTION_TOO_LONG_MESSAGE).toBe('Descriptions can be up to 100 characters.');
    });

    it('F4.AC2 a description of exactly 100 characters passes', () => {
      expect(validateExpenseDescription('a'.repeat(100))).toBeNull();
    });

    it('F4.AC2 counts characters, not UTF-16 units, so 100 emoji pass and 101 fail', () => {
      expect(validateExpenseDescription('😀'.repeat(100))).toBeNull();
      expect(validateExpenseDescription('😀'.repeat(101))).toMatchObject({
        code: 'description_too_long',
      });
    });

    it('F4.AC2 the length is checked after trimming, so padding does not count', () => {
      expect(validateExpenseDescription(`  ${'a'.repeat(100)}  `)).toBeNull();
    });
  });

  describe('amount', () => {
    it.each([
      ['12.50', 1250],
      ['12', 1200],
      ['12.5', 1250],
      ['.5', 50],
      ['12.', 1200],
      ['0.01', 1],
      ['1000000.00', 100000000],
    ])('F4.AC3 the amount "%s" is accepted as %i cents', (amount, cents) => {
      expect(parseExpenseAmount(amount)).toEqual({ cents, error: null });
      expect(validateExpenseAmount(amount)).toBeNull();
    });

    it('F4.AC16 a valid amount is stored as an integer number of cents', () => {
      const result = parseExpenseAmount('12.34');
      expect(result.error).toBeNull();
      expect(Number.isInteger(result.cents)).toBe(true);
      expect(result.cents).toBe(1234);
    });

    it('F4.AC3 an empty amount shows "Enter an amount."', () => {
      expect(validateExpenseAmount('')).toEqual({
        field: 'amount',
        code: 'amount_required',
        message: 'Enter an amount.',
      });
      expect(AMOUNT_REQUIRED_MESSAGE).toBe('Enter an amount.');
    });

    it.each(['abc', '1,000.00', '12.5.3', '.', '-', '12 ', '1e3'])(
      'F4.AC3 the amount "%s" is not a number and shows "Enter an amount like 12.50."',
      (amount) => {
        expect(validateExpenseAmount(amount)).toEqual({
          field: 'amount',
          code: 'amount_invalid',
          message: 'Enter an amount like 12.50.',
        });
        expect(AMOUNT_INVALID_MESSAGE).toBe('Enter an amount like 12.50.');
      },
    );

    it.each(['0', '0.00', '-1', '-0.50'])(
      'F4.AC3 the amount "%s" is zero or negative and shows "The amount must be more than zero."',
      (amount) => {
        expect(validateExpenseAmount(amount)).toEqual({
          field: 'amount',
          code: 'amount_not_positive',
          message: 'The amount must be more than zero.',
        });
        expect(AMOUNT_NOT_POSITIVE_MESSAGE).toBe('The amount must be more than zero.');
      },
    );

    it.each(['1000000.01', '1000001', '99999999999999999999'])(
      'F4.AC3 the amount "%s" is over 1,000,000.00 and shows the limit message',
      (amount) => {
        expect(validateExpenseAmount(amount)).toEqual({
          field: 'amount',
          code: 'amount_too_large',
          message: 'The amount can be up to 1,000,000.00.',
        });
        expect(AMOUNT_TOO_LARGE_MESSAGE).toBe('The amount can be up to 1,000,000.00.');
      },
    );

    it.each(['12.345', '0.001'])(
      'F4.AC3 the amount "%s" has more than two decimals and shows the decimal message',
      (amount) => {
        expect(validateExpenseAmount(amount)).toEqual({
          field: 'amount',
          code: 'amount_too_many_decimals',
          message: 'Use at most two decimal places, like 12.50.',
        });
        expect(AMOUNT_TOO_MANY_DECIMALS_MESSAGE).toBe('Use at most two decimal places, like 12.50.');
      },
    );
  });
});

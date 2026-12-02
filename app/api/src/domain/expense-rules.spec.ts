import { checkDescription, parseAmount } from './expense-rules';

describe('expense rules', () => {
  describe('description checks', () => {
    const repeat = (char: string, count: number) => char.repeat(count);

    it('F4.AC2 trims leading and trailing spaces before checking', () => {
      expect(checkDescription('  Lunch  ')).toBeNull();
    });

    it('F4.AC2 rejects an empty description with description_required', () => {
      expect(checkDescription('')).toBe('description_required');
    });

    it('F4.AC2 rejects a description made only of spaces with description_required', () => {
      expect(checkDescription('     ')).toBe('description_required');
    });

    it('F4.AC2 accepts a description of exactly 100 characters', () => {
      expect(checkDescription(repeat('a', 100))).toBeNull();
    });

    it('F4.AC2 rejects a description of 101 characters with description_too_long', () => {
      expect(checkDescription(repeat('a', 101))).toBe('description_too_long');
    });

    it('F4.AC2 counts the 100 limit after trimming spaces', () => {
      expect(checkDescription(`  ${repeat('a', 100)}  `)).toBeNull();
    });
  });

  describe('amount parsing', () => {
    it('F4.AC3 reads "12.50" as 1250 cents', () => {
      expect(parseAmount('12.50')).toEqual({ cents: 1250 });
    });

    it('F4.AC3 reads "12" as 1200 cents', () => {
      expect(parseAmount('12')).toEqual({ cents: 1200 });
    });

    it('F4.AC3 reads "12.5" as 1250 cents', () => {
      expect(parseAmount('12.5')).toEqual({ cents: 1250 });
    });

    it('F4.AC3 reads ".5" as 50 cents', () => {
      expect(parseAmount('.5')).toEqual({ cents: 50 });
    });

    it('F4.AC3 reads "12." as 1200 cents', () => {
      expect(parseAmount('12.')).toEqual({ cents: 1200 });
    });

    it('F4.AC3 accepts "1000000.00" as 100000000 cents', () => {
      expect(parseAmount('1000000.00')).toEqual({ cents: 100000000 });
    });

    it('F4.AC3 rejects "" with amount_required', () => {
      expect(parseAmount('')).toEqual({ error: 'amount_required' });
    });

    it('F4.AC3 rejects "abc" with amount_invalid', () => {
      expect(parseAmount('abc')).toEqual({ error: 'amount_invalid' });
    });

    it('F4.AC3 rejects "1,000.00" with amount_invalid', () => {
      expect(parseAmount('1,000.00')).toEqual({ error: 'amount_invalid' });
    });

    it('F4.AC3 rejects "-" alone with amount_invalid', () => {
      expect(parseAmount('-')).toEqual({ error: 'amount_invalid' });
    });

    it('F4.AC3 rejects "0" with amount_not_positive', () => {
      expect(parseAmount('0')).toEqual({ error: 'amount_not_positive' });
    });

    it('F4.AC3 rejects "0.00" with amount_not_positive', () => {
      expect(parseAmount('0.00')).toEqual({ error: 'amount_not_positive' });
    });

    it('F4.AC3 rejects "-1" with amount_not_positive', () => {
      expect(parseAmount('-1')).toEqual({ error: 'amount_not_positive' });
    });

    it('F4.AC3 rejects "-.5" with amount_not_positive', () => {
      expect(parseAmount('-.5')).toEqual({ error: 'amount_not_positive' });
    });

    it('F4.AC3 rejects "1000000.01" with amount_too_large', () => {
      expect(parseAmount('1000000.01')).toEqual({ error: 'amount_too_large' });
    });

    it('F4.AC3 rejects "12.345" with amount_too_many_decimals', () => {
      expect(parseAmount('12.345')).toEqual({ error: 'amount_too_many_decimals' });
    });
  });
});

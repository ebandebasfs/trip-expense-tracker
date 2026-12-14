import { balanceText } from './balance-text';

describe('balance-text', () => {
  it('F5.AC4 reads a positive balance as "is owed" with the amount, so 5000 gives "Ana is owed 50.00"', () => {
    expect(balanceText('Ana', 5000)).toBe('Ana is owed 50.00');
  });

  it('F5.AC4 reads a negative balance as "owes" with the absolute amount, so -1000 gives "Ben owes 10.00"', () => {
    expect(balanceText('Ben', -1000)).toBe('Ben owes 10.00');
  });

  it('F5.AC4 reads a zero balance as "is even" with no amount', () => {
    expect(balanceText('Cara', 0)).toBe('Cara is even');
  });

  it('F5.AC4 shows two decimals with no thousands separator, so 333 gives "3.33" and 100000000 gives "1000000.00"', () => {
    expect(balanceText('Dan', 333)).toBe('Dan is owed 3.33');
    expect(balanceText('Dan', 100000000)).toBe('Dan is owed 1000000.00');
  });

  it('F5.AC4 pads small amounts, so 5 gives "0.05"', () => {
    expect(balanceText('Eve', 5)).toBe('Eve is owed 0.05');
    expect(balanceText('Eve', -5)).toBe('Eve owes 0.05');
  });

  it('F5.AC4 rejects a balance that is not a whole number of cents', () => {
    expect(() => balanceText('Fay', 12.5)).toThrow(RangeError);
    expect(() => balanceText('Fay', Number.NaN)).toThrow(RangeError);
  });
});

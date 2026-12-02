import { formatCents } from './money';

describe('money', () => {
  it('F4.AC16 formats whole cents with two decimals, so 1250 gives "12.50"', () => {
    expect(formatCents(1250)).toBe('12.50');
  });

  it('F4.AC16 pads the cents, so 5 gives "0.05" and 1200 gives "12.00"', () => {
    expect(formatCents(5)).toBe('0.05');
    expect(formatCents(0)).toBe('0.00');
    expect(formatCents(1200)).toBe('12.00');
  });

  it('F4.AC16 formats the largest allowed amount exactly, 100000000 gives "1000000.00"', () => {
    expect(formatCents(100000000)).toBe('1000000.00');
  });

  it('F4.AC16 formats cents that look like floating-point trouble exactly, 1005 gives "10.05"', () => {
    expect(formatCents(1005)).toBe('10.05');
    expect(formatCents(333)).toBe('3.33');
  });

  it('F4.AC16 rejects a value that is not a whole number of cents', () => {
    expect(() => formatCents(12.5)).toThrow(RangeError);
    expect(() => formatCents(Number.NaN)).toThrow(RangeError);
  });
});

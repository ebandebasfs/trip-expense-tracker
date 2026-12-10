import { paymentText, suggestionText } from './payment-text';

describe('payment-text', () => {
  it('F6.AC5 writes a suggestion as "{payer} pays {payee} {amount}", so 1000 gives "Alex pays Sam 10.00"', () => {
    expect(suggestionText('Alex', 'Sam', 1000)).toBe('Alex pays Sam 10.00');
  });

  it('F6.AC5 writes a recorded payment as "{payer} paid {payee} {amount}", so 1000 gives "Alex paid Sam 10.00"', () => {
    expect(paymentText('Alex', 'Sam', 1000)).toBe('Alex paid Sam 10.00');
  });

  it('F6.AC5 shows two decimals with no thousands separator, so 333 gives "3.33" and 100000000 gives "1000000.00"', () => {
    expect(suggestionText('Ana', 'Ben', 333)).toBe('Ana pays Ben 3.33');
    expect(paymentText('Ana', 'Ben', 100000000)).toBe('Ana paid Ben 1000000.00');
  });

  it('F6.AC5 pads small amounts, so 5 gives "0.05"', () => {
    expect(suggestionText('Cara', 'Dan', 5)).toBe('Cara pays Dan 0.05');
    expect(paymentText('Cara', 'Dan', 5)).toBe('Cara paid Dan 0.05');
  });

  it('F6.AC5 rejects an amount that is not a whole number of cents', () => {
    expect(() => suggestionText('Eve', 'Fay', 12.5)).toThrow(RangeError);
    expect(() => paymentText('Eve', 'Fay', Number.NaN)).toThrow(RangeError);
  });
});

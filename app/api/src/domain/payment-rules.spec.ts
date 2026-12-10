import { checkPaymentInput, PaymentInput } from './payment-rules';

const VALID: PaymentInput = { payerId: 'alex', payeeId: 'sam', amountCents: 1000 };

describe('payment-rules', () => {
  describe('checkPaymentInput', () => {
    it('F6.AC6 (F6.R5) returns a valid payment unchanged', () => {
      const result = checkPaymentInput(VALID);
      expect(result).toEqual(VALID);
      expect(result).toBe(VALID);
    });

    it('F6.AC6 (F6.R5) rejects a missing payer ID', () => {
      const input = { payeeId: 'sam', amountCents: 1000 } as unknown as PaymentInput;
      expect(checkPaymentInput(input)).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R5) rejects a missing payee ID', () => {
      const input = { payerId: 'alex', amountCents: 1000 } as unknown as PaymentInput;
      expect(checkPaymentInput(input)).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R5) rejects an empty payer ID', () => {
      expect(checkPaymentInput({ ...VALID, payerId: '' })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R5) rejects an empty payee ID', () => {
      expect(checkPaymentInput({ ...VALID, payeeId: '' })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R5) rejects a blank (whitespace-only) ID', () => {
      expect(checkPaymentInput({ ...VALID, payerId: '   ' })).toBe('invalid_payment');
      expect(checkPaymentInput({ ...VALID, payeeId: '\t' })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R5) rejects a non-string ID', () => {
      const input = { ...VALID, payerId: null } as unknown as PaymentInput;
      expect(checkPaymentInput(input)).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R5) rejects a payer equal to the payee', () => {
      expect(checkPaymentInput({ ...VALID, payeeId: 'alex' })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R16) rejects an amount of zero', () => {
      expect(checkPaymentInput({ ...VALID, amountCents: 0 })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R16) rejects a negative amount', () => {
      expect(checkPaymentInput({ ...VALID, amountCents: -1 })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R16) rejects a fractional amount', () => {
      expect(checkPaymentInput({ ...VALID, amountCents: 10.5 })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R16) rejects NaN and infinite amounts', () => {
      expect(checkPaymentInput({ ...VALID, amountCents: NaN })).toBe('invalid_payment');
      expect(checkPaymentInput({ ...VALID, amountCents: Infinity })).toBe('invalid_payment');
    });

    it('F6.AC6 (F6.R16) rejects an amount above the safe integer limit', () => {
      expect(checkPaymentInput({ ...VALID, amountCents: Number.MAX_SAFE_INTEGER + 1 })).toBe(
        'invalid_payment',
      );
    });

    it('F6.AC6 (F6.R16) accepts the largest safe integer amount', () => {
      const input = { ...VALID, amountCents: Number.MAX_SAFE_INTEGER };
      expect(checkPaymentInput(input)).toBe(input);
    });

    it('F6.AC6 (F6.R16) rejects a non-number amount', () => {
      const input = { ...VALID, amountCents: '1000' } as unknown as PaymentInput;
      expect(checkPaymentInput(input)).toBe('invalid_payment');
    });
  });
});

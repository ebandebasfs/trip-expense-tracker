import { SettleBalance, suggestPayments } from './settle-rules';

// Fixed-seed pseudo-random generator (mulberry32), integer work only.
// Gives the same sequence on every run, so the property check is repeatable.
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns an integer in [0, max].
function randomInt(next: () => number, max: number): number {
  return Math.floor(next() * (max + 1));
}

// Example 1 balances, in trip order: Sam, Alex, Jo.
const EXAMPLE_1: SettleBalance[] = [
  { personId: 'sam', balanceCents: 5000 },
  { personId: 'alex', balanceCents: -1000 },
  { personId: 'jo', balanceCents: -4000 },
];

describe('settle-rules', () => {
  describe('suggestPayments', () => {
    it('F6.AC1 Example 1 gives "Jo pays Sam 40.00" then "Alex pays Sam 10.00"', () => {
      expect(suggestPayments(EXAMPLE_1)).toEqual([
        { payerId: 'jo', payeeId: 'sam', amountCents: 4000 },
        { payerId: 'alex', payeeId: 'sam', amountCents: 1000 },
      ]);
    });

    it('F6.AC2 after "Jo pays Sam 40.00" is recorded, only "Alex pays Sam 10.00" remains and balances add up to zero', () => {
      // Example 1 with the Jo-to-Sam payment of 4000 cents applied (F6.R13).
      const afterPayment: SettleBalance[] = [
        { personId: 'sam', balanceCents: 1000 },
        { personId: 'alex', balanceCents: -1000 },
        { personId: 'jo', balanceCents: 0 },
      ];
      const total = afterPayment.reduce((sum, balance) => sum + balance.balanceCents, 0);
      expect(total).toBe(0);
      expect(suggestPayments(afterPayment)).toEqual([
        { payerId: 'alex', payeeId: 'sam', amountCents: 1000 },
      ]);
    });

    it('F6.AC3 two people who owe the same largest amount: the one added first pays first', () => {
      // Ben and Cy both owe 2000. Ben is earlier in trip order, so Ben pays first.
      const balances: SettleBalance[] = [
        { personId: 'sam', balanceCents: 4000 },
        { personId: 'ben', balanceCents: -2000 },
        { personId: 'cy', balanceCents: -2000 },
      ];
      expect(suggestPayments(balances)).toEqual([
        { payerId: 'ben', payeeId: 'sam', amountCents: 2000 },
        { payerId: 'cy', payeeId: 'sam', amountCents: 2000 },
      ]);
    });

    it('F6.AC3 two people owed the same largest amount: the one added first is paid first', () => {
      // Sam and Cy are each owed 2000. Sam is earlier in trip order, so Ben pays Sam first.
      const balances: SettleBalance[] = [
        { personId: 'ben', balanceCents: -4000 },
        { personId: 'sam', balanceCents: 2000 },
        { personId: 'cy', balanceCents: 2000 },
      ];
      expect(suggestPayments(balances)).toEqual([
        { payerId: 'ben', payeeId: 'sam', amountCents: 2000 },
        { payerId: 'ben', payeeId: 'cy', amountCents: 2000 },
      ]);
    });

    it('F6.AC11 all-zero balances give an empty list', () => {
      const balances: SettleBalance[] = [
        { personId: 'sam', balanceCents: 0 },
        { personId: 'alex', balanceCents: 0 },
        { personId: 'jo', balanceCents: 0 },
      ];
      expect(suggestPayments(balances)).toEqual([]);
    });

    it('F6.AC11 an empty trip gives an empty list', () => {
      expect(suggestPayments([])).toEqual([]);
    });

    it('F6.R3 skips zero balances and never suggests a zero amount', () => {
      const balances: SettleBalance[] = [
        { personId: 'sam', balanceCents: 0 },
        { personId: 'alex', balanceCents: -1500 },
        { personId: 'mia', balanceCents: 0 },
        { personId: 'jo', balanceCents: 1500 },
      ];
      const payments = suggestPayments(balances);
      expect(payments).toEqual([{ payerId: 'alex', payeeId: 'jo', amountCents: 1500 }]);
      for (const payment of payments) {
        expect(payment.amountCents).toBeGreaterThan(0);
      }
    });

    it('F6.R1 does not change the balances it is given', () => {
      const balances = EXAMPLE_1.map((balance) => ({ ...balance }));
      suggestPayments(balances);
      expect(balances).toEqual(EXAMPLE_1);
    });

    it('F6.R2 throws when the balances do not add up to zero', () => {
      expect(() =>
        suggestPayments([
          { personId: 'sam', balanceCents: 1000 },
          { personId: 'alex', balanceCents: -500 },
        ]),
      ).toThrow(RangeError);
    });

    it('F6.R16 throws when a balance is not a whole number of cents', () => {
      expect(() =>
        suggestPayments([
          { personId: 'sam', balanceCents: 10.5 },
          { personId: 'alex', balanceCents: -10.5 },
        ]),
      ).toThrow(RangeError);
    });
  });

  describe('property: suggestions settle every balance', () => {
    it('F6.AC4 for 300 generated balances that add up to zero, applying the suggestions reaches zero, each amount is above zero, and the count is at most people with a non-zero balance minus one', () => {
      const next = seededRandom(20261210);
      for (let trial = 0; trial < 300; trial++) {
        const peopleCount = 1 + randomInt(next, 7);
        const balances: SettleBalance[] = [];
        let sum = 0;
        for (let i = 0; i < peopleCount - 1; i++) {
          // Multiples of 500 make equal amounts (ties) common.
          const balanceCents = (randomInt(next, 10) - 5) * 500;
          balances.push({ personId: `p${i}`, balanceCents });
          sum += balanceCents;
        }
        // The last person balances the total so the list adds up to zero.
        balances.push({ personId: `p${peopleCount - 1}`, balanceCents: -sum });

        const payments = suggestPayments(balances);

        const nonZeroCount = balances.filter((balance) => balance.balanceCents !== 0).length;
        expect(payments.length).toBeLessThanOrEqual(Math.max(0, nonZeroCount - 1));

        const settled = new Map(balances.map((balance) => [balance.personId, balance.balanceCents]));
        const startedAtZero = new Set(
          balances.filter((balance) => balance.balanceCents === 0).map((balance) => balance.personId),
        );
        for (const payment of payments) {
          expect(payment.amountCents).toBeGreaterThan(0);
          expect(payment.payerId).not.toBe(payment.payeeId);
          expect(startedAtZero.has(payment.payerId)).toBe(false);
          expect(startedAtZero.has(payment.payeeId)).toBe(false);
          settled.set(payment.payerId, (settled.get(payment.payerId) ?? 0) + payment.amountCents);
          settled.set(payment.payeeId, (settled.get(payment.payeeId) ?? 0) - payment.amountCents);
        }
        for (const value of settled.values()) {
          // Math.abs avoids a -0 result failing the Object.is check in toBe.
          expect(Math.abs(value)).toBe(0);
        }
      }
    });
  });
});

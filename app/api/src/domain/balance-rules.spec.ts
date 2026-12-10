import {
  BalanceExpense,
  BalancePerson,
  computeBalances,
  sumIsZero,
} from './balance-rules';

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

// Random integer in [0, max] inclusive.
function randomInt(next: () => number, max: number): number {
  return Math.floor(next() * (max + 1));
}

// Splits `amountCents` into shares for a random subset of people.
// The shares always add up to exactly `amountCents`.
function randomShares(
  next: () => number,
  peopleIds: string[],
  amountCents: number,
): { personId: string; shareCents: number }[] {
  const count = 1 + randomInt(next, peopleIds.length - 1);
  const pool = [...peopleIds];
  const chosen: string[] = [];
  for (let i = 0; i < count; i++) {
    const index = randomInt(next, pool.length - 1);
    chosen.push(pool[index]);
    pool.splice(index, 1);
  }

  const shares: { personId: string; shareCents: number }[] = [];
  let remaining = amountCents;
  for (let i = 0; i < chosen.length - 1; i++) {
    const shareCents = randomInt(next, remaining);
    shares.push({ personId: chosen[i], shareCents });
    remaining -= shareCents;
  }
  shares.push({ personId: chosen[chosen.length - 1], shareCents: remaining });
  return shares;
}

const sam = { id: 'sam' };
const alex = { id: 'alex' };
const jo = { id: 'jo' };
const trip: BalancePerson[] = [sam, alex, jo];

describe('balance-rules', () => {
  describe('computeBalances', () => {
    it('F5.AC1 gives Sam 50.00 owed, Alex 10.00 owed and Jo 40.00 owed (example 1)', () => {
      const expenses: BalanceExpense[] = [
        {
          // Dinner: Sam paid 90.00, shared equally by Sam, Alex and Jo.
          payerId: 'sam',
          amountCents: 9000,
          shares: [
            { personId: 'sam', shareCents: 3000 },
            { personId: 'alex', shareCents: 3000 },
            { personId: 'jo', shareCents: 3000 },
          ],
        },
        {
          // Taxi: Alex paid 30.00, shared equally by Sam, Alex and Jo.
          payerId: 'alex',
          amountCents: 3000,
          shares: [
            { personId: 'sam', shareCents: 1000 },
            { personId: 'alex', shareCents: 1000 },
            { personId: 'jo', shareCents: 1000 },
          ],
        },
      ];

      expect(computeBalances(trip, expenses, [])).toEqual([
        { personId: 'sam', balanceCents: 5000 },
        { personId: 'alex', balanceCents: -1000 },
        { personId: 'jo', balanceCents: -4000 },
      ]);
    });

    it('F5.AC2 gives 6.66, -3.33 and -3.33 for example 2 and they add up to zero', () => {
      const expenses: BalanceExpense[] = [
        {
          // Sam paid 10.00, shared as 3.34, 3.33, 3.33 (F4.AC6).
          payerId: 'sam',
          amountCents: 1000,
          shares: [
            { personId: 'sam', shareCents: 334 },
            { personId: 'alex', shareCents: 333 },
            { personId: 'jo', shareCents: 333 },
          ],
        },
      ];

      const balances = computeBalances(trip, expenses, []);
      expect(balances).toEqual([
        { personId: 'sam', balanceCents: 666 },
        { personId: 'alex', balanceCents: -333 },
        { personId: 'jo', balanceCents: -333 },
      ]);
      expect(sumIsZero(balances)).toBe(true);
    });

    it('F5.AC5 gives every person zero when the trip has people and no expenses', () => {
      expect(computeBalances(trip, [], [])).toEqual([
        { personId: 'sam', balanceCents: 0 },
        { personId: 'alex', balanceCents: 0 },
        { personId: 'jo', balanceCents: 0 },
      ]);
    });

    it('F5.AC5 returns an empty list when the trip has no people', () => {
      expect(computeBalances([], [], [])).toEqual([]);
    });

    it('F5.AC10 gives a re-added person zero, because the new person has no expenses', () => {
      // Jo was removed and re-added with a new ID. Old expenses refer to the old ID,
      // so they are not in the trip any more and the new person starts at zero.
      const reAddedJo = { id: 'jo-2' };
      const expenses: BalanceExpense[] = [
        {
          payerId: 'sam',
          amountCents: 1000,
          shares: [
            { personId: 'sam', shareCents: 500 },
            { personId: 'alex', shareCents: 500 },
          ],
        },
      ];

      const balances = computeBalances([sam, alex, reAddedJo], expenses, []);
      expect(balances).toContainEqual({ personId: 'jo-2', balanceCents: 0 });
      expect(sumIsZero(balances)).toBe(true);
    });

    it('F5.R1 keeps the order of the people given, and gives a person with no expenses zero', () => {
      const expenses: BalanceExpense[] = [
        {
          payerId: 'jo',
          amountCents: 600,
          shares: [
            { personId: 'alex', shareCents: 200 },
            { personId: 'jo', shareCents: 400 },
          ],
        },
      ];

      expect(computeBalances([jo, sam, alex], expenses, [])).toEqual([
        { personId: 'jo', balanceCents: 200 },
        { personId: 'sam', balanceCents: 0 },
        { personId: 'alex', balanceCents: -200 },
      ]);
    });

    it('F5.R2 rejects an expense whose payer is not on the trip', () => {
      const expenses: BalanceExpense[] = [
        { payerId: 'nobody', amountCents: 100, shares: [{ personId: 'sam', shareCents: 100 }] },
      ];
      expect(() => computeBalances(trip, expenses, [])).toThrow(RangeError);
    });

    it('F5.R2 rejects a share for a person who is not on the trip', () => {
      const expenses: BalanceExpense[] = [
        { payerId: 'sam', amountCents: 100, shares: [{ personId: 'nobody', shareCents: 100 }] },
      ];
      expect(() => computeBalances(trip, expenses, [])).toThrow(RangeError);
    });

    it('F5.R2 rejects amounts that are not whole cents', () => {
      const fractional: BalanceExpense[] = [
        { payerId: 'sam', amountCents: 10.5, shares: [{ personId: 'sam', shareCents: 10 }] },
      ];
      expect(() => computeBalances(trip, fractional, [])).toThrow(RangeError);

      const fractionalShare: BalanceExpense[] = [
        { payerId: 'sam', amountCents: 10, shares: [{ personId: 'sam', shareCents: 9.5 }] },
      ];
      expect(() => computeBalances(trip, fractionalShare, [])).toThrow(RangeError);
    });

    it('F6.AC8 raises the payer balance and lowers the payee balance by the payment amount', () => {
      // Sam paid Alex 25.00 to settle up. Nothing else on the trip.
      const payments = [{ payerId: 'sam', payeeId: 'alex', amountCents: 2500 }];

      expect(computeBalances(trip, [], payments)).toEqual([
        { personId: 'sam', balanceCents: 2500 },
        { personId: 'alex', balanceCents: -2500 },
        { personId: 'jo', balanceCents: 0 },
      ]);
    });

    it('F6.AC8 adds a payment to the balances from expenses and keeps the sum at zero', () => {
      const expenses: BalanceExpense[] = [
        {
          // Sam paid 90.00, shared equally by Sam, Alex and Jo (example 1).
          payerId: 'sam',
          amountCents: 9000,
          shares: [
            { personId: 'sam', shareCents: 3000 },
            { personId: 'alex', shareCents: 3000 },
            { personId: 'jo', shareCents: 3000 },
          ],
        },
      ];
      // Jo pays Sam 10.00 back.
      const payments = [{ payerId: 'jo', payeeId: 'sam', amountCents: 1000 }];

      const balances = computeBalances(trip, expenses, payments);
      expect(balances).toEqual([
        { personId: 'sam', balanceCents: 5000 },
        { personId: 'alex', balanceCents: -3000 },
        { personId: 'jo', balanceCents: -2000 },
      ]);
      expect(sumIsZero(balances)).toBe(true);
    });

    it('F6.AC8 rejects a payment whose payer or payee is not on the trip', () => {
      expect(() =>
        computeBalances(trip, [], [{ payerId: 'nobody', payeeId: 'sam', amountCents: 100 }]),
      ).toThrow(RangeError);
      expect(() =>
        computeBalances(trip, [], [{ payerId: 'sam', payeeId: 'nobody', amountCents: 100 }]),
      ).toThrow(RangeError);
    });

    it('F6.AC8 rejects a payment amount that is not whole cents', () => {
      expect(() =>
        computeBalances(trip, [], [{ payerId: 'sam', payeeId: 'alex', amountCents: 10.5 }]),
      ).toThrow(RangeError);
    });
  });

  describe('sumIsZero', () => {
    it('F5.AC3 returns true when the balances add up to exactly zero', () => {
      expect(sumIsZero([{ balanceCents: 5000 }, { balanceCents: -1000 }, { balanceCents: -4000 }])).toBe(true);
    });

    it('F5.AC3 returns false when the balances do not add up to zero', () => {
      expect(sumIsZero([{ balanceCents: 1 }, { balanceCents: -2 }])).toBe(false);
    });

    it('F5.AC3 returns true for an empty list', () => {
      expect(sumIsZero([])).toBe(true);
    });
  });

  describe('property: balances always add up to zero', () => {
    it('F5.AC3 sums to exactly zero for 200 random trips with random payers and shares', () => {
      const next = seededRandom(20260512);
      for (let trial = 0; trial < 200; trial++) {
        const peopleCount = 1 + randomInt(next, 5);
        const people: BalancePerson[] = [];
        for (let i = 0; i < peopleCount; i++) {
          people.push({ id: `p${i}` });
        }
        const ids = people.map((person) => person.id);

        const expenseCount = randomInt(next, 15);
        const expenses: BalanceExpense[] = [];
        for (let e = 0; e < expenseCount; e++) {
          const amountCents = randomInt(next, 100000);
          const payerId = ids[randomInt(next, ids.length - 1)];
          expenses.push({
            payerId,
            amountCents,
            shares: randomShares(next, ids, amountCents),
          });
        }

        const balances = computeBalances(people, expenses, []);
        expect(balances).toHaveLength(peopleCount);
        expect(sumIsZero(balances)).toBe(true);
      }
    });
  });
});

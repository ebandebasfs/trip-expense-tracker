import { orderByTripOrder, splitEqually } from './split';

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

describe('split', () => {
  describe('splitEqually', () => {
    it('F4.AC6 splits 1000 cents among three as 334, 333, 333 (example 2: 10.00 gives 3.34, 3.33, 3.33)', () => {
      expect(splitEqually(1000, 3)).toEqual([334, 333, 333]);
    });

    it('F4.AC6 splits 1 cent among three as 1, 0, 0', () => {
      expect(splitEqually(1, 3)).toEqual([1, 0, 0]);
    });

    it('F4.AC6 gives the whole amount to one participant when the count is 1', () => {
      expect(splitEqually(4321, 1)).toEqual([4321]);
    });

    it('F4.AC6 gives zero shares when the amount is 0', () => {
      expect(splitEqually(0, 3)).toEqual([0, 0, 0]);
    });

    it('F4.AC6 gives even shares with no leftover when the amount divides exactly', () => {
      expect(splitEqually(900, 3)).toEqual([300, 300, 300]);
    });

    it('F4.AC6 rejects a count below 1', () => {
      expect(() => splitEqually(100, 0)).toThrow(RangeError);
    });

    it('F4.AC6 rejects a fractional amount', () => {
      expect(() => splitEqually(10.5, 2)).toThrow(RangeError);
    });

    it('F4.AC6 shares always sum to the amount, for generated amounts and participant counts (1 to 20 people)', () => {
      const random = seededRandom(20260612);
      for (let run = 0; run < 2000; run++) {
        const count = 1 + Math.floor(random() * 20);
        const amount = Math.floor(random() * 1_000_000_000_000);
        const shares = splitEqually(amount, count);

        expect(shares).toHaveLength(count);
        expect(shares.reduce((sum, share) => sum + share, 0)).toBe(amount);

        const floor = Math.floor(amount / count);
        for (const share of shares) {
          expect([floor, floor + 1]).toContain(share);
        }
      }
    });

    it('F4.AC6 gives the extra cents to the first shares in order', () => {
      const shares = splitEqually(7, 4);
      expect(shares).toEqual([2, 2, 2, 1]);
    });
  });

  describe('orderByTripOrder', () => {
    it('F4.AC6 returns selected people in trip order, not selection order', () => {
      const trip = ['ann', 'ben', 'cara'];
      expect(orderByTripOrder(['cara', 'ann'], trip)).toEqual(['ann', 'cara']);
    });

    it('F4.AC6 removes duplicate selections', () => {
      const trip = ['ann', 'ben', 'cara'];
      expect(orderByTripOrder(['ben', 'ben', 'ann', 'ben'], trip)).toEqual(['ann', 'ben']);
    });

    it('F4.AC6 drops selected IDs that are not in the trip', () => {
      const trip = ['ann', 'ben'];
      expect(orderByTripOrder(['zed', 'ben'], trip)).toEqual(['ben']);
    });

    it('F4.AC6 returns an empty list when nothing is selected', () => {
      expect(orderByTripOrder([], ['ann', 'ben'])).toEqual([]);
    });
  });

  describe('leftover cents follow trip order', () => {
    it('F4.AC6 gives the leftover cent to the earlier-added person, not the earlier-selected person', () => {
      const trip = ['ann', 'ben', 'cara'];
      // Selected in the order cara, then ann. Trip order is ann, then cara.
      const participants = orderByTripOrder(['cara', 'ann'], trip);
      const shares = splitEqually(5, participants.length);
      const byPerson = Object.fromEntries(participants.map((id, i) => [id, shares[i]]));

      expect(byPerson).toEqual({ ann: 3, cara: 2 });
    });
  });
});

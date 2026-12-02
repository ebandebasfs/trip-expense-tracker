/**
 * Splits an amount equally between `count` participants (F4.R6).
 * Each share is the amount divided by the count, rounded down to the cent.
 * The leftover cents go one each to the first shares in order, so the shares
 * always add up to exactly `amountCents`. Integer arithmetic only.
 */
export function splitEqually(amountCents: number, count: number): number[] {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new RangeError('amountCents must be a non-negative integer');
  }
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError('count must be an integer of 1 or more');
  }

  const leftover = amountCents % count;
  // (amount - leftover) is an exact multiple of count, so this division is exact.
  const base = (amountCents - leftover) / count;

  const shares: number[] = [];
  for (let i = 0; i < count; i++) {
    shares.push(i < leftover ? base + 1 : base);
  }
  return shares;
}

/**
 * Returns the selected participant IDs in the order they were added to the
 * trip (product.md R3). Duplicate selections appear once. IDs that are not in
 * the trip are dropped.
 */
export function orderByTripOrder(selectedIds: string[], tripPersonIds: string[]): string[] {
  const selected = new Set(selectedIds);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of tripPersonIds) {
    if (selected.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
}

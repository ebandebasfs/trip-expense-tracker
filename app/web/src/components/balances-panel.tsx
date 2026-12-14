'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { apiClient, type Balance } from '../lib/api-client';
import { balanceText } from '../lib/balance-text';
import { Button } from './ui/button';

export const LOADING_BALANCES_MESSAGE = 'Loading balances…';
export const EMPTY_BALANCES_MESSAGE = 'Add people to this trip to see balances.';
export const LOAD_BALANCES_FAILED_MESSAGE = 'Could not load balances. Try again.';

export interface BalancesPanelProps {
  /** The trip whose balances are shown (F5.R7). */
  tripId: string;
  /** Changing this value reloads the balances. Expense and people changes bump it (F5.R13). */
  refreshKey: number;
}

/**
 * Balances section on the trip page (F5 spec, Balances). Each row is one person's balance in words.
 * The first load shows a loading message. A refresh keeps the current rows until the new ones arrive.
 * A failed load, including a failed refresh, clears the rows and offers Try again (F5.R12). Refreshes
 * do not move focus and the rows are not announced.
 */
export function BalancesPanel({ tripId, refreshKey }: BalancesPanelProps) {
  const headingId = useId();
  // Null until the first successful load, and cleared by a failed load so no stale figures show.
  const [balances, setBalances] = useState<Balance[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Each load takes a number. Only the newest load may update the panel, so an old response cannot win.
  const latestLoadRef = useRef(0);

  function load() {
    const loadId = ++latestLoadRef.current;
    apiClient.listBalances(tripId).then(
      (listed) => {
        if (loadId !== latestLoadRef.current) {
          return;
        }
        setBalances(listed);
        setFailed(false);
      },
      () => {
        if (loadId !== latestLoadRef.current) {
          return;
        }
        setBalances(null);
        setFailed(true);
      },
    );
  }

  useEffect(() => {
    load();
    return () => {
      // Any response still in flight is ignored after the trip or the refresh key changes.
      latestLoadRef.current++;
    };
    // The effect runs again only when the trip or the refresh key changes.
  }, [tripId, refreshKey]);

  return (
    <section aria-labelledby={headingId} className="w-full space-y-4">
      <h2 id={headingId} className="text-lg font-semibold">
        Balances
      </h2>

      {failed ? (
        // The button stays mounted during a retry, so focus stays on it when the retry fails again.
        <div className="space-y-3">
          <p className="text-sm text-destructive">{LOAD_BALANCES_FAILED_MESSAGE}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => load()}>
            Try again
          </Button>
        </div>
      ) : balances === null ? (
        <p className="text-sm text-muted-foreground">{LOADING_BALANCES_MESSAGE}</p>
      ) : balances.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY_BALANCES_MESSAGE}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {balances.map((balance) => (
            <li key={balance.person_id} className="p-3">
              {balanceText(balance.name, balance.balance_cents)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

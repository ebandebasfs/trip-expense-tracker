// Payment wording for the web app (F6.R9, F6.AC5). The amount comes from formatCents, so it
// always has two decimals and uses integer arithmetic only.

import { formatCents } from './money';

/** Writes a suggestion as "{payer} pays {payee} {amount}", for example "Alex pays Sam 10.00". */
export function suggestionText(payerName: string, payeeName: string, amountCents: number): string {
  return `${payerName} pays ${payeeName} ${formatCents(amountCents)}`;
}

/** Writes a recorded payment as "{payer} paid {payee} {amount}", for example "Alex paid Sam 10.00". */
export function paymentText(payerName: string, payeeName: string, amountCents: number): string {
  return `${payerName} paid ${payeeName} ${formatCents(amountCents)}`;
}

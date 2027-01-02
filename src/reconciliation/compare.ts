import type { ReconciliationResult } from '../generated/prisma/client.js';

// One payment's totals in kobo from each source. 0 means it has no record.
export interface PaymentTotals {
  ourPaid: number;
  providerPaid: number;
  ledgerPaid: number;
  ourRefunded: number;
  providerRefunded: number;
  ledgerRefunded: number;
}

export function compare(totals: PaymentTotals): ReconciliationResult {
  const paid = [totals.ourPaid, totals.providerPaid, totals.ledgerPaid];
  const refunded = [
    totals.ourRefunded,
    totals.providerRefunded,
    totals.ledgerRefunded,
  ];
  const allEqual = (amounts: number[]) => new Set(amounts).size === 1;

  if (allEqual(paid) && allEqual(refunded)) return 'MATCHED';

  // Some sources have a record of the payment or refund, and others do not.
  const isMissing = (amounts: number[]) =>
    amounts.includes(0) && !allEqual(amounts);
  return isMissing(paid) || isMissing(refunded)
    ? 'UNMATCHED'
    : 'AMOUNT_MISMATCH';
}

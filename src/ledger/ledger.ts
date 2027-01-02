import {
  LedgerAccount,
  LedgerDirection,
  Prisma,
} from '../generated/prisma/client.js';

interface Payment {
  transactionId: string;
  merchantId: string;
}

interface Entry {
  account: LedgerAccount;
  direction: LedgerDirection;
  amount: number;
}

const total = (entries: Entry[], direction: LedgerDirection): number =>
  entries
    .filter((entry) => entry.direction === direction)
    .reduce((sum, { amount }) => sum + amount, 0);

// The only way to write to the ledger. Needs a database transaction (tx), so
// the entries are saved together with the change that caused them.
export async function postEntries(
  tx: Prisma.TransactionClient,
  { transactionId, merchantId }: Payment,
  entries: Entry[],
): Promise<void> {
  if (total(entries, 'DEBIT') !== total(entries, 'CREDIT')) {
    throw new Error('Ledger entries must balance');
  }

  await tx.ledgerEntry.createMany({
    data: entries.map((entry) => ({ transactionId, merchantId, ...entry })),
  });
}

export function recordPayment(
  tx: Prisma.TransactionClient,
  payment: Payment & { amount: number; fee: number },
): Promise<void> {
  const { amount, fee } = payment;

  return postEntries(tx, payment, [
    { account: 'PROVIDER_CLEARING', direction: 'DEBIT', amount },
    { account: 'MERCHANT_PENDING', direction: 'CREDIT', amount: amount - fee },
    { account: 'PLATFORM_FEES', direction: 'CREDIT', amount: fee },
  ]);
}

// Moves what is left of a payment from the merchant's pending balance to their
// available one. Less than zero is left when refunds cost more than the merchant
// received, because Sikapay keeps its fee. Then the difference moves back.
export async function recordSettlement(
  tx: Prisma.TransactionClient,
  payment: Payment & { amount: number },
): Promise<void> {
  if (payment.amount === 0) return;

  const amount = Math.abs(payment.amount);
  const isPositive = payment.amount > 0;

  await postEntries(tx, payment, [
    {
      account: 'MERCHANT_PENDING',
      direction: isPositive ? 'DEBIT' : 'CREDIT',
      amount,
    },
    {
      account: 'MERCHANT_AVAILABLE',
      direction: isPositive ? 'CREDIT' : 'DEBIT',
      amount,
    },
  ]);
}

// Takes a refund from one of the merchant's balances. Sikapay keeps its fee.
export function recordRefund(
  tx: Prisma.TransactionClient,
  refund: Payment & {
    account: 'MERCHANT_PENDING' | 'MERCHANT_AVAILABLE';
    amount: number;
  },
): Promise<void> {
  const { account, amount } = refund;

  return postEntries(tx, refund, [
    { account, direction: 'DEBIT', amount },
    { account: 'PROVIDER_CLEARING', direction: 'CREDIT', amount },
  ]);
}

import { TransactionStatus } from '../generated/prisma/client.js';
import { canChangeStatus } from './transaction-status.js';

describe('canChangeStatus', () => {
  const allowed = [
    'PENDING -> SUCCESS',
    'PENDING -> FAILED',
    'PENDING -> ABANDONED',
    'SUCCESS -> PARTIALLY_REFUNDED',
    'SUCCESS -> REFUNDED',
    'PARTIALLY_REFUNDED -> PARTIALLY_REFUNDED',
    'PARTIALLY_REFUNDED -> REFUNDED',
  ];
  const statuses = Object.values(TransactionStatus);
  const everyChange = statuses.flatMap((from) =>
    statuses.map((to) => ({ from, to })),
  );

  it.each(everyChange)('checks $from -> $to', ({ from, to }) => {
    expect(canChangeStatus(from, to)).toBe(
      allowed.includes(`${from} -> ${to}`),
    );
  });
});

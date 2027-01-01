import { TransactionStatus } from '../generated/prisma/client.js';

const NEXT_STATUSES: Record<TransactionStatus, readonly TransactionStatus[]> = {
  PENDING: ['SUCCESS', 'FAILED', 'ABANDONED'],
  SUCCESS: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  FAILED: [],
  ABANDONED: [],
  REFUNDED: [],
};

export const canChangeStatus = (
  from: TransactionStatus,
  to: TransactionStatus,
): boolean => NEXT_STATUSES[from].includes(to);
